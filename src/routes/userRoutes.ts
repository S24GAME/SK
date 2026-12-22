import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express from 'express';
import multer from 'multer';
import { and, desc, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  banners,
  deposits,
  notifications,
  officialLinks,
  paymentMethods,
  referrals,
  scoreHistory,
  submissions,
  supportTickets,
  taskSessions,
  tasks,
  ticketMessages,
  transactions,
  users,
  withdrawals,
} from '../db/schema.ts';
import { ensureSeedData, getPlatformSettings, getSocialCategories } from '../db/seed.ts';
import {
  runHighThinkingAnalysis,
  runMapsGroundedDiscovery,
  runSearchGroundedVerification,
  verifyTaskProofWithAI,
} from '../lib/gemini.ts';
import { adjustUserScore, creditApprovedSubmission } from '../lib/wallet.ts';
import { getSupabasePublicConfig, uploadToSupabaseStorage } from '../lib/supabase-admin.ts';
import { botUsername, takePendingReferral } from '../lib/telegramBot.ts';
import {
  generateReferralCode,
  isBootstrapTelegramAdmin,
  optionalAuth,
  requireActiveUser,
  requireAuth,
  signTelegramSessionToken,
  verifyTelegramWebAppInitData,
  type AuthRequest,
} from '../middleware/auth.ts';

export const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
]);

const MIME_TO_EXT: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type. Allowed: PNG, JPG, WEBP, GIF, MP4, WEBM, MOV.'));
    }
  },
});

function deriveTargetHandle(explicitHandle?: string, targetUrl?: string): string {
  const clean = (explicitHandle || '').trim();
  if (clean) return clean.slice(0, 80);
  if (!targetUrl) return '@official';
  try {
    const parsed = new URL(targetUrl);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const last = segments[segments.length - 1] || parsed.hostname.replace(/^www\./, '');
    if (last.startsWith('@')) return last.slice(0, 80);
    if (/^(t\.me|telegram\.me)$/i.test(parsed.hostname) && segments[0]) {
      return `@${segments[0].replace(/^@/, '')}`.slice(0, 80);
    }
    if (segments[0]?.startsWith('@')) return segments[0].slice(0, 80);
    return `@${last.replace(/^@/, '')}`.slice(0, 80);
  } catch {
    return '@official';
  }
}

async function getUserPendingEarnings(userId: number): Promise<number> {
  const [row] = await db
    .select({
      pending: sql<number>`coalesce(sum(${tasks.reward}), 0)::float`,
    })
    .from(submissions)
    .innerJoin(tasks, eq(submissions.taskId, tasks.id))
    .where(
      and(
        eq(submissions.userId, userId),
        inArray(submissions.status, ['pending', 'ai_checking', 'needs_review']),
      ),
    );
  return Number((row?.pending || 0).toFixed(2));
}

function isSafeMediaUrl(urlStr: string): boolean {
  if (!urlStr) return true;
  if (urlStr.startsWith('/api/uploads/')) return true;
  return isSafeHttpUrl(urlStr);
}

