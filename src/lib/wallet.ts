import { and, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  notifications,
  referrals,
  scoreHistory,
  submissions,
  tasks,
  transactions,
  users,
} from '../db/schema.ts';
import { getPlatformSettings } from '../db/seed.ts';

export async function adjustUserScore(params: {
  userId: number;
  scoreType: 'honor' | 'trust';
  delta: number;
  reason: string;
  actorUserId?: number | null;
}) {
  return db.transaction(async (tx) => {
    const [user] = await tx.select().from(users).where(eq(users.id, params.userId)).limit(1);
    if (!user) throw new Error('User not found');

    const before = params.scoreType === 'honor' ? user.honorScore : user.trustScore;
    const after = Math.max(0, Math.min(100, before + params.delta));

    if (params.scoreType === 'honor') {
      await tx
        .update(users)
        .set({ honorScore: after, updatedAt: new Date() })
        .where(eq(users.id, user.id));
    } else {
      await tx
        .update(users)
        .set({ trustScore: after, updatedAt: new Date() })
        .where(eq(users.id, user.id));
    }

    await tx.insert(scoreHistory).values({
      userId: user.id,
      scoreType: params.scoreType,
      delta: after - before,
      scoreBefore: before,
      scoreAfter: after,
      reason: params.reason,
      actorUserId: params.actorUserId ?? null,
    });

    return { before, after };
  });
}

