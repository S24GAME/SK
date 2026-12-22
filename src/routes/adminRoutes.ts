import express from 'express';
import { and, desc, eq, gte, inArray, lt, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  appSettings,
  auditLogs,
  banners,
  deposits,
  notifications,
  officialLinks,
  paymentMethods,
  referrals,
  scoreHistory,
  submissions,
  supportTickets,
  tasks,
  ticketMessages,
  transactions,
  users,
  withdrawals,
} from '../db/schema.ts';
import {
  DEFAULT_SETTINGS,
  getPlatformSettings,
  getSocialCategories,
  type SocialCategoryConfig,
} from '../db/seed.ts';
import { ROLES, type AppRole } from '../lib/rbac.ts';
import { adjustUserScore, creditApprovedSubmission } from '../lib/wallet.ts';
import { generateTasksWithAI } from '../lib/gemini.ts';
import {
  requireAdminPanel,
  requireAuth,
  requirePermission,
  type AuthRequest,
} from '../middleware/auth.ts';

async function logAdminAction(
  req: AuthRequest,
  action: string,
  targetType: string,
  targetId: string | number,
  detailsJson: Record<string, unknown> = {},
) {
  try {
    await db.insert(auditLogs).values({
      actorUserId: req.dbUser?.id ?? null,
      actorEmail: req.dbUser?.email || req.dbUser?.telegramUsername || '',
      actorRole: req.dbUser?.role || 'Unknown',
      action,
      targetType,
      targetId: String(targetId),
      detailsJson,
      ipAddress: req.ip || '',
    });
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}

export function createAdminRouter() {
  const router = express.Router();

  router.use(requireAuth, requireAdminPanel);

  // Dashboard Overview & Reports
  router.get(
    '/overview',
    requirePermission('dashboard:view'),
    async (_req: AuthRequest, res) => {
      try {
        const [
          userStats,
          taskStats,
          pendingSubCount,
          pendingDepCount,
          pendingWdCount,
          openTicketCount,
          recentAudit,
        ] = await Promise.all([
          db
            .select({
              totalUsers: sql<number>`count(*)::int`,
              totalWallets: sql<number>`coalesce(sum(${users.walletBalance}), 0)::float`,
              totalEarnings: sql<number>`coalesce(sum(${users.totalEarnings}), 0)::float`,
              suspendedUsers: sql<number>`count(*) filter (where ${users.isSuspended} = true)::int`,
            })
            .from(users),
          db
            .select({
              totalTasks: sql<number>`count(*)::int`,
              activeTasks: sql<number>`count(*) filter (where ${tasks.status} = 'active')::int`,
              userJobs: sql<number>`count(*) filter (where ${tasks.isUserJob} = true)::int`,
            })
            .from(tasks),
          db
            .select({ count: sql<number>`count(*)::int` })
            .from(submissions)
            .where(eq(submissions.status, 'needs_review')),
          db
            .select({ count: sql<number>`count(*)::int` })
            .from(deposits)
            .where(eq(deposits.status, 'pending')),
          db
            .select({ count: sql<number>`count(*)::int` })
            .from(withdrawals)
            .where(eq(withdrawals.status, 'pending')),
          db
            .select({ count: sql<number>`count(*)::int` })
            .from(supportTickets)
            .where(eq(supportTickets.status, 'open')),
          db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(20),
        ]);

        res.json({
          metrics: {
            totalUsers: userStats[0]?.totalUsers || 0,
            suspendedUsers: userStats[0]?.suspendedUsers || 0,
            totalWallets: Number((userStats[0]?.totalWallets || 0).toFixed(2)),
            totalPaidOut: Number((userStats[0]?.totalEarnings || 0).toFixed(2)),
            totalTasks: taskStats[0]?.totalTasks || 0,
            activeTasks: taskStats[0]?.activeTasks || 0,
            userJobs: taskStats[0]?.userJobs || 0,
            pendingReviews: pendingSubCount[0]?.count || 0,
            pendingDeposits: pendingDepCount[0]?.count || 0,
            pendingWithdrawals: pendingWdCount[0]?.count || 0,
            openTickets: openTicketCount[0]?.count || 0,
          },
          recentAudit,
        });
      } catch (error) {
        console.error('Admin overview error:', error);
        res.status(500).json({ error: 'Failed to load admin overview.' });
      }
    },
  );

  // YouTube Studio-style Analytics (real DB data, period selectable)
  router.get(
    '/analytics',
    requirePermission('dashboard:view'),
    async (req: AuthRequest, res) => {
      try {
        const rawDays = Number(req.query.days);
        const days = [7, 28, 90].includes(rawDays) ? rawDays : 28;
        const start = new Date();
        start.setUTCHours(0, 0, 0, 0);
        start.setUTCDate(start.getUTCDate() - (days - 1));
        const prevStart = new Date(start);
        prevStart.setUTCDate(prevStart.getUTCDate() - days);
        const dayKey = (d: Date) => d.toISOString().slice(0, 10);
        const pct = (cur: number, prev: number) =>
          prev > 0 ? Math.round(((cur - prev) / prev) * 1000) / 10 : cur > 0 ? 100 : 0;
        // "Today" in Asia/Dhaka (UTC+6, no DST)
        const dhakaNow = new Date(Date.now() + 6 * 3600 * 1000);
        dhakaNow.setUTCHours(0, 0, 0, 0);
        const todayStart = new Date(dhakaNow.getTime() - 6 * 3600 * 1000);
        const yesterdayStart = new Date(todayStart.getTime() - 24 * 3600 * 1000);
        const weekAgo = new Date(todayStart.getTime() - 7 * 24 * 3600 * 1000);

        const [
          userTotals,
          taskTotals,
          subTotals,
          moneyTotals,
          referralTotals,
          periodUsers,
          periodSubs,
          periodMoney,
          periodReferrals,
          userSeries,
          subSeries,
          depositSeries,
          revenueSeries,
          topTasks,
          topUsers,
          topReferrers,
          platformBreakdown,
          todayStats,
          funnelStats,
          peakHourRows,
          topCategories,
          retentionStats,
          usersBeforeStart,
        ] = await Promise.all([
          db.select({
            totalUsers: sql<number>`count(*)::int`,
            premiumUsers: sql<number>`count(*) filter (where ${users.isPremium} = true)::int`,
          }).from(users),
          db.select({
            totalTasks: sql<number>`count(*)::int`,
            activeTasks: sql<number>`count(*) filter (where ${tasks.status} = 'active')::int`,
          }).from(tasks),
          db.select({
            totalSubmissions: sql<number>`count(*)::int`,
            approved: sql<number>`count(*) filter (where ${submissions.status} = 'approved')::int`,
            needsReview: sql<number>`count(*) filter (where ${submissions.status} = 'needs_review')::int`,
            rejected: sql<number>`count(*) filter (where ${submissions.status} = 'rejected')::int`,
          }).from(submissions),
          db.select({
            totalDeposit: sql<number>`coalesce((select sum(amount) from deposits where status = 'approved'), 0)::float`,
            // Real revenue = only percentage fees actually cut: post-job/task platform fee + withdraw fee. Deposits are NOT revenue.
            revenue: sql<number>`(coalesce((select sum(fee_amount) from withdrawals where status = 'approved'), 0) + coalesce((select sum(-amount) from transactions where type = 'platform_fee'), 0))::float`,
            payouts: sql<number>`coalesce((select sum(net_amount) from withdrawals where status = 'approved'), 0)::float`,
            pendingDeposits: sql<number>`coalesce((select sum(amount) from deposits where status = 'pending'), 0)::float`,
            pendingWithdrawals: sql<number>`coalesce((select sum(amount) from withdrawals where status = 'pending'), 0)::float`,
          }).from(users).limit(1),
          db.select({
            total: sql<number>`count(*)::int`,
            qualified: sql<number>`count(*) filter (where ${referrals.firstTaskApproved} = true)::int`,
            rewards: sql<number>`coalesce(sum(${referrals.rewardAmount}), 0)::float`,
          }).from(referrals),
          db.select({
            current: sql<number>`count(*) filter (where ${users.createdAt} >= ${start})::int`,
            previous: sql<number>`count(*) filter (where ${users.createdAt} >= ${prevStart} and ${users.createdAt} < ${start})::int`,
          }).from(users),
          db.select({
            current: sql<number>`count(*) filter (where ${submissions.status} = 'approved' and ${submissions.createdAt} >= ${start})::int`,
            previous: sql<number>`count(*) filter (where ${submissions.status} = 'approved' and ${submissions.createdAt} >= ${prevStart} and ${submissions.createdAt} < ${start})::int`,
            activeUsers: sql<number>`count(distinct ${submissions.userId}) filter (where ${submissions.createdAt} >= ${start})::int`,
          }).from(submissions),
          db.select({
            depositsCurrent: sql<number>`coalesce((select sum(amount) from deposits where status = 'approved' and created_at >= ${start}), 0)::float`,
            depositsPrevious: sql<number>`coalesce((select sum(amount) from deposits where status = 'approved' and created_at >= ${prevStart} and created_at < ${start}), 0)::float`,
            revenueCurrent: sql<number>`(coalesce((select sum(fee_amount) from withdrawals where status = 'approved' and created_at >= ${start}), 0) + coalesce((select sum(-amount) from transactions where type = 'platform_fee' and created_at >= ${start}), 0))::float`,
            revenuePrevious: sql<number>`(coalesce((select sum(fee_amount) from withdrawals where status = 'approved' and created_at >= ${prevStart} and created_at < ${start}), 0) + coalesce((select sum(-amount) from transactions where type = 'platform_fee' and created_at >= ${prevStart} and created_at < ${start}), 0))::float`,
            payoutsCurrent: sql<number>`coalesce((select sum(net_amount) from withdrawals where status = 'approved' and created_at >= ${start}), 0)::float`,
            payoutsPrevious: sql<number>`coalesce((select sum(net_amount) from withdrawals where status = 'approved' and created_at >= ${prevStart} and created_at < ${start}), 0)::float`,
          }).from(users).limit(1),
          db.select({
            current: sql<number>`count(*) filter (where ${referrals.createdAt} >= ${start})::int`,
            previous: sql<number>`count(*) filter (where ${referrals.createdAt} >= ${prevStart} and ${referrals.createdAt} < ${start})::int`,
          }).from(referrals),
          db.select({
            day: sql<string>`to_char(date_trunc('day', ${users.createdAt}), 'YYYY-MM-DD')`,
            value: sql<number>`count(*)::int`,
          }).from(users).where(gte(users.createdAt, start))
            .groupBy(sql`date_trunc('day', ${users.createdAt})`),
          db.select({
            day: sql<string>`to_char(date_trunc('day', ${submissions.createdAt}), 'YYYY-MM-DD')`,
            value: sql<number>`count(*)::int`,
          }).from(submissions)
            .where(and(eq(submissions.status, 'approved'), gte(submissions.createdAt, start)))
            .groupBy(sql`date_trunc('day', ${submissions.createdAt})`),
          db.select({
            day: sql<string>`to_char(date_trunc('day', ${deposits.createdAt}), 'YYYY-MM-DD')`,
            value: sql<number>`coalesce(sum(${deposits.amount}), 0)::float`,
          }).from(deposits)
            .where(and(eq(deposits.status, 'approved'), gte(deposits.createdAt, start)))
            .groupBy(sql`date_trunc('day', ${deposits.createdAt})`),
          db.select({
            day: sql<string>`to_char(day, 'YYYY-MM-DD')`,
            value: sql<number>`coalesce(sum(v), 0)::float`,
          }).from(sql`(select date_trunc('day', created_at) as day, fee_amount as v from withdrawals where status = 'approved' and created_at >= ${start} union all select date_trunc('day', created_at) as day, -amount as v from transactions where type = 'platform_fee' and created_at >= ${start}) as fee_rows`)
            .groupBy(sql`day`),
          db.select({
            id: tasks.id,
            title: tasks.title,
            platform: tasks.platform,
            reward: tasks.reward,
            completions: sql<number>`count(${submissions.id})::int`,
          }).from(submissions)
            .innerJoin(tasks, eq(submissions.taskId, tasks.id))
            .where(and(eq(submissions.status, 'approved'), gte(submissions.createdAt, start)))
            .groupBy(tasks.id, tasks.title, tasks.platform, tasks.reward)
            .orderBy(desc(sql`count(${submissions.id})`))
            .limit(5),
          db.select({
            id: users.id,
            displayName: users.displayName,
            telegramUsername: users.telegramUsername,
            avatarUrl: users.avatarUrl,
            totalEarnings: users.totalEarnings,
            honorScore: users.honorScore,
            completions: sql<number>`count(${submissions.id})::int`,
          }).from(submissions)
            .innerJoin(users, eq(submissions.userId, users.id))
            .where(and(eq(submissions.status, 'approved'), gte(submissions.createdAt, start)))
            .groupBy(users.id, users.displayName, users.telegramUsername, users.avatarUrl, users.totalEarnings, users.honorScore)
            .orderBy(desc(sql`count(${submissions.id})`))
            .limit(5),
          db.select({
            id: users.id,
            displayName: users.displayName,
            telegramUsername: users.telegramUsername,
            avatarUrl: users.avatarUrl,
            referralCount: sql<number>`count(${referrals.id})::int`,
          }).from(referrals)
            .innerJoin(users, eq(referrals.referrerUserId, users.id))
            .where(gte(referrals.createdAt, start))
            .groupBy(users.id, users.displayName, users.telegramUsername, users.avatarUrl)
            .orderBy(desc(sql`count(${referrals.id})`))
            .limit(5),
          db.select({
            platform: tasks.platform,
            completions: sql<number>`count(${submissions.id})::int`,
          }).from(submissions)
            .innerJoin(tasks, eq(submissions.taskId, tasks.id))
            .where(and(eq(submissions.status, 'approved'), gte(submissions.createdAt, start)))
            .groupBy(tasks.platform)
            .orderBy(desc(sql`count(${submissions.id})`))
            .limit(6),
          // Realtime today (Asia/Dhaka) vs yesterday
          db.select({
            newUsers: sql<number>`(select count(*) from users where created_at >= ${todayStart})::int`,
            newUsersYesterday: sql<number>`(select count(*) from users where created_at >= ${yesterdayStart} and created_at < ${todayStart})::int`,
            completions: sql<number>`(select count(*) from submissions where status = 'approved' and created_at >= ${todayStart})::int`,
            completionsYesterday: sql<number>`(select count(*) from submissions where status = 'approved' and created_at >= ${yesterdayStart} and created_at < ${todayStart})::int`,
            submissions: sql<number>`(select count(*) from submissions where created_at >= ${todayStart})::int`,
            activeUsers: sql<number>`(select count(distinct user_id) from submissions where created_at >= ${todayStart})::int`,
            activeUsersYesterday: sql<number>`(select count(distinct user_id) from submissions where created_at >= ${yesterdayStart} and created_at < ${todayStart})::int`,
            totalDeposit: sql<number>`coalesce((select sum(amount) from deposits where status = 'approved' and created_at >= ${todayStart}), 0)::float`,
            revenue: sql<number>`(coalesce((select sum(fee_amount) from withdrawals where status = 'approved' and created_at >= ${todayStart}), 0) + coalesce((select sum(-amount) from transactions where type = 'platform_fee' and created_at >= ${todayStart}), 0))::float`,
            payouts: sql<number>`coalesce((select sum(net_amount) from withdrawals where status = 'approved' and created_at >= ${todayStart}), 0)::float`,
            referrals: sql<number>`(select count(*) from referrals where created_at >= ${todayStart})::int`,
            pendingReview: sql<number>`(select count(*) from submissions where status = 'needs_review')::int`,
          }).from(users).limit(1),
          // Conversion funnel: joined -> did a task -> withdrew (period joiners)
          db.select({
            joined: sql<number>`(select count(*) from users where created_at >= ${start})::int`,
            didTask: sql<number>`(select count(distinct s.user_id) from submissions s join users u on u.id = s.user_id where s.status = 'approved' and u.created_at >= ${start})::int`,
            withdrew: sql<number>`(select count(distinct w.user_id) from withdrawals w join users u on u.id = w.user_id where w.status = 'approved' and u.created_at >= ${start})::int`,
            deposited: sql<number>`(select count(distinct d.user_id) from deposits d join users u on u.id = d.user_id where d.status = 'approved' and u.created_at >= ${start})::int`,
          }).from(users).limit(1),
          // Peak hours (Asia/Dhaka) for approved completions in period
          db.select({
            hour: sql<number>`extract(hour from (${submissions.createdAt} + interval '6 hours'))::int`,
            value: sql<number>`count(*)::int`,
          }).from(submissions)
            .where(and(eq(submissions.status, 'approved'), gte(submissions.createdAt, start)))
            .groupBy(sql`extract(hour from (${submissions.createdAt} + interval '6 hours'))`),
          // Top categories by completions in period
          db.select({
            category: tasks.category,
            completions: sql<number>`count(${submissions.id})::int`,
          }).from(submissions)
            .innerJoin(tasks, eq(submissions.taskId, tasks.id))
            .where(and(eq(submissions.status, 'approved'), gte(submissions.createdAt, start)))
            .groupBy(tasks.category)
            .orderBy(desc(sql`count(${submissions.id})`))
            .limit(6),
          // Retention: users who joined 7+ days ago and were active in last 7 days
          db.select({
            cohort: sql<number>`(select count(*) from users where created_at < ${weekAgo})::int`,
            returned: sql<number>`(select count(distinct s.user_id) from submissions s join users u on u.id = s.user_id where u.created_at < ${weekAgo} and s.created_at >= ${weekAgo})::int`,
            cohort28: sql<number>`(select count(*) from users where created_at < ${start})::int`,
            returnedPeriod: sql<number>`(select count(distinct s.user_id) from submissions s join users u on u.id = s.user_id where u.created_at < ${start} and s.created_at >= ${start})::int`,
          }).from(users).limit(1),
          db.select({
            count: sql<number>`count(*) filter (where ${users.createdAt} < ${start})::int`,
          }).from(users),
        ]);

        const toMap = (rows: Array<{ day: string; value: number }>) =>
          new Map(rows.map((r) => [r.day, Number(r.value) || 0]));
        const uMap = toMap(userSeries);
        const sMap = toMap(subSeries);
        const depMap = toMap(depositSeries);
        const rMap = toMap(revenueSeries);
        let cumulative = usersBeforeStart[0]?.count || 0;
        const series = Array.from({ length: days }, (_, i) => {
          const d = new Date(start);
          d.setUTCDate(d.getUTCDate() + i);
          const key = dayKey(d);
          cumulative += uMap.get(key) || 0;
          return {
            date: key,
            newUsers: uMap.get(key) || 0,
            completions: sMap.get(key) || 0,
            totalDeposit: Math.round((depMap.get(key) || 0) * 100) / 100,
            revenue: Math.round((rMap.get(key) || 0) * 100) / 100,
            cumulativeUsers: cumulative,
          };
        });
        const hourMap = new Map(peakHourRows.map((r) => [Number(r.hour), Number(r.value) || 0]));
        const peakHours = Array.from({ length: 24 }, (_, h) => ({ hour: h, completions: hourMap.get(h) || 0 }));
        const ts = todayStats[0];
        const fs = funnelStats[0];
        const rs = retentionStats[0];

        const cur = {
          newUsers: periodUsers[0]?.current || 0,
          completions: periodSubs[0]?.current || 0,
          totalDeposit: Number((periodMoney[0]?.depositsCurrent || 0).toFixed(2)),
          revenue: Number((periodMoney[0]?.revenueCurrent || 0).toFixed(2)),
          payouts: Number((periodMoney[0]?.payoutsCurrent || 0).toFixed(2)),
          referrals: periodReferrals[0]?.current || 0,
        };
        const prev = {
          newUsers: periodUsers[0]?.previous || 0,
          completions: periodSubs[0]?.previous || 0,
          totalDeposit: Number((periodMoney[0]?.depositsPrevious || 0).toFixed(2)),
          revenue: Number((periodMoney[0]?.revenuePrevious || 0).toFixed(2)),
          payouts: Number((periodMoney[0]?.payoutsPrevious || 0).toFixed(2)),
          referrals: periodReferrals[0]?.previous || 0,
        };

        res.json({
          days,
          totals: {
            totalUsers: userTotals[0]?.totalUsers || 0,
            premiumUsers: userTotals[0]?.premiumUsers || 0,
            totalTasks: taskTotals[0]?.totalTasks || 0,
            activeTasks: taskTotals[0]?.activeTasks || 0,
            totalSubmissions: subTotals[0]?.totalSubmissions || 0,
            approvedCompletions: subTotals[0]?.approved || 0,
            needsReview: subTotals[0]?.needsReview || 0,
            rejected: subTotals[0]?.rejected || 0,
            totalDeposit: Number((moneyTotals[0]?.totalDeposit || 0).toFixed(2)),
            revenue: Number((moneyTotals[0]?.revenue || 0).toFixed(2)),
            payouts: Number((moneyTotals[0]?.payouts || 0).toFixed(2)),
            pendingDeposits: Number((moneyTotals[0]?.pendingDeposits || 0).toFixed(2)),
            pendingWithdrawals: Number((moneyTotals[0]?.pendingWithdrawals || 0).toFixed(2)),
            activeUsers: periodSubs[0]?.activeUsers || 0,
          },
          period: cur,
          previous: prev,
          deltaPct: {
            newUsers: pct(cur.newUsers, prev.newUsers),
            completions: pct(cur.completions, prev.completions),
            totalDeposit: pct(cur.totalDeposit, prev.totalDeposit),
            revenue: pct(cur.revenue, prev.revenue),
            payouts: pct(cur.payouts, prev.payouts),
            referrals: pct(cur.referrals, prev.referrals),
          },
          series,
          topTasks,
          topUsers,
          referralStats: {
            total: referralTotals[0]?.total || 0,
            qualified: referralTotals[0]?.qualified || 0,
            rewards: Number((referralTotals[0]?.rewards || 0).toFixed(2)),
            topReferrers,
          },
          platformBreakdown,
          today: {
            newUsers: ts?.newUsers || 0,
            completions: ts?.completions || 0,
            submissions: ts?.submissions || 0,
            activeUsers: ts?.activeUsers || 0,
            totalDeposit: Number((ts?.totalDeposit || 0).toFixed(2)),
            revenue: Number((ts?.revenue || 0).toFixed(2)),
            payouts: Number((ts?.payouts || 0).toFixed(2)),
            referrals: ts?.referrals || 0,
            pendingReview: ts?.pendingReview || 0,
            deltaPct: {
              newUsers: pct(ts?.newUsers || 0, ts?.newUsersYesterday || 0),
              completions: pct(ts?.completions || 0, ts?.completionsYesterday || 0),
              activeUsers: pct(ts?.activeUsers || 0, ts?.activeUsersYesterday || 0),
            },
          },
          funnel: {
            joined: fs?.joined || 0,
            didTask: fs?.didTask || 0,
            deposited: fs?.deposited || 0,
            withdrew: fs?.withdrew || 0,
          },
          peakHours,
          topCategories,
          retention: {
            cohort: rs?.cohort || 0,
            returned: rs?.returned || 0,
            rate: rs?.cohort ? Math.round(((rs.returned || 0) / rs.cohort) * 1000) / 10 : 0,
            periodRate: rs?.cohort28 ? Math.round(((rs.returnedPeriod || 0) / rs.cohort28) * 1000) / 10 : 0,
          },
          generatedAt: new Date().toISOString(),
        });
      } catch (error) {
        console.error('Admin analytics error:', error);
        res.status(500).json({ error: 'Failed to load analytics.' });
      }
    },
  );

  // User Management, Roles & Honor/Trust Score
  router.get('/users', requirePermission('users:manage'), async (_req, res) => {
    try {
      const rows = await db.select().from(users).orderBy(desc(users.createdAt)).limit(200);
      res.json({ users: rows });
    } catch (error) {
      console.error('Admin users list error:', error);
      res.status(500).json({ error: 'Failed to load users.' });
    }
  });

  router.patch('/users/:id/role', requirePermission('roles:manage'), async (req: AuthRequest, res) => {
    try {
      const targetId = Number(req.params['id']);
      const { role } = req.body as { role?: string };
      if (!role || !ROLES.includes(role as AppRole)) {
        res.status(400).json({ error: 'Invalid role selected.' });
        return;
      }
      const [updated] = await db
        .update(users)
        .set({ role, updatedAt: new Date() })
        .where(eq(users.id, targetId))
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      await logAdminAction(req, 'UPDATE_USER_ROLE', 'user', targetId, { role });
      res.json({ user: updated });
    } catch (error) {
      console.error('Update role error:', error);
      res.status(500).json({ error: 'Failed to update role.' });
    }
  });

  router.patch(
    '/users/:id/suspend',
    requirePermission('users:manage'),
    async (req: AuthRequest, res) => {
      try {
        const targetId = Number(req.params['id']);
        const { isSuspended, reason } = req.body as { isSuspended?: boolean; reason?: string };
        const [updated] = await db
          .update(users)
          .set({
            isSuspended: Boolean(isSuspended),
            suspendReason: isSuspended ? (reason || 'Suspended by admin').slice(0, 300) : '',
            updatedAt: new Date(),
          })
          .where(eq(users.id, targetId))
          .returning();
        if (!updated) {
          res.status(404).json({ error: 'User not found.' });
          return;
        }
        await logAdminAction(req, isSuspended ? 'SUSPEND_USER' : 'RESTORE_USER', 'user', targetId, {
          reason,
        });
        res.json({ user: updated });
      } catch (error) {
        console.error('Suspend user error:', error);
        res.status(500).json({ error: 'Failed to update user status.' });
      }
    },
  );

  router.post('/users/:id/score', requirePermission('users:manage'), async (req: AuthRequest, res) => {
    try {
      const targetId = Number(req.params['id']);
      const { scoreType, delta, reset, reason } = req.body as {
        scoreType?: 'honor' | 'trust';
        delta?: number;
        reset?: boolean;
        reason?: string;
      };
      if (scoreType !== 'honor' && scoreType !== 'trust') {
        res.status(400).json({ error: 'scoreType must be honor or trust.' });
        return;
      }
      const cleanReason = (reason || 'Admin score adjustment').trim();

      if (reset) {
        const [u] = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
        if (!u) {
          res.status(404).json({ error: 'User not found.' });
          return;
        }
        const defaultVal = scoreType === 'honor' ? 100 : 50;
        const currentVal = scoreType === 'honor' ? u.honorScore : u.trustScore;
        const diff = defaultVal - currentVal;
        const result = await adjustUserScore({
          userId: targetId,
          scoreType,
          delta: diff,
          reason: `Score reset to ${defaultVal}: ${cleanReason}`,
          actorUserId: req.dbUser!.id,
        });
        await logAdminAction(req, 'RESET_SCORE', 'user', targetId, { scoreType, result, cleanReason });
        res.json(result);
        return;
      }

      const numDelta = Math.trunc(Number(delta));
      if (!Number.isFinite(numDelta) || numDelta === 0) {
        res.status(400).json({ error: 'Provide a non-zero integer delta.' });
        return;
      }
      const result = await adjustUserScore({
        userId: targetId,
        scoreType,
        delta: numDelta,
        reason: cleanReason,
        actorUserId: req.dbUser!.id,
      });
      await logAdminAction(req, 'ADJUST_SCORE', 'user', targetId, {
        scoreType,
        delta: numDelta,
        result,
        cleanReason,
      });
      res.json(result);
    } catch (error) {
      console.error('Adjust score error:', error);
      res.status(500).json({ error: 'Failed to adjust user score.' });
    }
  });

  router.get(
    '/users/:id/score-history',
    requirePermission('users:manage'),
    async (req, res) => {
      try {
        const targetId = Number(req.params['id']);
        const rows = await db
          .select()
          .from(scoreHistory)
          .where(eq(scoreHistory.userId, targetId))
          .orderBy(desc(scoreHistory.createdAt))
          .limit(50);
        res.json({ history: rows });
      } catch (error) {
        console.error('Score history error:', error);
        res.status(500).json({ error: 'Failed to load score history.' });
      }
    },
  );

  // Task & User Job Management
  router.get('/tasks', requirePermission('tasks:manage'), async (_req, res) => {
    try {
      const rows = await db.select().from(tasks).orderBy(desc(tasks.createdAt)).limit(200);
      res.json({ tasks: rows });
    } catch (error) {
      console.error('Admin tasks list error:', error);
      res.status(500).json({ error: 'Failed to load tasks.' });
    }
  });

  router.post('/tasks', requirePermission('tasks:manage'), async (req: AuthRequest, res) => {
    try {
      const body = req.body as Partial<typeof tasks.$inferInsert>;
      if (!body.title || !body.description || !body.platform || !body.targetUrl) {
        res.status(400).json({ error: 'Title, description, platform, and targetUrl are required.' });
        return;
      }
      const reward = Number(body.reward || 0.25);
      if (!Number.isFinite(reward) || reward < 0.01) {
        res.status(400).json({ error: 'Reward must be at least $0.01 USD.' });
        return;
      }
      const slots = Math.max(1, Math.floor(Number(body.totalSlots || 100)));
      const [created] = await db
        .insert(tasks)
        .values({
          title: body.title.trim().slice(0, 140),
          description: body.description.trim().slice(0, 2000),
          instructions: (body.instructions || body.description).trim().slice(0, 2000),
          platform: body.platform,
          taskType: body.taskType || 'Follow',
          targetHandle: body.targetHandle || '',
          category: body.category || 'Social Growth',
          reward,
          estimatedTime: body.estimatedTime || '2 min',
          difficulty: body.difficulty || 'Easy',
          targetUrl: body.targetUrl,
          proofType: body.proofType || 'screenshot',
          isAiVerified: body.isAiVerified ?? true,
          isFeatured: body.isFeatured ?? false,
          totalSlots: slots,
          remainingSlots: slots,
          status: body.status || 'active',
          country: body.country || 'Global',
          language: body.language || 'English',
        })
        .returning();
      await logAdminAction(req, 'CREATE_TASK', 'task', created.id, {
        title: created.title,
        rewardUsd: created.reward,
      });
      res.json({ task: created });
    } catch (error) {
      console.error('Create admin task error:', error);
      res.status(500).json({ error: 'Failed to create task.' });
    }
  });


  // Bulk import many tasks at once (Excel/CSV/paste from Admin panel).
  router.post('/tasks/bulk', requirePermission('tasks:manage'), async (req: AuthRequest, res) => {
    try {
      const { defaults = {}, rows = [] } = req.body as {
        defaults?: Record<string, unknown>;
        rows?: Array<Record<string, unknown>>;
      };
      if (!Array.isArray(rows) || rows.length === 0) {
        res.status(400).json({ error: 'No rows to import.' });
        return;
      }
      if (rows.length > 500) {
        res.status(400).json({ error: 'Max 500 rows per import.' });
        return;
      }
      const errors: Array<{ row: number; error: string }> = [];
      const values: Array<typeof tasks.$inferInsert> = [];
      rows.forEach((r, i) => {
        const get = (k: string) => String(r[k] ?? defaults[k] ?? '').trim();
        const platform = get('platform') || 'TikTok';
        const taskType = get('taskType') || get('type') || 'Follow';
        const targetUrl = get('targetUrl') || get('url') || get('link');
        const targetHandle = get('targetHandle') || get('handle') || get('username');
        const reward = Number(r['reward'] ?? defaults['reward'] ?? 0.1);
        const slots = Math.max(1, Math.floor(Number(r['totalSlots'] ?? r['slots'] ?? defaults['totalSlots'] ?? defaults['slots'] ?? 100)));
        if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
          errors.push({ row: i + 1, error: 'Missing/invalid targetUrl (link)' });
          return;
        }
        if (!Number.isFinite(reward) || reward < 0.01) {
          errors.push({ row: i + 1, error: 'Reward must be at least $0.01' });
          return;
        }
        const title = get('title') || `${platform} ${taskType}${targetHandle ? ' ' + targetHandle : ''}`;
        const description = get('description') || `Complete ${taskType} on ${platform}${targetHandle ? ' for ' + targetHandle : ''}, then submit proof.`;
        values.push({
          title: title.slice(0, 140),
          description: description.slice(0, 2000),
          instructions: description.slice(0, 2000),
          platform,
          taskType,
          targetHandle,
          category: get('category') || 'Social Growth',
          reward,
          estimatedTime: get('estimatedTime') || '2 min',
          difficulty: 'Easy',
          targetUrl,
          proofType: get('proofType') || 'screenshot',
          isAiVerified: true,
          isFeatured: false,
          totalSlots: slots,
          remainingSlots: slots,
          status: 'active',
          country: 'Global',
          language: 'English',
        });
      });
      let created = 0;
      if (values.length > 0) {
        const inserted = await db.insert(tasks).values(values).returning({ id: tasks.id });
        created = inserted.length;
      }
      await logAdminAction(req, 'BULK_IMPORT_TASKS', 'task', 0, { created, skipped: errors.length });
      res.json({ created, skipped: errors.length, errors: errors.slice(0, 50) });
    } catch (error) {
      console.error('Bulk import error:', error);
      res.status(500).json({ error: 'Bulk import failed.' });
    }
  });


  // AI task generator: admin prompt -> Gemini creates video-making tasks, auto-added.
  router.post('/tasks/ai-generate', requirePermission('tasks:manage'), async (req: AuthRequest, res) => {
    try {
      const { prompt, count, platform, category, reward, totalSlots } = req.body as {
        prompt?: string; count?: number; platform?: string; category?: string;
        reward?: number; totalSlots?: number;
      };
      if (!prompt || !String(prompt).trim()) {
        res.status(400).json({ error: 'Prompt/topic is required.' });
        return;
      }
      if (!process.env['GEMINI_API_KEY']) {
        res.status(400).json({ error: 'GEMINI_API_KEY is not set in Render Environment. Add it, then try again.' });
        return;
      }
      const rewardNum = Number(reward ?? 0.5);
      if (!Number.isFinite(rewardNum) || rewardNum < 0.01) {
        res.status(400).json({ error: 'Reward must be at least $0.01 USD.' });
        return;
      }
      const slots = Math.max(1, Math.floor(Number(totalSlots ?? 100)));
      const generated = await generateTasksWithAI({
        prompt: String(prompt).trim().slice(0, 2000),
        count: Number(count ?? 10),
        platform: platform || 'TikTok',
        category: category || 'Video Creation',
        reward: rewardNum,
        totalSlots: slots,
      });
      if (generated.length === 0) {
        res.status(400).json({ error: 'AI returned no tasks. Try a clearer prompt.' });
        return;
      }
      const inserted = await db.insert(tasks).values(generated.map((t) => ({
        title: t.title, description: t.description, instructions: t.instructions,
        platform: t.platform, taskType: t.taskType, targetHandle: t.targetHandle,
        category: t.category, reward: t.reward, estimatedTime: t.estimatedTime,
        difficulty: 'Easy', targetUrl: t.targetUrl, proofType: 'screenshot',
        isAiVerified: true, isFeatured: false, totalSlots: t.totalSlots,
        remainingSlots: t.totalSlots, status: 'active', country: 'Global', language: 'English',
      }))).returning();
      await logAdminAction(req, 'AI_GENERATE_TASKS', 'task', 0, { created: inserted.length, prompt: String(prompt).slice(0, 200) });
      res.json({ created: inserted.length, tasks: inserted });
    } catch (error) {
      console.error('AI generate tasks error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'AI task generation failed.' });
    }
  });

  router.patch('/tasks/:id', requirePermission('tasks:manage'), async (req: AuthRequest, res) => {
    try {
      const taskId = Number(req.params['id']);
      const body = req.body as Partial<typeof tasks.$inferInsert>;
      if (body.reward !== undefined) {
        const nextReward = Number(body.reward);
        if (!Number.isFinite(nextReward) || nextReward < 0.01) {
          res.status(400).json({ error: 'Reward must be at least $0.01 USD.' });
          return;
        }
      }
      const [updated] = await db
        .update(tasks)
        .set({
          ...(body.title !== undefined ? { title: body.title } : {}),
          ...(body.taskType !== undefined ? { taskType: body.taskType } : {}),
          ...(body.targetHandle !== undefined ? { targetHandle: body.targetHandle } : {}),
          ...(body.category !== undefined ? { category: body.category } : {}),
          ...(body.status !== undefined ? { status: body.status } : {}),
          ...(body.isFeatured !== undefined ? { isFeatured: body.isFeatured } : {}),
          ...(body.reward !== undefined ? { reward: Number(body.reward) } : {}),
          updatedAt: new Date(),
        })
        .where(eq(tasks.id, taskId))
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'Task not found.' });
        return;
      }
      await logAdminAction(req, 'UPDATE_TASK', 'task', taskId, body as Record<string, unknown>);
      res.json({ task: updated });
    } catch (error) {
      console.error('Update task error:', error);
      res.status(500).json({ error: 'Failed to update task.' });
    }
  });

  // Approve, Reject (with USD escrow refund), Pause, or Edit Reward on user-posted or admin tasks
  router.post(
    '/tasks/:id/moderate',
    requirePermission('tasks:manage'),
    async (req: AuthRequest, res) => {
      try {
        const taskId = Number(req.params['id']);
        const { decision, reward, note } = req.body as {
          decision?: 'approved' | 'rejected' | 'paused' | 'active';
          reward?: number;
          note?: string;
        };
        if (
          decision !== 'approved' &&
          decision !== 'rejected' &&
          decision !== 'paused' &&
          decision !== 'active'
        ) {
          res.status(400).json({ error: 'Invalid moderation decision.' });
          return;
        }
        if (reward !== undefined && (!Number.isFinite(Number(reward)) || Number(reward) < 0.01)) {
          res.status(400).json({ error: 'Reward must be at least $0.01 USD.' });
          return;
        }

        const result = await db.transaction(async (tx) => {
          const [job] = await tx.select().from(tasks).where(eq(tasks.id, taskId)).limit(1);
          if (!job) throw new Error('TASK_NOT_FOUND');

          if (decision === 'rejected') {
            const refund = job.isUserJob ? Number(job.budgetRemaining) : 0;
            if (refund > 0 && job.creatorUserId) {
              const [creator] = await tx
                .select()
                .from(users)
                .where(eq(users.id, job.creatorUserId))
                .limit(1);
              if (creator) {
                const balBefore = Number(creator.walletBalance);
                const balAfter = Number((balBefore + refund).toFixed(4));
                await tx
                  .update(users)
                  .set({
                    walletBalance: balAfter,
                    reservedBalance: Math.max(
                      0,
                      Number((Number(creator.reservedBalance) - refund).toFixed(4)),
                    ),
                    updatedAt: new Date(),
                  })
                  .where(eq(users.id, creator.id));
                await tx.insert(transactions).values({
                  userId: creator.id,
                  type: 'job_refund',
                  amount: refund,
                  balanceBefore: balBefore,
                  balanceAfter: balAfter,
                  referenceType: 'job',
                  referenceId: String(job.id),
                  description: `Refunded $${refund.toFixed(2)} USD for rejected task "${job.title}"`,
                });
              }
            }
            const [updated] = await tx
              .update(tasks)
              .set({
                status: 'rejected',
                budgetRemaining: 0,
                remainingSlots: 0,
                updatedAt: new Date(),
              })
              .where(eq(tasks.id, taskId))
              .returning();
            if (job.creatorUserId) {
              await tx.insert(notifications).values({
                userId: job.creatorUserId,
                title: 'Posted Task Rejected',
                body:
                  note ||
                  `Your task "${job.title}" was rejected by moderation. Any remaining USD escrow has been refunded.`,
                type: 'warning',
              });
            }
            return updated;
          }

          const nextStatus = decision === 'approved' ? 'active' : decision;
          const [updated] = await tx
            .update(tasks)
            .set({
              status: nextStatus,
              ...(reward !== undefined ? { reward: Number(reward) } : {}),
              updatedAt: new Date(),
            })
            .where(eq(tasks.id, taskId))
            .returning();
          if (decision === 'approved' && job.creatorUserId) {
            await tx.insert(notifications).values({
              userId: job.creatorUserId,
              title: 'Posted Task Approved',
              body: `Your task "${job.title}" is now live in the marketplace.`,
              type: 'success',
            });
          }
          return updated;
        });

        await logAdminAction(req, `MODERATE_TASK_${decision.toUpperCase()}`, 'task', taskId, {
          reward,
          note,
        });
        res.json({ task: result });
      } catch (error) {
        if (error instanceof Error && error.message === 'TASK_NOT_FOUND') {
          res.status(404).json({ error: 'Task not found.' });
          return;
        }
        console.error('Moderate task error:', error);
        res.status(500).json({ error: 'Failed to moderate task.' });
      }
    },
  );

  router.delete('/tasks/:id', requirePermission('tasks:manage'), async (req: AuthRequest, res) => {
    try {
      const taskId = Number(req.params['id']);
      const [updated] = await db
        .update(tasks)
        .set({ status: 'cancelled', updatedAt: new Date() })
        .where(eq(tasks.id, taskId))
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'Task not found.' });
        return;
      }
      await logAdminAction(req, 'ARCHIVE_TASK', 'task', taskId, {});
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete task error:', error);
      res.status(500).json({ error: 'Failed to archive task.' });
    }
  });

  // AI Review Queue & Submissions
  router.get('/submissions', requirePermission('submissions:review'), async (_req, res) => {
    try {
      const rows = await db
        .select({
          submission: submissions,
          taskTitle: tasks.title,
          taskPlatform: tasks.platform,
          taskReward: tasks.reward,
          userName: users.displayName,
          userEmail: users.email,
          userHonorScore: users.honorScore,
        })
        .from(submissions)
        .innerJoin(tasks, eq(submissions.taskId, tasks.id))
        .innerJoin(users, eq(submissions.userId, users.id))
        .orderBy(desc(submissions.createdAt))
        .limit(150);
      res.json({ submissions: rows });
    } catch (error) {
      console.error('Admin submissions list error:', error);
      res.status(500).json({ error: 'Failed to load AI review queue.' });
    }
  });

  router.post(
    '/submissions/:id/review',
    requirePermission('submissions:review'),
    async (req: AuthRequest, res) => {
      try {
        const subId = Number(req.params['id']);
        const { decision, note } = req.body as {
          decision?: 'approved' | 'rejected';
          note?: string;
        };
        if (decision !== 'approved' && decision !== 'rejected') {
          res.status(400).json({ error: 'Decision must be approved or rejected.' });
          return;
        }
        const [sub] = await db
          .select()
          .from(submissions)
          .where(eq(submissions.id, subId))
          .limit(1);
        if (!sub) {
          res.status(404).json({ error: 'Submission not found.' });
          return;
        }

        if (decision === 'approved') {
          const result = await creditApprovedSubmission({
            submissionId: subId,
            reviewerUserId: req.dbUser!.id,
            reviewNote: note || 'Approved by admin reviewer',
          });
          await logAdminAction(req, 'APPROVE_SUBMISSION', 'submission', subId, { note });
          res.json(result);
          return;
        }

        if (sub.rewardCredited) {
          res.status(400).json({ error: 'Cannot reject a submission whose reward was already credited.' });
          return;
        }

        const [updated] = await db
          .update(submissions)
          .set({
            status: 'rejected',
            reviewedByUserId: req.dbUser!.id,
            reviewNote: note || 'Rejected by admin reviewer',
            reviewedAt: new Date(),
          })
          .where(eq(submissions.id, subId))
          .returning();

        await adjustUserScore({
          userId: sub.userId,
          scoreType: 'honor',
          delta: -5,
          reason: `Submission #${subId} rejected by reviewer: ${note || 'Policy mismatch'}`,
          actorUserId: req.dbUser!.id,
        });

        await db.insert(notifications).values({
          userId: sub.userId,
          title: 'Submission Rejected',
          body: note || 'Your task proof did not pass manual review.',
          type: 'warning',
        });

        await logAdminAction(req, 'REJECT_SUBMISSION', 'submission', subId, { note });
        res.json({ submission: updated });
      } catch (error) {
        console.error('Review submission error:', error);
        res.status(500).json({ error: 'Failed to review submission.' });
      }
    },
  );

  // Deposits Management
  router.get('/deposits', requirePermission('finance:manage'), async (_req, res) => {
    try {
      const rows = await db
        .select({
          deposit: deposits,
          userName: users.displayName,
          userEmail: users.email,
        })
        .from(deposits)
        .innerJoin(users, eq(deposits.userId, users.id))
        .orderBy(desc(deposits.createdAt))
        .limit(150);
      res.json({ deposits: rows });
    } catch (error) {
      console.error('Admin deposits error:', error);
      res.status(500).json({ error: 'Failed to load deposits.' });
    }
  });

  router.post(
    '/deposits/:id/review',
    requirePermission('finance:manage'),
    async (req: AuthRequest, res) => {
      try {
        const depId = Number(req.params['id']);
        const { decision, note } = req.body as {
          decision?: 'approved' | 'rejected';
          note?: string;
        };
        if (decision !== 'approved' && decision !== 'rejected') {
          res.status(400).json({ error: 'Decision must be approved or rejected.' });
          return;
        }

        const updated = await db.transaction(async (tx) => {
          const [dep] = await tx.select().from(deposits).where(eq(deposits.id, depId)).limit(1);
          if (!dep) throw new Error('NOT_FOUND');
          if (dep.status !== 'pending') throw new Error('ALREADY_REVIEWED');

          if (decision === 'approved') {
            const [u] = await tx.select().from(users).where(eq(users.id, dep.userId)).limit(1);
            const balBefore = Number(u.walletBalance);
            const balAfter = Number((balBefore + Number(dep.amount)).toFixed(4));
            await tx
              .update(users)
              .set({ walletBalance: balAfter, updatedAt: new Date() })
              .where(eq(users.id, u.id));
            await tx.insert(transactions).values({
              userId: u.id,
              type: 'deposit',
              amount: Number(dep.amount),
              balanceBefore: balBefore,
              balanceAfter: balAfter,
              referenceType: 'deposit',
              referenceId: String(dep.id),
              description: `Deposit approved (${dep.methodName} · TX ${dep.transactionId})`,
            });
            await tx.insert(notifications).values({
              userId: u.id,
              title: 'Deposit Credited',
              body: `+$${Number(dep.amount).toFixed(2)} added to your wallet via ${dep.methodName}.`,
              type: 'success',
            });
          } else {
            await tx.insert(notifications).values({
              userId: dep.userId,
              title: 'Deposit Rejected',
              body: note || `Deposit TX ${dep.transactionId} could not be verified.`,
              type: 'warning',
            });
          }

          const [resDep] = await tx
            .update(deposits)
            .set({
              status: decision,
              adminNote: note || '',
              reviewedByUserId: req.dbUser!.id,
              reviewedAt: new Date(),
            })
            .where(eq(deposits.id, dep.id))
            .returning();
          return resDep;
        });

        await logAdminAction(req, `DEPOSIT_${decision.toUpperCase()}`, 'deposit', depId, { note });
        res.json({ deposit: updated });
      } catch (error) {
        const msg = error instanceof Error ? error.message : '';
        if (msg === 'NOT_FOUND') {
          res.status(404).json({ error: 'Deposit not found.' });
          return;
        }
        if (msg === 'ALREADY_REVIEWED') {
          res.status(400).json({ error: 'Deposit was already reviewed.' });
          return;
        }
        console.error('Review deposit error:', error);
        res.status(500).json({ error: 'Failed to review deposit.' });
      }
    },
  );

  // Withdrawals Management
  router.get('/withdrawals', requirePermission('finance:manage'), async (_req, res) => {
    try {
      const rows = await db
        .select({
          withdrawal: withdrawals,
          userName: users.displayName,
          userEmail: users.email,
          userHonorScore: users.honorScore,
        })
        .from(withdrawals)
        .innerJoin(users, eq(withdrawals.userId, users.id))
        .orderBy(desc(withdrawals.createdAt))
        .limit(150);
      res.json({ withdrawals: rows });
    } catch (error) {
      console.error('Admin withdrawals error:', error);
      res.status(500).json({ error: 'Failed to load withdrawals.' });
    }
  });

  router.post(
    '/withdrawals/:id/review',
    requirePermission('finance:manage'),
    async (req: AuthRequest, res) => {
      try {
        const wdId = Number(req.params['id']);
        const { decision, note } = req.body as {
          decision?: 'approved' | 'rejected';
          note?: string;
        };
        if (decision !== 'approved' && decision !== 'rejected') {
          res.status(400).json({ error: 'Decision must be approved or rejected.' });
          return;
        }

        const updated = await db.transaction(async (tx) => {
          const [wd] = await tx
            .select()
            .from(withdrawals)
            .where(eq(withdrawals.id, wdId))
            .limit(1);
          if (!wd) throw new Error('NOT_FOUND');
          if (wd.status !== 'pending') throw new Error('ALREADY_REVIEWED');

          if (decision === 'rejected') {
            const [u] = await tx.select().from(users).where(eq(users.id, wd.userId)).limit(1);
            const balBefore = Number(u.walletBalance);
            const balAfter = Number((balBefore + Number(wd.amount)).toFixed(4));
            await tx
              .update(users)
              .set({ walletBalance: balAfter, updatedAt: new Date() })
              .where(eq(users.id, u.id));
            await tx.insert(transactions).values({
              userId: u.id,
              type: 'admin_adjust',
              amount: Number(wd.amount),
              balanceBefore: balBefore,
              balanceAfter: balAfter,
              referenceType: 'withdrawal',
              referenceId: String(wd.id),
              description: `Refunded rejected withdrawal #${wd.id}`,
            });
            await tx.insert(notifications).values({
              userId: u.id,
              title: 'Withdrawal Rejected & Refunded',
              body: note || `Withdrawal #${wd.id} was rejected and funds returned to wallet.`,
              type: 'warning',
            });
          } else {
            await tx.insert(notifications).values({
              userId: wd.userId,
              title: 'Withdrawal Paid',
              body: `$${Number(wd.netAmount).toFixed(2)} sent via ${wd.methodName}.`,
              type: 'success',
            });
          }

          const [resWd] = await tx
            .update(withdrawals)
            .set({
              status: decision,
              adminNote: note || '',
              reviewedByUserId: req.dbUser!.id,
              reviewedAt: new Date(),
            })
            .where(eq(withdrawals.id, wd.id))
            .returning();
          return resWd;
        });

        await logAdminAction(req, `WITHDRAW_${decision.toUpperCase()}`, 'withdrawal', wdId, { note });
        res.json({ withdrawal: updated });
      } catch (error) {
        const msg = error instanceof Error ? error.message : '';
        if (msg === 'NOT_FOUND') {
          res.status(404).json({ error: 'Withdrawal not found.' });
          return;
        }
        if (msg === 'ALREADY_REVIEWED') {
          res.status(400).json({ error: 'Withdrawal already reviewed.' });
          return;
        }
        console.error('Review withdrawal error:', error);
        res.status(500).json({ error: 'Failed to review withdrawal.' });
      }
    },
  );

  // Referrals Management
  router.get('/referrals', requirePermission('referrals:manage'), async (_req, res) => {
    try {
      const rows = await db
        .select({
          referral: referrals,
          referredName: users.displayName,
          referredEmail: users.email,
        })
        .from(referrals)
        .innerJoin(users, eq(referrals.referredUserId, users.id))
        .orderBy(desc(referrals.createdAt))
        .limit(150);
      res.json({ referrals: rows });
    } catch (error) {
      console.error('Admin referrals error:', error);
      res.status(500).json({ error: 'Failed to load referrals.' });
    }
  });

  router.patch('/referrals/:id', requirePermission('referrals:manage'), async (req: AuthRequest, res) => {
    try {
      const refId = Number(req.params['id']);
      const { status, fraudReason } = req.body as { status?: string; fraudReason?: string };
      if (!status) {
        res.status(400).json({ error: 'Status required.' });
        return;
      }
      const [updated] = await db
        .update(referrals)
        .set({ status, fraudReason: fraudReason || '' })
        .where(eq(referrals.id, refId))
        .returning();
      await logAdminAction(req, 'UPDATE_REFERRAL', 'referral', refId, { status, fraudReason });
      res.json({ referral: updated });
    } catch (error) {
      console.error('Update referral error:', error);
      res.status(500).json({ error: 'Failed to update referral.' });
    }
  });

  // Support Management
  router.get('/tickets', requirePermission('support:manage'), async (_req, res) => {
    try {
      const rows = await db
        .select({
          ticket: supportTickets,
          userName: users.displayName,
          userEmail: users.email,
        })
        .from(supportTickets)
        .innerJoin(users, eq(supportTickets.userId, users.id))
        .orderBy(desc(supportTickets.updatedAt))
        .limit(150);
      const ticketIds = rows.map((r) => r.ticket.id);
      const msgs = ticketIds.length
        ? await db
            .select()
            .from(ticketMessages)
            .where(inArray(ticketMessages.ticketId, ticketIds))
            .orderBy(ticketMessages.createdAt)
        : [];
      res.json({
        tickets: rows.map((r) => ({
          ...r,
          messages: msgs.filter((m) => m.ticketId === r.ticket.id),
        })),
      });
    } catch (error) {
      console.error('Admin tickets error:', error);
      res.status(500).json({ error: 'Failed to load tickets.' });
    }
  });

  router.post(
    '/tickets/:id/reply',
    requirePermission('support:manage'),
    async (req: AuthRequest, res) => {
      try {
        const ticketId = Number(req.params['id']);
        const { message } = req.body as { message?: string };
        if (!message?.trim()) {
          res.status(400).json({ error: 'Reply message required.' });
          return;
        }
        const [msg] = await db
          .insert(ticketMessages)
          .values({
            ticketId,
            senderUserId: req.dbUser!.id,
            senderRole: req.dbUser!.role,
            message: message.trim().slice(0, 4000),
          })
          .returning();
        await db
          .update(supportTickets)
          .set({
            status: 'in_progress',
            assignedAdminId: req.dbUser!.id,
            updatedAt: new Date(),
          })
          .where(eq(supportTickets.id, ticketId));
        await logAdminAction(req, 'REPLY_TICKET', 'ticket', ticketId, {});
        res.json({ message: msg });
      } catch (error) {
        console.error('Admin reply ticket error:', error);
        res.status(500).json({ error: 'Failed to reply to ticket.' });
      }
    },
  );

  router.patch('/tickets/:id', requirePermission('support:manage'), async (req: AuthRequest, res) => {
    try {
      const ticketId = Number(req.params['id']);
      const { status, assignedAdminId } = req.body as {
        status?: string;
        assignedAdminId?: number | null;
      };
      const [updated] = await db
        .update(supportTickets)
        .set({
          ...(status ? { status } : {}),
          ...(assignedAdminId !== undefined ? { assignedAdminId } : {}),
          updatedAt: new Date(),
        })
        .where(eq(supportTickets.id, ticketId))
        .returning();
      await logAdminAction(req, 'UPDATE_TICKET', 'ticket', ticketId, { status, assignedAdminId });
      res.json({ ticket: updated });
    } catch (error) {
      console.error('Update ticket error:', error);
      res.status(500).json({ error: 'Failed to update ticket.' });
    }
  });

  // Official Links Manager
  router.get('/official-links', requirePermission('links:manage'), async (_req, res) => {
    try {
      const rows = await db.select().from(officialLinks).orderBy(officialLinks.sortOrder);
      res.json({ links: rows });
    } catch (error) {
      console.error('Admin links error:', error);
      res.status(500).json({ error: 'Failed to load official links.' });
    }
  });

  router.post('/official-links', requirePermission('links:manage'), async (req: AuthRequest, res) => {
    try {
      const { key, label, url, category, icon, isEnabled, sortOrder } = req.body as {
        key?: string;
        label?: string;
        url?: string;
        category?: string;
        icon?: string;
        isEnabled?: boolean;
        sortOrder?: number;
      };
      if (!label || !url) {
        res.status(400).json({ error: 'Label and URL are required.' });
        return;
      }
      const slug =
        key ||
        label
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .slice(0, 40) +
          '_' +
          Date.now().toString().slice(-4);
      const [created] = await db
        .insert(officialLinks)
        .values({
          key: slug,
          label: label.trim(),
          url: url.trim(),
          category: category || 'official',
          icon: icon || 'globe',
          isEnabled: isEnabled ?? true,
          sortOrder: Number(sortOrder || 10),
        })
        .returning();
      await logAdminAction(req, 'CREATE_OFFICIAL_LINK', 'official_link', created.id, { label });
      res.json({ link: created });
    } catch (error) {
      console.error('Create link error:', error);
      res.status(500).json({ error: 'Failed to create official link.' });
    }
  });

  router.patch(
    '/official-links/:id',
    requirePermission('links:manage'),
    async (req: AuthRequest, res) => {
      try {
        const id = Number(req.params['id']);
        const body = req.body as Partial<typeof officialLinks.$inferInsert>;
        const [updated] = await db
          .update(officialLinks)
          .set({
            ...(body.label !== undefined ? { label: body.label } : {}),
            ...(body.url !== undefined ? { url: body.url } : {}),
            ...(body.category !== undefined ? { category: body.category } : {}),
            ...(body.isEnabled !== undefined ? { isEnabled: body.isEnabled } : {}),
            ...(body.sortOrder !== undefined ? { sortOrder: Number(body.sortOrder) } : {}),
            updatedAt: new Date(),
          })
          .where(eq(officialLinks.id, id))
          .returning();
        await logAdminAction(req, 'UPDATE_OFFICIAL_LINK', 'official_link', id, body as Record<string, unknown>);
        res.json({ link: updated });
      } catch (error) {
        console.error('Update link error:', error);
        res.status(500).json({ error: 'Failed to update official link.' });
      }
    },
  );

  router.delete(
    '/official-links/:id',
    requirePermission('links:manage'),
    async (req: AuthRequest, res) => {
      try {
        const id = Number(req.params['id']);
        await db.delete(officialLinks).where(eq(officialLinks.id, id));
        await logAdminAction(req, 'DELETE_OFFICIAL_LINK', 'official_link', id, {});
        res.json({ ok: true });
      } catch (error) {
        console.error('Delete link error:', error);
        res.status(500).json({ error: 'Failed to delete official link.' });
      }
    },
  );

  // Payment Methods & Deposit Address / QR Manager
  router.get('/payment-methods', requirePermission('payments:manage'), async (_req, res) => {
    try {
      const rows = await db.select().from(paymentMethods).where(sql`${paymentMethods.name} not like '% [deleted]'`).orderBy(paymentMethods.id);
      res.json({ paymentMethods: rows });
    } catch (error) {
      console.error('Admin payment methods error:', error);
      res.status(500).json({ error: 'Failed to load payment methods.' });
    }
  });

  router.post(
    '/payment-methods',
    requirePermission('payments:manage'),
    async (req: AuthRequest, res) => {
      try {
        const body = req.body as Partial<typeof paymentMethods.$inferInsert>;
        if (!body.name || !body.type || !body.accountAddress) {
          res.status(400).json({ error: 'Name, type, and deposit address are required.' });
          return;
        }
        const settings = await getPlatformSettings();
        const [created] = await db
          .insert(paymentMethods)
          .values({
            name: body.name.trim(),
            type: body.type,
            accountAddress: body.accountAddress.trim(),
            accountName: body.accountName || 'SL Global Treasury',
            qrCodeUrl: body.qrCodeUrl || '',
            instructions: body.instructions || '',
            minDeposit: Number(body.minDeposit ?? settings.minDepositAmount ?? 5),
            minWithdraw: Number(body.minWithdraw ?? settings.minWithdrawAmount ?? 10),
            feePercent: Number(body.feePercent ?? settings.withdrawFeePercent ?? 1.5),
            isEnabled: body.isEnabled ?? true,
            supportsDeposit: body.supportsDeposit ?? true,
            supportsWithdraw: body.supportsWithdraw ?? true,
          })
          .returning();
        await logAdminAction(req, 'CREATE_PAYMENT_METHOD', 'payment_method', created.id, {
          name: created.name,
        });
        res.json({ paymentMethod: created });
      } catch (error) {
        console.error('Create payment method error:', error);
        res.status(500).json({ error: 'Failed to add payment method.' });
      }
    },
  );

  router.patch(
    '/payment-methods/:id',
    requirePermission('payments:manage'),
    async (req: AuthRequest, res) => {
      try {
        const id = Number(req.params['id']);
        const body = req.body as Partial<typeof paymentMethods.$inferInsert>;
        const [updated] = await db
          .update(paymentMethods)
          .set({
            ...(body.name !== undefined && body.name.trim() ? { name: body.name.trim() } : {}),
            ...(body.type !== undefined && body.type ? { type: body.type } : {}),
            ...(body.supportsDeposit !== undefined ? { supportsDeposit: Boolean(body.supportsDeposit) } : {}),
            ...(body.supportsWithdraw !== undefined ? { supportsWithdraw: Boolean(body.supportsWithdraw) } : {}),
            ...(body.accountAddress !== undefined ? { accountAddress: body.accountAddress } : {}),
            ...(body.accountName !== undefined ? { accountName: body.accountName } : {}),
            ...(body.qrCodeUrl !== undefined ? { qrCodeUrl: body.qrCodeUrl } : {}),
            ...(body.instructions !== undefined ? { instructions: body.instructions } : {}),
            ...(body.minDeposit !== undefined ? { minDeposit: Number(body.minDeposit) } : {}),
            ...(body.minWithdraw !== undefined ? { minWithdraw: Number(body.minWithdraw) } : {}),
            ...(body.feePercent !== undefined ? { feePercent: Number(body.feePercent) } : {}),
            ...(body.isEnabled !== undefined ? { isEnabled: body.isEnabled } : {}),
            updatedAt: new Date(),
          })
          .where(eq(paymentMethods.id, id))
          .returning();
        await logAdminAction(
          req,
          'UPDATE_PAYMENT_METHOD',
          'payment_method',
          id,
          body as Record<string, unknown>,
        );
        res.json({ paymentMethod: updated });
      } catch (error) {
        console.error('Update payment method error:', error);
        res.status(500).json({ error: 'Failed to update payment method.' });
      }
    },
  );

  router.delete(
    '/payment-methods/:id',
    requirePermission('payments:manage'),
    async (req: AuthRequest, res) => {
      try {
        const id = Number(req.params['id']);
        const [method] = await db.select().from(paymentMethods).where(eq(paymentMethods.id, id)).limit(1);
        if (!method) { res.status(404).json({ error: 'Payment method not found.' }); return; }
        const refs = await db.select({
          c: sql<number>`((select count(*) from deposits where payment_method_id = ${id}) + (select count(*) from withdrawals where payment_method_id = ${id}))::int`,
        }).from(users).limit(1);
        if ((refs[0]?.c || 0) === 0) {
          await db.delete(paymentMethods).where(eq(paymentMethods.id, id));
        } else {
          // History exists: keep records safe, hide method everywhere.
          await db.update(paymentMethods).set({
            isEnabled: false, supportsDeposit: false, supportsWithdraw: false,
            name: method.name.endsWith(' [deleted]') ? method.name : `${method.name} [deleted]`,
            updatedAt: new Date(),
          }).where(eq(paymentMethods.id, id));
        }
        await logAdminAction(req, 'DELETE_PAYMENT_METHOD', 'payment_method', id, { name: method.name });
        res.json({ ok: true });
      } catch (error) {
        console.error('Delete payment method error:', error);
        res.status(500).json({ error: 'Failed to delete payment method.' });
      }
    },
  );

  // Banners Manager
  router.get('/banners', requirePermission('banners:manage'), async (_req, res) => {
    try {
      const rows = await db.select().from(banners).orderBy(banners.sortOrder);
      res.json({ banners: rows });
    } catch (error) {
      console.error('Admin banners error:', error);
      res.status(500).json({ error: 'Failed to load banners.' });
    }
  });

  router.post('/banners', requirePermission('banners:manage'), async (req: AuthRequest, res) => {
    try {
      const { title, subtitle, imageUrl, ctaLabel, ctaUrl, isEnabled, sortOrder } = req.body as {
        title?: string;
        subtitle?: string;
        imageUrl?: string;
        ctaLabel?: string;
        ctaUrl?: string;
        isEnabled?: boolean;
        sortOrder?: number;
      };
      if (!title) {
        res.status(400).json({ error: 'Banner title is required.' });
        return;
      }
      const [created] = await db
        .insert(banners)
        .values({
          title,
          subtitle: subtitle || '',
          imageUrl: imageUrl || '/src/assets/images/sl_hero_emerald_gold_1797171256890.jpg',
          ctaLabel: ctaLabel || 'Explore',
          ctaUrl: ctaUrl || '#tasks',
          isEnabled: isEnabled ?? true,
          sortOrder: Number(sortOrder || 10),
        })
        .returning();
      await logAdminAction(req, 'CREATE_BANNER', 'banner', created.id, { title });
      res.json({ banner: created });
    } catch (error) {
      console.error('Create banner error:', error);
      res.status(500).json({ error: 'Failed to create banner.' });
    }
  });

  router.patch('/banners/:id', requirePermission('banners:manage'), async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params['id']);
      const body = req.body as Partial<typeof banners.$inferInsert>;
      const [updated] = await db
        .update(banners)
        .set({
          ...(body.title !== undefined ? { title: body.title } : {}),
          ...(body.subtitle !== undefined ? { subtitle: body.subtitle } : {}),
          ...(body.isEnabled !== undefined ? { isEnabled: body.isEnabled } : {}),
        })
        .where(eq(banners.id, id))
        .returning();
      await logAdminAction(req, 'UPDATE_BANNER', 'banner', id, body as Record<string, unknown>);
      res.json({ banner: updated });
    } catch (error) {
      console.error('Update banner error:', error);
      res.status(500).json({ error: 'Failed to update banner.' });
    }
  });

  router.delete('/banners/:id', requirePermission('banners:manage'), async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params['id']);
      await db.delete(banners).where(eq(banners.id, id));
      await logAdminAction(req, 'DELETE_BANNER', 'banner', id, {});
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete banner error:', error);
      res.status(500).json({ error: 'Failed to delete banner.' });
    }
  });

  // Broadcast Notifications
  router.post(
    '/notifications',
    requirePermission('notifications:send'),
    async (req: AuthRequest, res) => {
      try {
        const { title, body, userId, type } = req.body as {
          title?: string;
          body?: string;
          userId?: number | null;
          type?: string;
        };
        if (!title || !body) {
          res.status(400).json({ error: 'Title and body are required.' });
          return;
        }
        const [created] = await db
          .insert(notifications)
          .values({
            userId: userId ?? null,
            title: title.trim(),
            body: body.trim(),
            type: type || 'info',
          })
          .returning();
        await logAdminAction(req, 'SEND_NOTIFICATION', 'notification', created.id, {
          title,
          userId: userId ?? 'broadcast',
        });
        res.json({ notification: created });
      } catch (error) {
        console.error('Send notification error:', error);
        res.status(500).json({ error: 'Failed to send notification.' });
      }
    },
  );

  // Audit Logs
  router.get('/audit-logs', requirePermission('audit:view'), async (_req, res) => {
    try {
      const rows = await db
        .select()
        .from(auditLogs)
        .orderBy(desc(auditLogs.createdAt))
        .limit(200);
      res.json({ logs: rows });
    } catch (error) {
      console.error('Audit logs error:', error);
      res.status(500).json({ error: 'Failed to load audit logs.' });
    }
  });

  // Settings
  router.get('/settings', requirePermission('settings:manage'), async (_req, res) => {
    try {
      const settings = await getPlatformSettings();
      res.json({ settings });
    } catch (error) {
      console.error('Load settings error:', error);
      res.status(500).json({ error: 'Failed to load settings.' });
    }
  });

  router.patch('/settings', requirePermission('settings:manage'), async (req: AuthRequest, res) => {
    try {
      const current = await getPlatformSettings();
      const incoming = req.body as Partial<typeof DEFAULT_SETTINGS>;
      const num = (v: unknown, min: number, max: number, fallback: number) => {
        const n = Number(v);
        return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
      };
      const merged = {
        ...current,
        ...(incoming.minHonorScoreForWithdraw !== undefined ? { minHonorScoreForWithdraw: num(incoming.minHonorScoreForWithdraw, 0, 100, current.minHonorScoreForWithdraw) } : {}),
        ...(incoming.minHonorScoreForAutoApprove !== undefined ? { minHonorScoreForAutoApprove: num(incoming.minHonorScoreForAutoApprove, 0, 100, current.minHonorScoreForAutoApprove) } : {}),
        ...(incoming.autoApproveConfidenceThreshold !== undefined ? { autoApproveConfidenceThreshold: num(incoming.autoApproveConfidenceThreshold, 0, 100, current.autoApproveConfidenceThreshold) } : {}),
        ...(incoming.referralRewardAmount !== undefined ? { referralRewardAmount: num(incoming.referralRewardAmount, 0, 100000, current.referralRewardAmount) } : {}),
        ...(incoming.dailyBonusAmount !== undefined ? { dailyBonusAmount: num(incoming.dailyBonusAmount, 0, 100000, current.dailyBonusAmount) } : {}),
        ...(incoming.leaderboardPrizeFirst !== undefined ? { leaderboardPrizeFirst: num(incoming.leaderboardPrizeFirst, 0, 1000000, current.leaderboardPrizeFirst) } : {}),
        ...(incoming.leaderboardPrizeSecond !== undefined ? { leaderboardPrizeSecond: num(incoming.leaderboardPrizeSecond, 0, 1000000, current.leaderboardPrizeSecond) } : {}),
        ...(incoming.leaderboardPrizeThird !== undefined ? { leaderboardPrizeThird: num(incoming.leaderboardPrizeThird, 0, 1000000, current.leaderboardPrizeThird) } : {}),
        ...(incoming.minWithdrawAmount !== undefined ? { minWithdrawAmount: num(incoming.minWithdrawAmount, 0, 1000000, current.minWithdrawAmount ?? 0) } : {}),
        ...(incoming.minDepositAmount !== undefined ? { minDepositAmount: num(incoming.minDepositAmount, 0, 1000000, current.minDepositAmount ?? 0) } : {}),
        ...(incoming.useGlobalWithdrawFee !== undefined ? { useGlobalWithdrawFee: Boolean(incoming.useGlobalWithdrawFee) } : {}),
        ...(incoming.withdrawFeePercent !== undefined ? { withdrawFeePercent: num(incoming.withdrawFeePercent, 0, 100, current.withdrawFeePercent ?? 1.5) } : {}),
        ...(incoming.jobFeePercent !== undefined ? { jobFeePercent: num(incoming.jobFeePercent, 0, 100, current.jobFeePercent ?? 10) } : {}),
        ...(incoming.minTaskReward !== undefined ? { minTaskReward: num(incoming.minTaskReward, 0, 100000, current.minTaskReward ?? 0.05) } : {}),
        ...(incoming.defaultTaskReward !== undefined ? { defaultTaskReward: num(incoming.defaultTaskReward, 0, 100000, current.defaultTaskReward ?? 0.1) } : {}),
        ...(incoming.maxTaskSlots !== undefined ? { maxTaskSlots: Math.floor(num(incoming.maxTaskSlots, 1, 1000000, current.maxTaskSlots ?? 10000)) } : {}),
        ...(incoming.signupBonusAmount !== undefined ? { signupBonusAmount: num(incoming.signupBonusAmount, 0, 100000, current.signupBonusAmount ?? 0) } : {}),
        ...(incoming.requireOfficialChannelForReferral !== undefined ? { requireOfficialChannelForReferral: Boolean(incoming.requireOfficialChannelForReferral) } : {}),
        ...(incoming.continueDelaySeconds !== undefined ? { continueDelaySeconds: num(incoming.continueDelaySeconds, 0, 3600, current.continueDelaySeconds) } : {}),
        ...(incoming.requireAdminApprovalForJobs !== undefined ? { requireAdminApprovalForJobs: Boolean(incoming.requireAdminApprovalForJobs) } : {}),
        ...(incoming.maintenanceMode !== undefined ? { maintenanceMode: Boolean(incoming.maintenanceMode) } : {}),
        ...(incoming.platformName !== undefined ? { platformName: String(incoming.platformName).slice(0, 80) || current.platformName } : {}),
      };

      await db
        .insert(appSettings)
        .values({
          key: 'platform_config',
          valueJson: merged,
          updatedByUserId: req.dbUser!.id,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: appSettings.key,
          set: {
            valueJson: merged,
            updatedByUserId: req.dbUser!.id,
            updatedAt: new Date(),
          },
        });

      await logAdminAction(req, 'UPDATE_SETTINGS', 'settings', 'platform_config', merged);
      res.json({ settings: merged });
    } catch (error) {
      console.error('Update settings error:', error);
      res.status(500).json({ error: 'Failed to save settings.' });
    }
  });

  // Marketplace Reports & Fraud Detection
  router.get('/reports', requirePermission('dashboard:view'), async (_req, res) => {
    try {
      const [
        walletTotals,
        pendingDepSum,
        pendingWdSum,
        subStats,
        platformStats,
        suspiciousUsers,
        flaggedSubmissions,
      ] = await Promise.all([
        db
          .select({
            totalWallets: sql<number>`coalesce(sum(${users.walletBalance}), 0)::float`,
            totalEscrow: sql<number>`coalesce(sum(${users.reservedBalance}), 0)::float`,
            totalPaidOut: sql<number>`coalesce(sum(${users.totalEarnings}), 0)::float`,
          })
          .from(users),
        db
          .select({ total: sql<number>`coalesce(sum(${deposits.amount}), 0)::float` })
          .from(deposits)
          .where(eq(deposits.status, 'pending')),
        db
          .select({ total: sql<number>`coalesce(sum(${withdrawals.amount}), 0)::float` })
          .from(withdrawals)
          .where(eq(withdrawals.status, 'pending')),
        db
          .select({
            total: sql<number>`count(*)::int`,
            approved: sql<number>`count(*) filter (where ${submissions.status} = 'approved')::int`,
            needsReview: sql<number>`count(*) filter (where ${submissions.status} = 'needs_review')::int`,
            rejected: sql<number>`count(*) filter (where ${submissions.status} = 'rejected')::int`,
          })
          .from(submissions),
        db
          .select({
            platform: tasks.platform,
            taskCount: sql<number>`count(*)::int`,
            openSlots: sql<number>`coalesce(sum(${tasks.remainingSlots}), 0)::int`,
            avgRewardUsd: sql<number>`coalesce(avg(${tasks.reward}), 0)::float`,
          })
          .from(tasks)
          .where(eq(tasks.status, 'active'))
          .groupBy(tasks.platform),
        db
          .select()
          .from(users)
          .where(or(lt(users.honorScore, 75), lt(users.trustScore, 40), eq(users.isSuspended, true)))
          .orderBy(users.honorScore)
          .limit(20),
        db
          .select({
            submission: submissions,
            userName: users.displayName,
            userEmail: users.email,
            taskTitle: tasks.title,
            taskPlatform: tasks.platform,
          })
          .from(submissions)
          .innerJoin(users, eq(submissions.userId, users.id))
          .innerJoin(tasks, eq(submissions.taskId, tasks.id))
          .where(and(or(eq(submissions.status, 'rejected'), eq(submissions.status, 'needs_review'))))
          .orderBy(desc(submissions.createdAt))
          .limit(25),
      ]);

      res.json({
        financials: {
          totalUserWalletsUsd: Number((walletTotals[0]?.totalWallets || 0).toFixed(2)),
          totalEscrowUsd: Number((walletTotals[0]?.totalEscrow || 0).toFixed(2)),
          totalPaidOutUsd: Number((walletTotals[0]?.totalPaidOut || 0).toFixed(2)),
          pendingDepositsUsd: Number((pendingDepSum[0]?.total || 0).toFixed(2)),
          pendingWithdrawalsUsd: Number((pendingWdSum[0]?.total || 0).toFixed(2)),
        },
        submissionsSummary: subStats[0] || {
          total: 0,
          approved: 0,
          needsReview: 0,
          rejected: 0,
        },
        platformBreakdown: platformStats,
        fraudAlerts: {
          suspiciousUsers,
          flaggedSubmissions,
        },
      });
    } catch (error) {
      console.error('Admin reports error:', error);
      res.status(500).json({ error: 'Failed to load reports and fraud analysis.' });
    }
  });

  // Social Task Categories Management
  router.get('/categories', requirePermission('tasks:manage'), async (_req, res) => {
    try {
      const categories = await getSocialCategories();
      res.json({ categories });
    } catch (error) {
      console.error('Load categories error:', error);
      res.status(500).json({ error: 'Failed to load social task categories.' });
    }
  });

  router.put('/categories', requirePermission('tasks:manage'), async (req: AuthRequest, res) => {
    try {
      const { categories } = req.body as { categories?: SocialCategoryConfig[] };
      if (!Array.isArray(categories) || categories.length === 0) {
        res.status(400).json({ error: 'Provide at least one category.' });
        return;
      }
      const sanitized = categories
        .map((c, idx) => ({
          id: String(c.id || `cat_${idx}_${Date.now()}`).slice(0, 60),
          name: String(c.name || '').trim().slice(0, 60),
          description: String(c.description || '').trim().slice(0, 160),
          isEnabled: Boolean(c.isEnabled),
        }))
        .filter((c) => c.name.length >= 2);

      if (sanitized.length === 0) {
        res.status(400).json({ error: 'Invalid categories list.' });
        return;
      }

      await db
        .insert(appSettings)
        .values({
          key: 'social_categories',
          valueJson: { categories: sanitized },
          updatedByUserId: req.dbUser!.id,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: appSettings.key,
          set: {
            valueJson: { categories: sanitized },
            updatedByUserId: req.dbUser!.id,
            updatedAt: new Date(),
          },
        });

      await logAdminAction(req, 'UPDATE_SOCIAL_CATEGORIES', 'settings', 'social_categories', {
        count: sanitized.length,
      });
      res.json({ categories: sanitized });
    } catch (error) {
      console.error('Save categories error:', error);
      res.status(500).json({ error: 'Failed to save social task categories.' });
    }
  });

  return router;
}