function isSafeHttpUrl(urlStr: string): boolean {
  if (!urlStr) return false;
  try {
    const parsed = new URL(urlStr);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

async function applyReferralIfEligible(
  referredUserId: number,
  referralCodeInput?: string,
): Promise<{ applied: boolean; reason: string }> {
  const code = (referralCodeInput || '').trim().toUpperCase();
  if (!code) return { applied: false, reason: 'no_code' };
  const [user] = await db.select().from(users).where(eq(users.id, referredUserId)).limit(1);
  if (!user) return { applied: false, reason: 'user_not_found' };
  if (user.referredByUserId) return { applied: false, reason: 'already_referred' };

  const [referrer] = await db
    .select()
    .from(users)
    .where(sql`upper(${users.referralCode}) = ${code}`)
    .limit(1);
  if (!referrer) {
    console.log(`Referral not applied: code ${code} has no referrer`);
    return { applied: false, reason: 'code_not_found' };
  }

  // Prevent self-referral
  if (referrer.id === user.id || (referrer.email && user.email && referrer.email === user.email)) {
    return { applied: false, reason: 'self_referral' };
  }

  const existingRef = await db
    .select()
    .from(referrals)
    .where(eq(referrals.referredUserId, user.id))
    .limit(1);
  if (existingRef.length > 0) return { applied: false, reason: 'already_referred' };

  await db
    .update(users)
    .set({ referredByUserId: referrer.id, updatedAt: new Date() })
    .where(eq(users.id, user.id));

  await db.insert(referrals).values({
    referrerUserId: referrer.id,
    referredUserId: user.id,
    referralCode: code,
    status: 'Waiting First Task',
    channelJoined: false,
    firstTaskApproved: false,
  });
  console.log(`Referral applied: user ${user.id} referred by ${referrer.id} (${code})`);
  return { applied: true, reason: 'applied' };
}

export function createUserRouter() {
  const router = express.Router();

  // Bootstrap public + optional user state
  router.get('/bootstrap', optionalAuth, async (req: AuthRequest, res) => {
    try {
      await ensureSeedData();
      const [links, activeBanners, activeTasks, settings, categories, topEarners, counts] =
        await Promise.all([
          db
            .select()
            .from(officialLinks)
            .where(eq(officialLinks.isEnabled, true))
            .orderBy(officialLinks.sortOrder),
          db
            .select()
            .from(banners)
            .where(eq(banners.isEnabled, true))
            .orderBy(banners.sortOrder),
          db
            .select()
            .from(tasks)
            .where(eq(tasks.status, 'active'))
            .orderBy(desc(tasks.isFeatured), desc(tasks.createdAt))
            .limit(40),
          getPlatformSettings(),
          getSocialCategories(),
          db
            .select({
              id: users.id,
              displayName: users.displayName,
              avatarUrl: users.avatarUrl,
              totalEarnings: users.totalEarnings,
              honorScore: users.honorScore,
              isPremium: users.isPremium,
            })
            .from(users)
            .orderBy(desc(users.totalEarnings))
            .limit(10),
          db
            .select({
              totalUsers: sql<number>`count(*)::int`,
              totalPaidOut: sql<number>`coalesce(sum(${users.totalEarnings}), 0)::float`,
            })
            .from(users),
        ]);

      const [subCount] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(submissions)
        .where(eq(submissions.status, 'approved'));

      const pendingEarnings = req.dbUser ? await getUserPendingEarnings(req.dbUser.id) : 0;

      // Signed-in user's OWN paid out + referral count for Home stats
      // (not global/bot-wide totals). Guests get 0.
      let myTotalPaidOut = 0;
      let myTotalReferrals = 0;
      if (req.dbUser) {
        const [paid] = await db
          .select({
            total: sql<number>`coalesce(sum(${withdrawals.netAmount}), 0)::float`,
          })
          .from(withdrawals)
          .where(
            and(eq(withdrawals.userId, req.dbUser.id), eq(withdrawals.status, 'approved')),
          );
        myTotalPaidOut = Number((paid?.total || 0).toFixed(2));
        const [refCount] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(referrals)
          .where(eq(referrals.referrerUserId, req.dbUser.id));
        myTotalReferrals = refCount?.count || 0;
      }

      // Recent REAL approved (paid) withdrawals for the Home live popup,
      // anonymized server-side. Empty when none exist — never fabricated.
      const recentWd = await db
        .select({
          amount: withdrawals.netAmount,
          methodName: withdrawals.methodName,
          createdAt: withdrawals.createdAt,
          reviewedAt: withdrawals.reviewedAt,
          displayName: users.displayName,
        })
        .from(withdrawals)
        .innerJoin(users, eq(withdrawals.userId, users.id))
        .where(eq(withdrawals.status, 'approved'))
        .orderBy(desc(withdrawals.reviewedAt), desc(withdrawals.createdAt))
        .limit(10);
      const recentWithdrawals = recentWd.map((w) => {
        const first = (w.displayName || 'M').trim().charAt(0).toUpperCase() || 'M';
        return {
          name: `${first}***`,
          amount: Number(w.amount),
          methodName: w.methodName,
          at: (w.reviewedAt || w.createdAt)?.toISOString?.() || null,
        };
      });

      res.json({
        officialLinks: links,
        banners: activeBanners,
        tasks: activeTasks,
        leaderboard: topEarners,
        recentWithdrawals,
        socialCategories: categories.filter((c) => c.isEnabled),
        settings: {
          minHonorScoreForWithdraw: settings.minHonorScoreForWithdraw,
          referralRewardAmount: settings.referralRewardAmount,
          dailyBonusAmount: settings.dailyBonusAmount,
          leaderboardPrizeFirst: settings.leaderboardPrizeFirst ?? 5,
          leaderboardPrizeSecond: settings.leaderboardPrizeSecond ?? 3,
          leaderboardPrizeThird: settings.leaderboardPrizeThird ?? 1,
          minWithdrawAmount: settings.minWithdrawAmount ?? 0,
          minDepositAmount: settings.minDepositAmount ?? 0,
          useGlobalWithdrawFee: settings.useGlobalWithdrawFee ?? false,
          withdrawFeePercent: settings.withdrawFeePercent ?? 1.5,
          jobFeePercent: settings.jobFeePercent ?? 10,
          minTaskReward: settings.minTaskReward ?? 0.05,
          defaultTaskReward: settings.defaultTaskReward ?? 0.1,
          maxTaskSlots: settings.maxTaskSlots ?? 10000,
          signupBonusAmount: settings.signupBonusAmount ?? 0,
          requireOfficialChannelForReferral: settings.requireOfficialChannelForReferral,
          continueDelaySeconds: settings.continueDelaySeconds,
          platformName: settings.platformName,
        },
        stats: {
          totalUsers: counts[0]?.totalUsers || 0,
          activeTasksCount: activeTasks.length,
          approvedSubmissions: subCount?.count || 0,
          totalPaidOut: Number((counts[0]?.totalPaidOut || 0).toFixed(2)),
          myTotalPaidOut,
          myTotalReferrals,
        },
        user: req.dbUser ? { ...req.dbUser, pendingEarnings } : null,
        telegramBotUsername: botUsername(),
        authConfig: getSupabasePublicConfig(),
      });
    } catch (error) {
      console.error('Bootstrap failed:', error);
      res.status(500).json({ error: 'Failed to load application data.' });
    }
  });

  router.get('/auth/config', (_req, res) => {
    res.json(getSupabasePublicConfig());
  });

  // Sync Supabase session & optional referral code
  router.post('/auth/session', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureSeedData();
      const { referralCode, telegramUser } = req.body as {
        referralCode?: string;
        telegramUser?: { id?: number; username?: string; is_premium?: boolean };
      };
      if (referralCode) {
        await applyReferralIfEligible(req.dbUser!.id, referralCode);
      }
      if (telegramUser?.id) {
        const tgIdStr = String(telegramUser.id);
        const conflict = await db
          .select({ id: users.id })
          .from(users)
          .where(and(eq(users.telegramId, tgIdStr), ne(users.id, req.dbUser!.id)))
          .limit(1);
        if (conflict.length === 0) {
          await db
            .update(users)
            .set({
              telegramId: tgIdStr,
              telegramUsername: telegramUser.username || req.dbUser!.telegramUsername,
              isPremium: Boolean(telegramUser.is_premium) || req.dbUser!.isPremium,
              updatedAt: new Date(),
            })
            .where(eq(users.id, req.dbUser!.id));
        }
      }
      const [fresh] = await db
        .select()
        .from(users)
        .where(eq(users.id, req.dbUser!.id))
        .limit(1);
      res.json({ user: fresh });
    } catch (error) {
      console.error('Session sync error:', error);
      res.status(500).json({ error: 'Failed to sync user session.' });
    }
  });

  // Cryptographic Telegram WebApp initData authentication
  router.post('/auth/telegram', async (req, res) => {
    try {
      await ensureSeedData();
      const { initData, referralCode } = req.body as {
        initData?: string;
        referralCode?: string;
      };
      if (!initData || typeof initData !== 'string') {
        res.status(400).json({ error: 'Missing Telegram initData.' });
        return;
      }

      const verified = verifyTelegramWebAppInitData(initData);
      if (!verified.valid || !verified.user) {
        res.status(401).json({ error: verified.reason || 'Invalid Telegram authentication.' });
        return;
      }

      const tgId = String(verified.user.id);
      const displayName =
        [verified.user.first_name, verified.user.last_name].filter(Boolean).join(' ') ||
        verified.user.username ||
        `TG User ${tgId}`;
      const isBootstrapAdmin = isBootstrapTelegramAdmin(tgId);

      const existing = await db
        .select()
        .from(users)
        .where(eq(users.telegramId, tgId))
        .limit(1);

      let userRecord = existing[0];
      if (!userRecord) {
        const signupSettings = await getPlatformSettings();
        const uid = `tg_${tgId}`;
        const [inserted] = await db
          .insert(users)
          .values({
            uid,
            displayName,
            avatarUrl: verified.user.photo_url || '',
            telegramId: tgId,
            telegramUsername: verified.user.username || '',
            role: isBootstrapAdmin ? 'Super Admin' : 'User',
            isPremium: Boolean(verified.user.is_premium) || isBootstrapAdmin,
            referralCode: generateReferralCode(uid),
            honorScore: 100,
            trustScore: 50,
            walletBalance: Math.max(0, Number(signupSettings.signupBonusAmount) || 0),
          })
          .returning();
        userRecord = inserted;
      } else {
        const [updated] = await db
          .update(users)
          .set({
            displayName,
            telegramUsername: verified.user.username || userRecord.telegramUsername,
            avatarUrl: verified.user.photo_url || userRecord.avatarUrl,
            // Promote on every login, not only at account creation: the
            // owner account may predate SUPER_ADMIN_TELEGRAM_ID being set.
            ...(isBootstrapAdmin ? { role: 'Super Admin' } : {}),
            isPremium:
              Boolean(verified.user.is_premium) || userRecord.isPremium || isBootstrapAdmin,
            updatedAt: new Date(),
          })
          .where(eq(users.id, userRecord.id))
          .returning();
        userRecord = updated;
      }

      const refCode = referralCode || verified.startParam || takePendingReferral(tgId);
      if (refCode) {
        await applyReferralIfEligible(userRecord.id, refCode);
      }

      const token = signTelegramSessionToken(userRecord.uid, tgId);
      res.json({ token, user: userRecord });
    } catch (error) {
      console.error('Telegram auth error:', error);
      res.status(500).json({ error: 'Telegram authentication failed.' });
    }
  });

  // Current user profile, notifications & score history
  router.get('/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.dbUser!.id;
      const [userNotifications, userScoreHistory, pendingEarnings] = await Promise.all([
        db
          .select()
          .from(notifications)
          .where(or(eq(notifications.userId, uid), isNull(notifications.userId)))
          .orderBy(desc(notifications.createdAt))
          .limit(25),
        db
          .select()
          .from(scoreHistory)
          .where(eq(scoreHistory.userId, uid))
          .orderBy(desc(scoreHistory.createdAt))
          .limit(20),
        getUserPendingEarnings(uid),
      ]);
      const [referralRows, wdRows] = await Promise.all([
        db.select({ count: sql<number>`count(*)::int` }).from(referrals).where(eq(referrals.referrerUserId, uid)),
        db.select().from(withdrawals).where(eq(withdrawals.userId, uid)).orderBy(desc(withdrawals.createdAt)).limit(10),
      ]);
      res.json({
        user: { ...req.dbUser, pendingEarnings, referralCount: Number(referralRows[0]?.count || 0), withdrawalHistory: wdRows.map((w:any)=>({id:w.id,amount:Number(w.amount),status:w.status,methodName:w.methodName||w.paymentMethodName||'',createdAt:w.createdAt})) },
        notifications: userNotifications,
        scoreHistory: userScoreHistory,
      });
    } catch (error) {
      console.error('Fetch /me error:', error);
      res.status(500).json({ error: 'Failed to load profile.' });
    }
  });

  router.post('/notifications/read', requireAuth, async (req: AuthRequest, res) => {
    try {
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(eq(notifications.userId, req.dbUser!.id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Mark notifications read error:', error);
      res.status(500).json({ error: 'Failed to mark notifications read.' });
    }
  });

  // Daily bonus claim
  router.post('/daily-bonus/claim', requireAuth, requireActiveUser, async (req: AuthRequest, res) => {
    try {
      const settings = await getPlatformSettings();
      const userId = req.dbUser!.id;
      const now = new Date();
      const todayStr = now.toISOString().slice(0, 10);

      const result = await db.transaction(async (tx) => {
        const [u] = await tx.select().from(users).where(eq(users.id, userId)).limit(1);
        if (!u) throw new Error('User not found');

        if (u.dailyBonusLastClaimedAt) {
          const lastStr = new Date(u.dailyBonusLastClaimedAt).toISOString().slice(0, 10);
          if (lastStr === todayStr) {
            return { alreadyClaimed: true, user: u };
          }
        }

        const bonus = Number(settings.dailyBonusAmount);
        const balBefore = Number(u.walletBalance);
        const balAfter = Number((balBefore + bonus).toFixed(4));
        const newToday =
          u.lastActiveDate === todayStr
            ? Number((Number(u.todayEarnings) + bonus).toFixed(4))
            : bonus;

        const [updated] = await tx
          .update(users)
          .set({
            walletBalance: balAfter,
            todayEarnings: newToday,
            totalEarnings: Number((Number(u.totalEarnings) + bonus).toFixed(4)),
            dailyBonusLastClaimedAt: now,
            dailyStreak: u.dailyStreak + 1,
            lastActiveDate: todayStr,
            updatedAt: now,
          })
          .where(eq(users.id, u.id))
          .returning();

        await tx.insert(transactions).values({
          userId: u.id,
          type: 'daily_bonus',
          amount: bonus,
          balanceBefore: balBefore,
          balanceAfter: balAfter,
          referenceType: 'daily_bonus',
          referenceId: todayStr,
          description: `Daily check-in bonus (Streak #${u.dailyStreak + 1})`,
        });

        return { alreadyClaimed: false, bonus, user: updated };
      });

      if (result.alreadyClaimed) {
        res.status(400).json({ error: 'Daily bonus already claimed today. Return tomorrow!' });
        return;
      }
      res.json(result);
    } catch (error) {
      console.error('Daily bonus claim error:', error);
      res.status(500).json({ error: 'Failed to claim daily bonus.' });
    }
  });

  // Upload endpoint for screenshots, videos, deposit receipts, and support attachments
  router.post('/upload', requireAuth, requireActiveUser, (req: AuthRequest, res) => {
    upload.single('file')(req, res, async (err) => {
      if (err) {
        const tooBig = (err as { code?: string }).code === 'LIMIT_FILE_SIZE';
        res.status(400).json({
          error: tooBig
            ? 'File is too large. Maximum upload size is 50MB — please compress the video and try again.'
            : err.message || 'Upload failed.',
        });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'No file attached.' });
        return;
      }
      const ext = MIME_TO_EXT[req.file.mimetype] || '.bin';
      const safeName = `${Date.now()}_${crypto.randomBytes(12).toString('hex')}${ext}`;
      // Prefer Supabase Storage so job videos / proof survive restarts.
      const publicUrl = await uploadToSupabaseStorage({
        buffer: req.file.buffer,
        mimeType: req.file.mimetype,
        filename: safeName,
      });
      if (publicUrl) {
        res.json({ url: publicUrl, mimeType: req.file.mimetype, size: req.file.size, storage: 'supabase' });
        return;
      }
      const targetPath = path.resolve(UPLOADS_DIR, safeName);
      if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid upload path.' });
        return;
      }
      fs.writeFileSync(targetPath, req.file.buffer);
      res.json({
        url: `/api/uploads/${safeName}`,
        mimeType: req.file.mimetype,
        size: req.file.size,
        storage: 'local',
      });
    });
  });

  // List active tasks with optional filters
  router.get('/tasks', async (req, res) => {
    try {
      await ensureSeedData();
      const platform = typeof req.query['platform'] === 'string' ? req.query['platform'] : '';
      const q = typeof req.query['q'] === 'string' ? req.query['q'].trim().toLowerCase() : '';
      const rows = await db
        .select()
        .from(tasks)
        .where(eq(tasks.status, 'active'))
        .orderBy(desc(tasks.isFeatured), desc(tasks.createdAt))
        .limit(100);

      const filtered = rows.filter((t) => {
        if (platform && platform !== 'All' && t.platform !== platform) return false;
        if (q && !t.title.toLowerCase().includes(q) && !t.description.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      });
      res.json({ tasks: filtered });
    } catch (error) {
      console.error('List tasks error:', error);
      res.status(500).json({ error: 'Failed to load tasks.' });
    }
  });

  // Start Task Flow Step 1: Open Task
  router.post('/tasks/:id/open', requireAuth, requireActiveUser, async (req: AuthRequest, res) => {
    try {
      const taskId = Number(req.params['id']);
      if (!Number.isInteger(taskId) || taskId <= 0) {
        res.status(400).json({ error: 'Invalid task ID.' });
        return;
      }
      const [task] = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1);
      if (!task || task.status !== 'active' || task.remainingSlots <= 0) {
        res.status(400).json({ error: 'This task is no longer active or has no remaining slots.' });
        return;
      }
      if (task.creatorUserId === req.dbUser!.id) {
        res.status(400).json({ error: 'You cannot complete your own posted job.' });
        return;
      }

      const existingSub = await db
        .select()
        .from(submissions)
        .where(
          and(
            eq(submissions.taskId, taskId),
            eq(submissions.userId, req.dbUser!.id),
            ne(submissions.status, 'rejected'),
          ),
        )
        .limit(1);
      if (existingSub.length > 0) {
        res.status(400).json({ error: 'You have already submitted proof for this task.' });
        return;
      }

      const existingSessions = await db
        .select()
        .from(taskSessions)
        .where(
          and(
            eq(taskSessions.taskId, taskId),
            eq(taskSessions.userId, req.dbUser!.id),
            or(eq(taskSessions.status, 'opened'), eq(taskSessions.status, 'continued')),
          ),
        )
        .limit(1);

      if (existingSessions.length > 0) {
        res.json({ session: existingSessions[0], task });
        return;
      }

      const [session] = await db
        .insert(taskSessions)
        .values({
          taskId,
          userId: req.dbUser!.id,
          status: 'opened',
        })
        .returning();

      res.json({ session, task });
    } catch (error) {
      console.error('Open task error:', error);
      res.status(500).json({ error: 'Failed to open task session.' });
    }
  });

  // Start Task Flow Step 2: Continue (verifies Open Task happened & task still active)
  router.post(
    '/tasks/:id/continue',
    requireAuth,
    requireActiveUser,
    async (req: AuthRequest, res) => {
      try {
        const taskId = Number(req.params['id']);
        const [task] = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1);
        if (!task || task.status !== 'active' || task.remainingSlots <= 0) {
          res.status(400).json({ error: 'Task is inactive or full.' });
          return;
        }

        const [session] = await db
          .select()
          .from(taskSessions)
          .where(and(eq(taskSessions.taskId, taskId), eq(taskSessions.userId, req.dbUser!.id)))
          .orderBy(desc(taskSessions.openedAt))
          .limit(1);

        if (!session) {
          res.status(400).json({ error: 'Please click Open Task before continuing.' });
          return;
        }

        const [updated] = await db
          .update(taskSessions)
          .set({ status: 'continued', continueUnlockedAt: new Date() })
          .where(eq(taskSessions.id, session.id))
          .returning();

        res.json({ session: updated, task });
      } catch (error) {
        console.error('Continue task error:', error);
        res.status(500).json({ error: 'Failed to unlock proof submission.' });
      }
    },
  );

  // Start Task Flow Step 3: Submit Proof -> AI Verification -> Reward
  router.post(
    '/tasks/:id/submit',
    requireAuth,
    requireActiveUser,
    async (req: AuthRequest, res) => {
      try {
        const taskId = Number(req.params['id']);
        const { proofType, proofText, proofUrl, proofMediaUrl, proofMediaMime } = req.body as {
          proofType?: string;
          proofText?: string;
          proofUrl?: string;
          proofMediaUrl?: string;
          proofMediaMime?: string;
        };

        const [task] = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1);
        if (!task || task.status !== 'active' || task.remainingSlots <= 0) {
          res.status(400).json({ error: 'Task is no longer active or has no remaining slots.' });
          return;
        }

        const [session] = await db
          .select()
          .from(taskSessions)
          .where(and(eq(taskSessions.taskId, taskId), eq(taskSessions.userId, req.dbUser!.id)))
          .orderBy(desc(taskSessions.openedAt))
          .limit(1);

        if (!session || session.status !== 'continued') {
          res.status(400).json({
            error: 'Step sequence required: Open Task and click Continue before submitting proof.',
          });
          return;
        }

        const existingSub = await db
          .select()
          .from(submissions)
          .where(
            and(
              eq(submissions.taskId, taskId),
              eq(submissions.userId, req.dbUser!.id),
              ne(submissions.status, 'rejected'),
            ),
          )
          .limit(1);
        if (existingSub.length > 0) {
          res.status(400).json({ error: 'Duplicate submission blocked for this task.' });
          return;
        }

        const cleanText = (proofText || '').trim().slice(0, 2000);
        const cleanUrl = (proofUrl || '').trim().slice(0, 500);
        if (cleanUrl && !isSafeHttpUrl(cleanUrl)) {
          res.status(400).json({ error: 'Proof URL must start with http:// or https://.' });
          return;
        }
        if (proofMediaUrl && !isSafeMediaUrl(proofMediaUrl)) {
          res.status(400).json({ error: 'Proof media must be an uploaded file or an https:// link.' });
          return;
        }
        if (!cleanText && !cleanUrl && !proofMediaUrl) {
          res.status(400).json({ error: 'Please provide proof text, URL, or uploaded media.' });
          return;
        }

        // Read uploaded media safely if present
        let mediaBase64: string | undefined;
        let mediaHashInput = '';
        if (proofMediaUrl && proofMediaUrl.startsWith('/api/uploads/')) {
          const filename = path.basename(proofMediaUrl);
          const resolved = path.resolve(UPLOADS_DIR, filename);
          if (resolved.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(resolved)) {
            const buf = fs.readFileSync(resolved);
            // Only small images go to AI; videos are reviewed by the poster/admin.
            if ((proofMediaMime || '').startsWith('image/') && buf.length <= 5 * 1024 * 1024) {
              mediaBase64 = buf.toString('base64');
            }
            mediaHashInput = crypto.createHash('sha256').update(buf).digest('hex');
          }
        }

        if (!mediaHashInput && proofMediaUrl) mediaHashInput = proofMediaUrl;
        const proofHash = crypto
          .createHash('sha256')
          .update(`${taskId}:${cleanText}:${cleanUrl}:${mediaHashInput}`)
          .digest('hex');

        const dupHashRows = await db
          .select({ id: submissions.id })
          .from(submissions)
          .where(and(eq(submissions.proofHash, proofHash), ne(submissions.status, 'rejected')))
          .limit(1);

        const settings = await getPlatformSettings();

        let aiResult;
        if (task.isUserJob) {
          // Posted jobs (e.g. "edit this video for me") are reviewed by the
          // job poster, who watches/downloads the proof video and approves.
          aiResult = {
            decision: 'needs_review' as const,
            confidence: 0,
            reason: 'Submitted to the job poster for review. You will be notified when they approve or reject.',
            checks: {
              ocrSummary: 'Poster review',
              mediaIntegrity: proofMediaUrl ? 'Video/media attached' : 'No media attached',
              urlValidation: cleanUrl ? 'Format valid' : 'N/A',
              duplicateRisk: dupHashRows.length > 0 ? 'Duplicate hash found' : 'Unique hash',
              manipulationDetected: false,
              spamDetected: false,
              fraudRiskLevel: 'low' as const,
            },
          };
        } else try {
          aiResult = await verifyTaskProofWithAI({
            taskTitle: task.title,
            taskPlatform: task.platform,
            taskDescription: task.description,
            taskInstructions: task.instructions,
            targetUrl: task.targetUrl,
            expectedProofType: proofType || task.proofType,
            proofText: cleanText,
            proofUrl: cleanUrl,
            mediaBase64,
            mediaMime: proofMediaMime,
            isDuplicateHash: dupHashRows.length > 0,
            userHonorScore: req.dbUser!.honorScore,
            minHonorForAutoApprove: settings.minHonorScoreForAutoApprove,
            autoApproveConfidenceThreshold: settings.autoApproveConfidenceThreshold,
          });
        } catch (aiErr) {
          console.error('Gemini AI verification error:', aiErr);
          aiResult = {
            decision: 'needs_review' as const,
            confidence: 0,
            reason:
              aiErr instanceof Error
                ? `AI verification queued for manual review (${aiErr.message}).`
                : 'AI verification queued for manual review.',
            checks: {
              ocrSummary: 'Pending manual inspection',
              mediaIntegrity: 'Pending manual inspection',
              urlValidation: cleanUrl ? 'Format valid' : 'N/A',
              duplicateRisk: dupHashRows.length > 0 ? 'Duplicate hash found' : 'Unique hash',
              manipulationDetected: false,
              spamDetected: false,
              fraudRiskLevel: 'medium' as const,
            },
          };
        }

        const [createdSub] = await db
          .insert(submissions)
          .values({
            taskId,
            userId: req.dbUser!.id,
            sessionId: session.id,
            proofType: proofType || task.proofType,
            proofText: cleanText,
            proofUrl: cleanUrl,
            proofMediaUrl: proofMediaUrl || '',
            proofMediaMime: proofMediaMime || '',
            proofHash,
            status: aiResult.decision,
            aiVerdict: aiResult.decision,
            aiConfidence: aiResult.confidence,
            aiReason: aiResult.reason,
            aiChecksJson: aiResult.checks,
            rewardCredited: false,
          })
          .returning();

        await db
          .update(taskSessions)
          .set({ status: 'submitted' })
          .where(eq(taskSessions.id, session.id));

        if (aiResult.decision === 'approved') {
          const credited = await creditApprovedSubmission({
            submissionId: createdSub.id,
            reviewNote: 'Auto-approved by Gemini AI Verification Engine',
          });
          res.json({
            submission: credited.submission,
            aiResult,
            rewardCredited: !credited.alreadyCredited,
            balanceAfter: credited.balanceAfter,
          });
          return;
        }

        if (aiResult.decision === 'rejected') {
          // Fake/manipulated/duplicate proof: Honor -10, Trust -10 (recorded
          // in score history). Plain rejection: Honor -2, Trust -1.
          const fakeProof =
            dupHashRows.length > 0 ||
            aiResult.checks.manipulationDetected ||
            aiResult.checks.fraudRiskLevel === 'high';
          const honorDelta = fakeProof ? -10 : -2;
          const trustDelta = fakeProof ? -10 : -1;
          const penaltyReason = fakeProof
            ? `Fake proof detected on submission #${createdSub.id}: ${aiResult.reason.slice(0, 120)}`
            : `Submission #${createdSub.id} rejected by AI: ${aiResult.reason.slice(0, 120)}`;
          await adjustUserScore({ userId: req.dbUser!.id, scoreType: 'honor', delta: honorDelta, reason: penaltyReason });
          await adjustUserScore({ userId: req.dbUser!.id, scoreType: 'trust', delta: trustDelta, reason: penaltyReason });
          await db.insert(notifications).values({
            userId: req.dbUser!.id,
            title: fakeProof ? '⚠️ Fake Proof Detected — Honor -10' : 'Task Proof Rejected',
            body: `${aiResult.reason} Honor ${honorDelta}.`,
            type: 'warning',
          });
        } else {
          if (task.isUserJob && task.creatorUserId) {
            await db.insert(notifications).values({
              userId: task.creatorUserId,
              title: 'New submission on your job',
              body: `A worker submitted proof for "${task.title}". Open My Job to watch and review it.`,
              type: 'info',
            });
          }
          // Needs Review -> update referral state if waiting first task
          await db
            .update(referrals)
            .set({ status: 'Under Review' })
            .where(
              and(
                eq(referrals.referredUserId, req.dbUser!.id),
                eq(referrals.firstTaskApproved, false),
              ),
            );
        }

        res.json({
          submission: createdSub,
          aiResult,
          rewardCredited: false,
        });
      } catch (error) {
        console.error('Submit proof error:', error);
        res.status(500).json({ error: 'Failed to process task submission.' });
      }
    },
  );

  router.get('/submissions/mine', requireAuth, async (req: AuthRequest, res) => {
    try {
      const rows = await db
        .select({
          submission: submissions,
          taskTitle: tasks.title,
          taskPlatform: tasks.platform,
          taskReward: tasks.reward,
        })
        .from(submissions)
        .innerJoin(tasks, eq(submissions.taskId, tasks.id))
        .where(eq(submissions.userId, req.dbUser!.id))
        .orderBy(desc(submissions.createdAt))
        .limit(50);
      res.json({ submissions: rows });
    } catch (error) {
      console.error('My submissions error:', error);
      res.status(500).json({ error: 'Failed to load submissions.' });
    }
  });

  // User Job Posting & My Jobs
  router.get('/jobs/mine', requireAuth, async (req: AuthRequest, res) => {
    try {
      const rows = await db
        .select()
        .from(tasks)
        .where(and(eq(tasks.creatorUserId, req.dbUser!.id), eq(tasks.isUserJob, true)))
        .orderBy(desc(tasks.createdAt))
        .limit(50);
      res.json({ jobs: rows });
    } catch (error) {
      console.error('Fetch my jobs error:', error);
      res.status(500).json({ error: 'Failed to load your jobs.' });
    }
  });

  router.post('/jobs', requireAuth, requireActiveUser, async (req: AuthRequest, res) => {
    try {
      const {
        title,
        description,
        instructions,
        platform,
        taskType,
        targetHandle,
        category,
        rewardPerUser,
        totalSlots,
        targetUrl,
        proofType,
        country,
        language,
        deadline,
        mediaImageUrl,
        mediaVideoUrl,
        publish,
      } = req.body as {
        title?: string;
        description?: string;
        instructions?: string;
        platform?: string;
        taskType?: string;
        targetHandle?: string;
        category?: string;
        rewardPerUser?: number;
        totalSlots?: number;
        targetUrl?: string;
        proofType?: string;
        country?: string;
        language?: string;
        deadline?: string;
        mediaImageUrl?: string;
        mediaVideoUrl?: string;
        publish?: boolean;
      };

      const cleanPlatform = (platform || 'TikTok').trim();
      const cleanTaskType = (taskType || 'Follow').trim().slice(0, 60);
      const cleanTarget = (targetUrl || '').trim();
      const cleanHandle = deriveTargetHandle(targetHandle, cleanTarget);
      const cleanTitle = (title || `${cleanPlatform} ${cleanTaskType} — ${cleanHandle}`).trim();
      const rawDesc = (description || instructions || '').trim();
      // Never silently block publishing for short instructions: complete them.
      const cleanDesc =
        rawDesc.length >= 10
          ? rawDesc
          : `${rawDesc} ${cleanPlatform} ${cleanTaskType} task${
              cleanHandle ? ` for ${cleanHandle}` : ''
            }. Complete the task exactly as instructed and submit clear proof.`.trim();
      const reward = Number(rewardPerUser);
      const slots = Math.floor(Number(totalSlots));

      if (cleanTitle.length < 4) {
        res.status(400).json({ error: 'Provide a valid task title (min 4 chars) or a target handle/URL.' });
        return;
      }
      const cleanMediaImage = (mediaImageUrl || '').trim().slice(0, 500);
      const cleanMediaVideo = (mediaVideoUrl || '').trim().slice(0, 500);
      if (!isSafeMediaUrl(cleanMediaImage) || !isSafeMediaUrl(cleanMediaVideo)) {
        res.status(400).json({ error: 'Attached media must be an uploaded file or an https:// link.' });
        return;
      }
      // A video-edit style job may have no page/channel URL at all.
      if (cleanTarget && !isSafeHttpUrl(cleanTarget)) {
        res.status(400).json({ error: 'Target URL must start with http:// or https://.' });
        return;
      }
      if (!cleanTarget && !cleanMediaVideo && !cleanMediaImage) {
        res.status(400).json({ error: 'Add a target URL or attach a video/image for workers.' });
        return;
      }
      const settings = await getPlatformSettings();
      const minReward = Math.max(0, Number(settings.minTaskReward ?? 0.05));
      if (!Number.isFinite(reward) || reward < minReward) {
        res.status(400).json({ error: `Minimum reward per worker is $${minReward.toFixed(2)} USD.` });
        return;
      }
      const maxSlots = Math.max(1, Math.floor(Number(settings.maxTaskSlots ?? 10000)));
      if (!Number.isInteger(slots) || slots < 1 || slots > maxSlots) {
        res.status(400).json({ error: `Total workers must be between 1 and ${maxSlots.toLocaleString()}.` });
        return;
      }

      const publishStatus = settings.requireAdminApprovalForJobs ? 'pending_approval' : 'active';
      const totalBudget = Number((reward * slots).toFixed(4));
      const jobFeePercent = Math.min(100, Math.max(0, Number(settings.jobFeePercent ?? 10) || 0));
      const platformFee = publish ? Number(((totalBudget * jobFeePercent) / 100).toFixed(4)) : 0;
      const totalCharge = Number((totalBudget + platformFee).toFixed(4));

      const created = await db.transaction(async (tx) => {
        const [u] = await tx.select().from(users).where(eq(users.id, req.dbUser!.id)).limit(1);
        if (!u) throw new Error('User not found');

        if (publish) {
          if (Number(u.walletBalance) < totalCharge) {
            throw new Error(
              `INSUFFICIENT_BALANCE: Need $${totalCharge.toFixed(2)} USD to publish (budget $${totalBudget.toFixed(2)} + platform fee ${jobFeePercent}% $${platformFee.toFixed(2)}), but wallet balance is $${Number(u.walletBalance).toFixed(2)} USD.`,
            );
          }

          const balBefore = Number(u.walletBalance);
          const balAfter = Number((balBefore - totalCharge).toFixed(4));
          await tx
            .update(users)
            .set({
              walletBalance: balAfter,
              reservedBalance: Number((Number(u.reservedBalance) + totalBudget).toFixed(4)),
              updatedAt: new Date(),
            })
            .where(eq(users.id, u.id));

          const [job] = await tx
            .insert(tasks)
            .values({
              title: cleanTitle.slice(0, 140),
              description: cleanDesc.slice(0, 2000),
              instructions: (instructions || cleanDesc).slice(0, 2000),
              platform: cleanPlatform,
              taskType: cleanTaskType,
              targetHandle: cleanHandle,
              category: category || 'Social Growth',
              reward,
              estimatedTime: '2 min',
              difficulty: reward >= 1 ? 'Medium' : 'Easy',
              targetUrl: cleanTarget,
              proofType: proofType || 'screenshot',
              isAiVerified: true,
              isFeatured: false,
              totalSlots: slots,
              remainingSlots: slots,
              participantCount: 0,
              status: publishStatus,
              country: country || 'Global',
              language: language || 'English',
              deadline: deadline || '',
              creatorUserId: u.id,
              isUserJob: true,
              budgetTotal: totalBudget,
              budgetRemaining: totalBudget,
              mediaImageUrl: cleanMediaImage,
              mediaVideoUrl: cleanMediaVideo,
            })
            .returning();

          await tx.insert(transactions).values({
            userId: u.id,
            type: 'job_reserve',
            amount: -totalBudget,
            balanceBefore: balBefore,
            balanceAfter: Number((balBefore - totalBudget).toFixed(4)),
            referenceType: 'job',
            referenceId: String(job.id),
            description: `USD escrow reserved for "${job.title}" (${slots} workers)`,
          });
          if (platformFee > 0) {
            await tx.insert(transactions).values({
              userId: u.id,
              type: 'platform_fee',
              amount: -platformFee,
              balanceBefore: Number((balBefore - totalBudget).toFixed(4)),
              balanceAfter: balAfter,
              referenceType: 'job',
              referenceId: String(job.id),
              description: `Platform fee ${jobFeePercent}% for job "${job.title}"`,
            });
          }

          return job;
        } else {
          const [draftJob] = await tx
            .insert(tasks)
            .values({
              title: cleanTitle.slice(0, 140),
              description: cleanDesc.slice(0, 2000),
              instructions: (instructions || cleanDesc).slice(0, 2000),
              platform: cleanPlatform,
              taskType: cleanTaskType,
              targetHandle: cleanHandle,
              category: category || 'Social Growth',
              reward,
              estimatedTime: '2 min',
              difficulty: reward >= 1 ? 'Medium' : 'Easy',
              targetUrl: cleanTarget,
              proofType: proofType || 'screenshot',
              isAiVerified: true,
              isFeatured: false,
              totalSlots: slots,
              remainingSlots: slots,
              participantCount: 0,
              status: 'draft',
              country: country || 'Global',
              language: language || 'English',
              deadline: deadline || '',
              creatorUserId: u.id,
              isUserJob: true,
              budgetTotal: totalBudget,
              budgetRemaining: 0,
              mediaImageUrl: cleanMediaImage,
              mediaVideoUrl: cleanMediaVideo,
            })
            .returning();
          return draftJob;
        }
      });

      res.json({ job: created, platformFee, totalCharged: publish ? totalCharge : 0 });
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('INSUFFICIENT_BALANCE:')) {
        res.status(400).json({ error: error.message.replace('INSUFFICIENT_BALANCE: ', '') });
        return;
      }
      console.error('Create job error:', error);
      res.status(500).json({
        error: `Job publish failed: ${error instanceof Error ? error.message.slice(0, 200) : 'unknown server error'}. Balance deducted hoy nai — abar try koro ba Admin ke janao.`,
      });
    }
  });

  router.patch('/jobs/:id', requireAuth, requireActiveUser, async (req: AuthRequest, res) => {
    try {
      const jobId = Number(req.params['id']);
      const {
        action, title, description, rewardPerUser, totalSlots, country, language, deadline,
        platform, taskType, targetHandle, targetUrl, category, proofType, mediaImageUrl, mediaVideoUrl,
      } = req.body as {
          action?: 'publish' | 'pause' | 'resume' | 'cancel' | 'edit';
          title?: string;
          description?: string;
          rewardPerUser?: number;
          totalSlots?: number;
          country?: string;
          language?: string;
          deadline?: string;
          platform?: string;
          taskType?: string;
          targetHandle?: string;
          targetUrl?: string;
          category?: string;
          proofType?: string;
          mediaImageUrl?: string;
          mediaVideoUrl?: string;
        };

      const updated = await db.transaction(async (tx) => {
        const [job] = await tx
          .select()
          .from(tasks)
          .where(
            and(
              eq(tasks.id, jobId),
              eq(tasks.creatorUserId, req.dbUser!.id),
              eq(tasks.isUserJob, true),
            ),
          )
          .limit(1);
        if (!job) throw new Error('JOB_NOT_FOUND');

        if (action === 'edit') {
          if (job.status !== 'draft') {
            throw new Error('ONLY_DRAFT_EDITABLE');
          }
          const nextReward = rewardPerUser ? Number(rewardPerUser) : job.reward;
          const nextSlots = totalSlots ? Math.floor(Number(totalSlots)) : job.totalSlots;
          const nextBudget = Number((nextReward * nextSlots).toFixed(4));
          const [resJob] = await tx
            .update(tasks)
            .set({
              title: title ? title.trim().slice(0, 140) : job.title,
              description: description ? description.trim().slice(0, 2000) : job.description,
              reward: nextReward,
              totalSlots: nextSlots,
              remainingSlots: nextSlots,
              budgetTotal: nextBudget,
              country: country || job.country,
              language: language || job.language,
              deadline: deadline ?? job.deadline,
              platform: platform?.trim() || job.platform,
              taskType: taskType?.trim().slice(0, 60) || job.taskType,
              targetHandle: targetHandle !== undefined ? deriveTargetHandle(targetHandle, targetUrl || job.targetUrl) : job.targetHandle,
              targetUrl: targetUrl !== undefined ? targetUrl.trim() : job.targetUrl,
              category: category || job.category,
              proofType: proofType || job.proofType,
              mediaImageUrl: mediaImageUrl !== undefined && isSafeMediaUrl(mediaImageUrl.trim()) ? mediaImageUrl.trim().slice(0, 500) : job.mediaImageUrl,
              mediaVideoUrl: mediaVideoUrl !== undefined && isSafeMediaUrl(mediaVideoUrl.trim()) ? mediaVideoUrl.trim().slice(0, 500) : job.mediaVideoUrl,
              instructions: description ? description.trim().slice(0, 2000) : job.instructions,
              updatedAt: new Date(),
            })
            .where(eq(tasks.id, job.id))
            .returning();
          return resJob;
        }

        if (action === 'publish') {
          if (job.status !== 'draft') throw new Error('ALREADY_PUBLISHED');
          const [u] = await tx.select().from(users).where(eq(users.id, req.dbUser!.id)).limit(1);
          const totalBudget = Number((job.reward * job.totalSlots).toFixed(4));
          const feeSettings = await getPlatformSettings();
          const jobFeePercent = Math.min(100, Math.max(0, Number(feeSettings.jobFeePercent ?? 10) || 0));
          const platformFee = Number(((totalBudget * jobFeePercent) / 100).toFixed(4));
          const totalCharge = Number((totalBudget + platformFee).toFixed(4));
          if (Number(u.walletBalance) < totalCharge) {
            throw new Error(
              `INSUFFICIENT_BALANCE: Need $${totalCharge.toFixed(2)} to publish draft (budget $${totalBudget.toFixed(2)} + platform fee ${jobFeePercent}% $${platformFee.toFixed(2)}).`,
            );
          }
          const balBefore = Number(u.walletBalance);
          const balAfter = Number((balBefore - totalCharge).toFixed(4));
          await tx
            .update(users)
            .set({
              walletBalance: balAfter,
              reservedBalance: Number((Number(u.reservedBalance) + totalBudget).toFixed(4)),
              updatedAt: new Date(),
            })
            .where(eq(users.id, u.id));
          await tx.insert(transactions).values({
            userId: u.id,
            type: 'job_reserve',
            amount: -totalBudget,
            balanceBefore: balBefore,
            balanceAfter: Number((balBefore - totalBudget).toFixed(4)),
            referenceType: 'job',
            referenceId: String(job.id),
            description: `Published draft job "${job.title}"`,
          });
          if (platformFee > 0) {
            await tx.insert(transactions).values({
              userId: u.id,
              type: 'platform_fee',
              amount: -platformFee,
              balanceBefore: Number((balBefore - totalBudget).toFixed(4)),
              balanceAfter: balAfter,
              referenceType: 'job',
              referenceId: String(job.id),
              description: `Platform fee ${jobFeePercent}% for job "${job.title}"`,
            });
          }
          const settings = await getPlatformSettings();
          const [resJob] = await tx
            .update(tasks)
            .set({
              status: settings.requireAdminApprovalForJobs ? 'pending_approval' : 'active',
              budgetTotal: totalBudget,
              budgetRemaining: totalBudget,
              updatedAt: new Date(),
            })
            .where(eq(tasks.id, job.id))
            .returning();
          return resJob;
        }

        if (action === 'pause') {
          if (job.status !== 'active') throw new Error('INVALID_STATE');
          const [resJob] = await tx
            .update(tasks)
            .set({ status: 'paused', updatedAt: new Date() })
            .where(eq(tasks.id, job.id))
            .returning();
          return resJob;
        }

        if (action === 'resume') {
          if (job.status !== 'paused' || job.remainingSlots <= 0) throw new Error('INVALID_STATE');
          const [resJob] = await tx
            .update(tasks)
            .set({ status: 'active', updatedAt: new Date() })
            .where(eq(tasks.id, job.id))
            .returning();
          return resJob;
        }

        if (action === 'cancel') {
          if (
            job.status === 'cancelled' ||
            job.status === 'completed' ||
            job.status === 'rejected'
          ) {
            throw new Error('INVALID_STATE');
          }
          const refund = Number(job.budgetRemaining);
          if (refund > 0) {
            const [u] = await tx.select().from(users).where(eq(users.id, req.dbUser!.id)).limit(1);
            const balBefore = Number(u.walletBalance);
            const balAfter = Number((balBefore + refund).toFixed(4));
            await tx
              .update(users)
              .set({
                walletBalance: balAfter,
                reservedBalance: Math.max(0, Number((Number(u.reservedBalance) - refund).toFixed(4))),
                updatedAt: new Date(),
              })
              .where(eq(users.id, u.id));
            await tx.insert(transactions).values({
              userId: u.id,
              type: 'job_refund',
              amount: refund,
              balanceBefore: balBefore,
              balanceAfter: balAfter,
              referenceType: 'job',
              referenceId: String(job.id),
              description: `Refunded remaining escrow for cancelled job "${job.title}"`,
            });
          }
          const [resJob] = await tx
            .update(tasks)
            .set({
              status: 'cancelled',
              budgetRemaining: 0,
              remainingSlots: 0,
              updatedAt: new Date(),
            })
            .where(eq(tasks.id, job.id))
            .returning();
          return resJob;
        }

        throw new Error('INVALID_ACTION');
      });

      res.json({ job: updated });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Job update failed.';
      if (msg === 'JOB_NOT_FOUND') {
        res.status(404).json({ error: 'Job not found.' });
        return;
      }
      if (msg === 'ONLY_DRAFT_EDITABLE') {
        res.status(400).json({ error: 'Only draft jobs can be edited directly.' });
        return;
      }
      if (msg.startsWith('INSUFFICIENT_BALANCE:')) {
        res.status(400).json({ error: msg.replace('INSUFFICIENT_BALANCE: ', '') });
        return;
      }
      if (msg === 'INVALID_STATE' || msg === 'INVALID_ACTION' || msg === 'ALREADY_PUBLISHED') {
        res.status(400).json({ error: 'Action not allowed for the current job status.' });
        return;
      }
      console.error('Update job error:', error);
      res.status(500).json({
        error: `Job publish/update failed: ${msg.slice(0, 200)}. Balance deducted hoy nai — abar try koro ba Admin ke janao.`,
      });
    }
  });


  // Job poster: submissions received on my posted job
  router.get('/jobs/:id/submissions', requireAuth, async (req: AuthRequest, res) => {
    try {
      const jobId = Number(req.params['id']);
      const [job] = await db
        .select()
        .from(tasks)
        .where(and(eq(tasks.id, jobId), eq(tasks.creatorUserId, req.dbUser!.id), eq(tasks.isUserJob, true)))
        .limit(1);
      if (!job) {
        res.status(404).json({ error: 'Job not found.' });
        return;
      }
      const rows = await db
        .select({
          submission: submissions,
          workerName: users.displayName,
          workerAvatarUrl: users.avatarUrl,
          workerHonorScore: users.honorScore,
        })
        .from(submissions)
        .innerJoin(users, eq(submissions.userId, users.id))
        .where(eq(submissions.taskId, jobId))
        .orderBy(desc(submissions.createdAt))
        .limit(100);
      res.json({ job, submissions: rows });
    } catch (error) {
      console.error('Job submissions error:', error);
      res.status(500).json({ error: 'Failed to load job submissions.' });
    }
  });

  // Job poster: approve (credits worker from escrow) or reject a submission
  router.post(
    '/jobs/:id/submissions/:submissionId/review',
    requireAuth,
    requireActiveUser,
    async (req: AuthRequest, res) => {
      try {
        const jobId = Number(req.params['id']);
        const submissionId = Number(req.params['submissionId']);
        const { decision, note } = req.body as { decision?: string; note?: string };
        if (decision !== 'approve' && decision !== 'reject') {
          res.status(400).json({ error: 'Decision must be approve or reject.' });
          return;
        }
        const [job] = await db
          .select()
          .from(tasks)
          .where(and(eq(tasks.id, jobId), eq(tasks.creatorUserId, req.dbUser!.id), eq(tasks.isUserJob, true)))
          .limit(1);
        if (!job) {
          res.status(404).json({ error: 'Job not found.' });
          return;
        }
        const [sub] = await db
          .select()
          .from(submissions)
          .where(and(eq(submissions.id, submissionId), eq(submissions.taskId, jobId)))
          .limit(1);
        if (!sub) {
          res.status(404).json({ error: 'Submission not found.' });
          return;
        }
        if (sub.status === 'approved' || sub.rewardCredited) {
          res.status(400).json({ error: 'This submission is already approved and paid.' });
          return;
        }
        if (decision === 'approve') {
          const credited = await creditApprovedSubmission({
            submissionId: sub.id,
            reviewerUserId: req.dbUser!.id,
            reviewNote: (note || '').trim().slice(0, 300) || 'Approved by job poster',
          });
          res.json({ submission: credited.submission, rewardCredited: !credited.alreadyCredited });
          return;
        }
        const [updated] = await db
          .update(submissions)
          .set({
            status: 'rejected',
            reviewedByUserId: req.dbUser!.id,
            reviewNote: (note || '').trim().slice(0, 300) || 'Rejected by job poster',
            reviewedAt: new Date(),
          })
          .where(eq(submissions.id, sub.id))
          .returning();
        await db.insert(notifications).values({
          userId: sub.userId,
          title: 'Job submission rejected',
          body: `The poster rejected your proof for "${job.title}".${note ? ` Note: ${String(note).slice(0, 160)}` : ''} You can submit again.`,
          type: 'warning',
        });
        res.json({ submission: updated, rewardCredited: false });
      } catch (error) {
        console.error('Job submission review error:', error);
        res.status(500).json({ error: error instanceof Error ? error.message : 'Review failed.' });
      }
    },
  );

  // Wallet, Deposits, Withdrawals
  router.get('/payment-methods', async (_req, res) => {
    try {
      await ensureSeedData();
      const methods = await db
        .select()
        .from(paymentMethods)
        .where(eq(paymentMethods.isEnabled, true))
        .orderBy(paymentMethods.id);
      const settings = await getPlatformSettings();
      res.json({
        paymentMethods: methods.map((m) => ({
          ...m,
          minDeposit: Math.max(m.minDeposit, Number(settings.minDepositAmount) || 0),
          minWithdraw: Math.max(m.minWithdraw, Number(settings.minWithdrawAmount) || 0),
          feePercent: settings.useGlobalWithdrawFee
            ? Math.max(0, Number(settings.withdrawFeePercent) || 0)
            : m.feePercent,
        })),
      });
    } catch (error) {
      console.error('Load payment methods error:', error);
      res.status(500).json({ error: 'Failed to load payment methods.' });
    }
  });

  router.get('/wallet', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.dbUser!.id;
      const [txRows, depRows, wdRows, settings, pendingEarnings] = await Promise.all([
        db
          .select()
          .from(transactions)
          .where(eq(transactions.userId, uid))
          .orderBy(desc(transactions.createdAt))
          .limit(50),
        db
          .select()
          .from(deposits)
          .where(eq(deposits.userId, uid))
          .orderBy(desc(deposits.createdAt))
          .limit(30),
        db
          .select()
          .from(withdrawals)
          .where(eq(withdrawals.userId, uid))
          .orderBy(desc(withdrawals.createdAt))
          .limit(30),
        getPlatformSettings(),
        getUserPendingEarnings(uid),
      ]);
      res.json({
        user: { ...req.dbUser, pendingEarnings },
        pendingEarnings,
        transactions: txRows,
        deposits: depRows,
        withdrawals: wdRows,
        minHonorScoreForWithdraw: settings.minHonorScoreForWithdraw,
      });
    } catch (error) {
      console.error('Wallet fetch error:', error);
      res.status(500).json({ error: 'Failed to fetch wallet.' });
    }
  });

  router.post('/deposits', requireAuth, requireActiveUser, async (req: AuthRequest, res) => {
    try {
      const { paymentMethodId, amount, transactionId, proofUrl } = req.body as {
        paymentMethodId?: number;
        amount?: number;
        transactionId?: string;
        proofUrl?: string;
      };
      const cleanTxId = (transactionId || '').trim();
      const depAmount = Number(amount);

      if (!paymentMethodId || !cleanTxId || cleanTxId.length < 4) {
        res.status(400).json({ error: 'Payment method and valid Transaction ID are required.' });
        return;
      }

      const [method] = await db
        .select()
        .from(paymentMethods)
        .where(eq(paymentMethods.id, Number(paymentMethodId)))
        .limit(1);
      if (!method || !method.isEnabled || !method.supportsDeposit) {
        res.status(400).json({ error: 'Selected payment method is unavailable for deposits.' });
        return;
      }
      const depSettings = await getPlatformSettings();
      const effectiveMinDeposit = Math.max(method.minDeposit, Number(depSettings.minDepositAmount) || 0);
      if (!Number.isFinite(depAmount) || depAmount < effectiveMinDeposit) {
        res.status(400).json({
          error: `Minimum deposit for ${method.name} is $${effectiveMinDeposit.toFixed(2)}.`,
        });
        return;
      }

      const dupTx = await db
        .select({ id: deposits.id })
        .from(deposits)
        .where(eq(deposits.transactionId, cleanTxId))
        .limit(1);
      if (dupTx.length > 0) {
        res.status(400).json({ error: 'This Transaction ID has already been submitted.' });
        return;
      }

      const [created] = await db
        .insert(deposits)
        .values({
          userId: req.dbUser!.id,
          paymentMethodId: method.id,
          methodName: method.name,
          amount: depAmount,
          transactionId: cleanTxId.slice(0, 120),
          proofUrl: proofUrl || '',
          status: 'pending',
        })
        .returning();

      res.json({ deposit: created });
    } catch (error) {
      console.error('Deposit submit error:', error);
      res.status(500).json({ error: 'Failed to submit deposit request.' });
    }
  });

  router.post('/withdrawals', requireAuth, requireActiveUser, async (req: AuthRequest, res) => {
    try {
      const settings = await getPlatformSettings();
      const { paymentMethodId, amount, destinationAddress } = req.body as {
        paymentMethodId?: number;
        amount?: number;
        destinationAddress?: string;
      };
      const dest = (destinationAddress || '').trim();
      const wdAmount = Number(amount);

      if (!paymentMethodId || dest.length < 4) {
        res.status(400).json({ error: 'Payment method and destination wallet/account are required.' });
        return;
      }

      if (req.dbUser!.honorScore < settings.minHonorScoreForWithdraw) {
        res.status(403).json({
          error: `Withdrawals require an Honor Score of at least ${settings.minHonorScoreForWithdraw}. Your score is ${req.dbUser!.honorScore}.`,
        });
        return;
      }

      const [method] = await db
        .select()
        .from(paymentMethods)
        .where(eq(paymentMethods.id, Number(paymentMethodId)))
        .limit(1);
      if (!method || !method.isEnabled || !method.supportsWithdraw) {
        res.status(400).json({ error: 'Selected payment method is unavailable for withdrawals.' });
        return;
      }
      const effectiveMinWithdraw = Math.max(method.minWithdraw, Number(settings.minWithdrawAmount) || 0);
      if (!Number.isFinite(wdAmount) || wdAmount < effectiveMinWithdraw) {
        res.status(400).json({
          error: `Minimum withdrawal for ${method.name} is $${effectiveMinWithdraw.toFixed(2)}.`,
        });
        return;
      }

      const effectiveFeePercent = settings.useGlobalWithdrawFee
        ? Math.max(0, Number(settings.withdrawFeePercent) || 0)
        : method.feePercent;
      const feeAmount = Number(((wdAmount * effectiveFeePercent) / 100).toFixed(4));
      const netAmount = Number((wdAmount - feeAmount).toFixed(4));

      const created = await db.transaction(async (tx) => {
        const [u] = await tx.select().from(users).where(eq(users.id, req.dbUser!.id)).limit(1);
        if (!u || Number(u.walletBalance) < wdAmount) {
          throw new Error('INSUFFICIENT_BALANCE');
        }
        const balBefore = Number(u.walletBalance);
        const balAfter = Number((balBefore - wdAmount).toFixed(4));
        await tx
          .update(users)
          .set({ walletBalance: balAfter, updatedAt: new Date() })
          .where(eq(users.id, u.id));

        const [wd] = await tx
          .insert(withdrawals)
          .values({
            userId: u.id,
            paymentMethodId: method.id,
            methodName: method.name,
            amount: wdAmount,
            feeAmount,
            netAmount,
            destinationAddress: dest.slice(0, 200),
            status: 'pending',
          })
          .returning();

        await tx.insert(transactions).values({
          userId: u.id,
          type: 'withdraw',
          amount: -wdAmount,
          balanceBefore: balBefore,
          balanceAfter: balAfter,
          referenceType: 'withdrawal',
          referenceId: String(wd.id),
          description: `Withdrawal request via ${method.name} (Net $${netAmount.toFixed(2)})`,
        });

        return wd;
      });

      res.json({ withdrawal: created });
    } catch (error) {
      if (error instanceof Error && error.message === 'INSUFFICIENT_BALANCE') {
        res.status(400).json({ error: 'Insufficient wallet balance for this withdrawal.' });
        return;
      }
      console.error('Withdrawal request error:', error);
      res.status(500).json({ error: 'Failed to submit withdrawal request.' });
    }
  });

  // Referrals
  router.get('/referrals', requireAuth, async (req: AuthRequest, res) => {
    try {
      const settings = await getPlatformSettings();
      const rows = await db
        .select({
          referral: referrals,
          referredName: users.displayName,
          referredAvatar: users.avatarUrl,
          referredHonorScore: users.honorScore,
        })
        .from(referrals)
        .innerJoin(users, eq(referrals.referredUserId, users.id))
        .where(eq(referrals.referrerUserId, req.dbUser!.id))
        .orderBy(desc(referrals.createdAt))
        .limit(100);

      res.json({
        referralCode: req.dbUser!.referralCode,
        telegramBotUsername: botUsername(),
        referralLink: `https://t.me/${botUsername()}?start=${encodeURIComponent(req.dbUser!.referralCode)}`,
        referralRewardAmount: settings.referralRewardAmount,
        requireOfficialChannelForReferral: settings.requireOfficialChannelForReferral,
        referrals: rows,
        referralCount: rows.length,
      });
    } catch (error) {
      console.error('Referrals fetch error:', error);
      res.status(500).json({ error: 'Failed to load referrals.' });
    }
  });

  // Claim a pending referral code after login (retry path if the code
  // arrived after the auth call, e.g. pasted link opened in browser).
  router.post('/referrals/claim', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { referralCode } = req.body as { referralCode?: string };
      const result = await applyReferralIfEligible(req.dbUser!.id, referralCode);
      res.json({ ok: result.applied, ...result });
    } catch (error) {
      console.error('Referral claim error:', error);
      res.status(500).json({ error: 'Failed to apply referral.' });
    }
  });

  router.post('/referrals/verify-channel', requireAuth, async (req: AuthRequest, res) => {
    try {
      const [ref] = await db
        .select()
        .from(referrals)
        .where(eq(referrals.referredUserId, req.dbUser!.id))
        .limit(1);
      if (!ref) {
        res.json({ ok: true, message: 'No pending referral link attached.' });
        return;
      }
      await db
        .update(referrals)
        .set({ channelJoined: true })
        .where(eq(referrals.id, ref.id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Verify channel error:', error);
      res.status(500).json({ error: 'Failed to confirm channel membership.' });
    }
  });

  // Support System
  router.get('/support/tickets', requireAuth, async (req: AuthRequest, res) => {
    try {
      const rows = await db
        .select()
        .from(supportTickets)
        .where(eq(supportTickets.userId, req.dbUser!.id))
        .orderBy(desc(supportTickets.updatedAt))
        .limit(50);
      res.json({ tickets: rows });
    } catch (error) {
      console.error('Load support tickets error:', error);
      res.status(500).json({ error: 'Failed to load support tickets.' });
    }
  });

  router.post('/support/tickets', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { subject, category, priority, message, attachmentUrl, attachmentMime } =
        req.body as {
          subject?: string;
          category?: string;
          priority?: string;
          message?: string;
          attachmentUrl?: string;
          attachmentMime?: string;
        };
      const cleanSubject = (subject || '').trim();
      const cleanMsg = (message || '').trim();
      if (cleanSubject.length < 3 || cleanMsg.length < 5) {
        res.status(400).json({ error: 'Subject and detailed message are required.' });
        return;
      }

      const created = await db.transaction(async (tx) => {
        const [ticket] = await tx
          .insert(supportTickets)
          .values({
            userId: req.dbUser!.id,
            subject: cleanSubject.slice(0, 160),
            category: category || 'General',
            priority: priority || 'normal',
            status: 'open',
          })
          .returning();

        await tx.insert(ticketMessages).values({
          ticketId: ticket.id,
          senderUserId: req.dbUser!.id,
          senderRole: req.dbUser!.role,
          message: cleanMsg.slice(0, 4000),
          attachmentUrl: attachmentUrl || '',
          attachmentMime: attachmentMime || '',
        });

        return ticket;
      });

      res.json({ ticket: created });
    } catch (error) {
      console.error('Create ticket error:', error);
      res.status(500).json({ error: 'Failed to create support ticket.' });
    }
  });

  router.get('/support/tickets/:id/messages', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ticketId = Number(req.params['id']);
      const [ticket] = await db
        .select()
        .from(supportTickets)
        .where(eq(supportTickets.id, ticketId))
        .limit(1);
      if (!ticket) {
        res.status(404).json({ error: 'Ticket not found.' });
        return;
      }
      if (ticket.userId !== req.dbUser!.id && req.dbUser!.role === 'User') {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }
      const messages = await db
        .select()
        .from(ticketMessages)
        .where(eq(ticketMessages.ticketId, ticketId))
        .orderBy(ticketMessages.createdAt);
      res.json({ ticket, messages });
    } catch (error) {
      console.error('Load ticket messages error:', error);
      res.status(500).json({ error: 'Failed to load messages.' });
    }
  });

  router.post('/support/tickets/:id/messages', requireAuth, async (req: AuthRequest, res) => {
    try {
      const ticketId = Number(req.params['id']);
      const { message, attachmentUrl, attachmentMime } = req.body as {
        message?: string;
        attachmentUrl?: string;
        attachmentMime?: string;
      };
      const cleanMsg = (message || '').trim();
      if (!cleanMsg && !attachmentUrl) {
        res.status(400).json({ error: 'Message or attachment is required.' });
        return;
      }
      const [ticket] = await db
        .select()
        .from(supportTickets)
        .where(eq(supportTickets.id, ticketId))
        .limit(1);
      if (!ticket || ticket.userId !== req.dbUser!.id) {
        res.status(404).json({ error: 'Ticket not found.' });
        return;
      }
      const [msg] = await db
        .insert(ticketMessages)
        .values({
          ticketId,
          senderUserId: req.dbUser!.id,
          senderRole: req.dbUser!.role,
          message: cleanMsg.slice(0, 4000),
          attachmentUrl: attachmentUrl || '',
          attachmentMime: attachmentMime || '',
        })
        .returning();
      await db
        .update(supportTickets)
        .set({ status: 'open', updatedAt: new Date() })
        .where(eq(supportTickets.id, ticketId));
      res.json({ message: msg });
    } catch (error) {
      console.error('Reply ticket error:', error);
      res.status(500).json({ error: 'Failed to send reply.' });
    }
  });

  // AI Grounding & High Thinking Endpoints (Server-Side @google/genai)
  router.post('/ai/search-assist', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { query: queryText } = req.body as { query?: string };
      if (!queryText || queryText.trim().length < 3) {
        res.status(400).json({ error: 'Please enter a valid verification or research question.' });
        return;
      }
      const result = await runSearchGroundedVerification(queryText.trim());
      res.json(result);
    } catch (error) {
      console.error('Search assist error:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Search grounding request failed.',
      });
    }
  });

  router.post('/ai/maps-discovery', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { query: queryText, latitude, longitude } = req.body as {
        query?: string;
        latitude?: number;
        longitude?: number;
      };
      if (!queryText || queryText.trim().length < 3) {
        res.status(400).json({ error: 'Please enter a location or business discovery query.' });
        return;
      }
      const coords =
        typeof latitude === 'number' && typeof longitude === 'number'
          ? { latitude, longitude }
          : undefined;
      const result = await runMapsGroundedDiscovery(queryText.trim(), coords);
      res.json(result);
    } catch (error) {
      console.error('Maps discovery error:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Maps grounding request failed.',
      });
    }
  });

  router.post('/ai/thinking-analyze', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { prompt } = req.body as { prompt?: string };
      if (!prompt || prompt.trim().length < 5) {
        res.status(400).json({ error: 'Please provide a complex scenario or question to analyze.' });
        return;
      }
      const result = await runHighThinkingAnalysis(prompt.trim());
      res.json(result);
    } catch (error) {
      console.error('High thinking analysis error:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Deep thinking analysis failed.',
      });
    }
  });

  return router;
}