export async function creditApprovedSubmission(params: {
  submissionId: number;
  reviewerUserId?: number | null;
  reviewNote?: string;
}) {
  const settings = await getPlatformSettings();

  return db.transaction(async (tx) => {
    const [sub] = await tx
      .select()
      .from(submissions)
      .where(eq(submissions.id, params.submissionId))
      .limit(1);

    if (!sub) throw new Error('Submission not found');
    if (sub.rewardCredited) {
      return { alreadyCredited: true, submission: sub };
    }

    const [task] = await tx.select().from(tasks).where(eq(tasks.id, sub.taskId)).limit(1);
    if (!task) throw new Error('Task not found');
    if (task.remainingSlots <= 0) {
      throw new Error('No remaining slots on this task.');
    }

    const [user] = await tx.select().from(users).where(eq(users.id, sub.userId)).limit(1);
    if (!user) throw new Error('User not found');

    const reward = Number(task.reward);
    const balanceBefore = Number(user.walletBalance);
    const balanceAfter = Number((balanceBefore + reward).toFixed(4));

    const todayStr = new Date().toISOString().slice(0, 10);
    const newTodayEarnings =
      user.lastActiveDate === todayStr
        ? Number((Number(user.todayEarnings) + reward).toFixed(4))
        : reward;

    await tx
      .update(users)
      .set({
        walletBalance: balanceAfter,
        todayEarnings: newTodayEarnings,
        totalEarnings: Number((Number(user.totalEarnings) + reward).toFixed(4)),
        lastActiveDate: todayStr,
        honorScore: Math.min(100, user.honorScore + 2),
        trustScore: Math.min(100, user.trustScore + 1),
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));

    await tx.insert(scoreHistory).values([
      {
        userId: user.id,
        scoreType: 'honor',
        delta: Math.min(100, user.honorScore + 2) - user.honorScore,
        scoreBefore: user.honorScore,
        scoreAfter: Math.min(100, user.honorScore + 2),
        reason: `Approved task #${task.id}: ${task.title}`,
        actorUserId: params.reviewerUserId ?? null,
      },
      {
        userId: user.id,
        scoreType: 'trust',
        delta: Math.min(100, user.trustScore + 1) - user.trustScore,
        scoreBefore: user.trustScore,
        scoreAfter: Math.min(100, user.trustScore + 1),
        reason: `Verified task completion #${task.id}`,
        actorUserId: params.reviewerUserId ?? null,
      },
    ]);

    const newRemainingSlots = Math.max(0, task.remainingSlots - 1);
    const newBudgetRemaining = task.isUserJob
      ? Math.max(0, Number((task.budgetRemaining - reward).toFixed(4)))
      : task.budgetRemaining;

    await tx
      .update(tasks)
      .set({
        remainingSlots: newRemainingSlots,
        participantCount: task.participantCount + 1,
        budgetRemaining: newBudgetRemaining,
        status: newRemainingSlots === 0 ? 'completed' : task.status,
        updatedAt: new Date(),
      })
      .where(eq(tasks.id, task.id));

    if (task.isUserJob && task.creatorUserId) {
      await tx
        .update(users)
        .set({
          reservedBalance: sql`GREATEST(0, ${users.reservedBalance} - ${reward})`,
        })
        .where(eq(users.id, task.creatorUserId));
    }

    const [updatedSub] = await tx
      .update(submissions)
      .set({
        status: 'approved',
        rewardCredited: true,
        reviewedByUserId: params.reviewerUserId ?? null,
        reviewNote: params.reviewNote ?? 'Approved and reward credited',
        reviewedAt: new Date(),
      })
      .where(eq(submissions.id, sub.id))
      .returning();

    await tx.insert(transactions).values({
      userId: user.id,
      type: 'task_reward',
      amount: reward,
      balanceBefore,
      balanceAfter,
      referenceType: 'submission',
      referenceId: String(sub.id),
      description: `Task reward: ${task.title}`,
    });

    await tx.insert(notifications).values({
      userId: user.id,
      title: 'Task Approved',
      body: `+$${reward.toFixed(2)} credited for "${task.title}".`,
      type: 'success',
    });

    // Check and qualify Referral if this is the referred user's first approved task!
    const [refRow] = await tx
      .select()
      .from(referrals)
      .where(and(eq(referrals.referredUserId, user.id)))
      .limit(1);

    if (
      refRow &&
      !refRow.firstTaskApproved &&
      refRow.status !== 'Rejected' &&
      refRow.status !== 'Fraud Detected' &&
      refRow.status !== 'Reward Paid'
    ) {
      const channelOk = !settings.requireOfficialChannelForReferral || refRow.channelJoined;
      if (channelOk && refRow.referrerUserId !== user.id) {
        const refReward = Number(settings.referralRewardAmount);
        const [referrer] = await tx
          .select()
          .from(users)
          .where(eq(users.id, refRow.referrerUserId))
          .limit(1);

        if (referrer && !referrer.isSuspended) {
          const refBalBefore = Number(referrer.walletBalance);
          const refBalAfter = Number((refBalBefore + refReward).toFixed(4));
          const refToday =
            referrer.lastActiveDate === todayStr
              ? Number((Number(referrer.todayEarnings) + refReward).toFixed(4))
              : refReward;

          await tx
            .update(users)
            .set({
              walletBalance: refBalAfter,
              todayEarnings: refToday,
              totalEarnings: Number((Number(referrer.totalEarnings) + refReward).toFixed(4)),
              lastActiveDate: todayStr,
              honorScore: Math.min(100, referrer.honorScore + 3),
              trustScore: Math.min(100, referrer.trustScore + 2),
              updatedAt: new Date(),
            })
            .where(eq(users.id, referrer.id));

          await tx.insert(transactions).values({
            userId: referrer.id,
            type: 'referral_reward',
            amount: refReward,
            balanceBefore: refBalBefore,
            balanceAfter: refBalAfter,
            referenceType: 'referral',
            referenceId: String(refRow.id),
            description: `Qualified referral bonus for ${user.displayName}`,
          });

          await tx
            .update(referrals)
            .set({
              firstTaskApproved: true,
              status: 'Reward Paid',
              rewardAmount: refReward,
              qualifiedAt: new Date(),
              paidAt: new Date(),
            })
            .where(eq(referrals.id, refRow.id));

          await tx.insert(notifications).values({
            userId: referrer.id,
            title: 'Referral Bonus Paid',
            body: `Your invited member ${user.displayName} completed their first AI-verified task. +$${refReward.toFixed(2)} credited!`,
            type: 'success',
          });
        }
      } else {
        await tx
          .update(referrals)
          .set({
            firstTaskApproved: true,
            status: 'Qualified',
            qualifiedAt: new Date(),
          })
          .where(eq(referrals.id, refRow.id));
      }
    }

    return { alreadyCredited: false, submission: updatedSub, balanceAfter };
  });
}
