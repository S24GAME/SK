import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { hasPermission, isAdminRole, type AdminPermission } from '../lib/rbac.ts';

const TELEGRAM_SESSION_SECRET =
  process.env['TELEGRAM_SESSION_SECRET'] || crypto.randomBytes(32).toString('hex');

const BOOTSTRAP_SUPER_ADMINS = new Set(
  [
    'siyamchowdhory326@gmail.com',
    (process.env['SUPER_ADMIN_EMAIL'] || '').trim().toLowerCase(),
  ].filter(Boolean),
);

export interface AuthUserRecord {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  avatarUrl: string;
  telegramId: string | null;
  telegramUsername: string;
  role: string;
  isPremium: boolean;
  isSuspended: boolean;
  suspendReason: string;
  walletBalance: number;
  reservedBalance: number;
  todayEarnings: number;
  totalEarnings: number;
  honorScore: number;
  trustScore: number;
  referralCode: string;
  referredByUserId: number | null;
  dailyBonusLastClaimedAt: Date | null;
  dailyStreak: number;
}

export interface AuthRequest extends Request {
  dbUser?: AuthUserRecord;
  authUid?: string;
  authEmail?: string;
}

export function generateReferralCode(seed: string): string {
  const hash = crypto.createHash('sha256').update(seed + Date.now()).digest('hex');
  return 'SL' + hash.slice(0, 7).toUpperCase();
}

export function signTelegramSessionToken(uid: string, telegramId: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      uid,
      telegramId,
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
    }),
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', TELEGRAM_SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyTelegramSessionToken(
  token: string,
): { uid: string; telegramId: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;
  const expected = crypto
    .createHmac('sha256', TELEGRAM_SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid: string;
      telegramId: string;
      exp: number;
    };
    if (!parsed.uid || !parsed.exp || parsed.exp < Date.now()) return null;
    return { uid: parsed.uid, telegramId: parsed.telegramId };
  } catch {
    return null;
  }
}

export function verifyTelegramWebAppInitData(initData: string): {
  valid: boolean;
  user?: {
    id: number;
    first_name?: string;
    last_name?: string;
    username?: string;
    photo_url?: string;
    is_premium?: boolean;
  };
  startParam?: string;
  reason?: string;
} {
  const botToken = process.env['TELEGRAM_BOT_TOKEN'];
  if (!botToken) {
    return { valid: false, reason: 'TELEGRAM_BOT_TOKEN is not configured on the server.' };
  }
  try {
    const params = new URLSearchParams(initData);
    const hash = params.get('hash');
    if (!hash) {
      return { valid: false, reason: 'Missing hash in Telegram initData.' };
    }
    params.delete('hash');
    const authDate = Number(params.get('auth_date') || '0');
    if (!authDate || Math.abs(Math.floor(Date.now() / 1000) - authDate) > 86400) {
      return { valid: false, reason: 'Telegram auth_date expired or invalid.' };
    }
    const dataCheckString = Array.from(params.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join('\n');

    const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
    const computedHash = crypto
      .createHmac('sha256', secretKey)
      .update(dataCheckString)
      .digest('hex');

    if (
      computedHash.length !== hash.length ||
      !crypto.timingSafeEqual(Buffer.from(computedHash, 'hex'), Buffer.from(hash, 'hex'))
    ) {
      return { valid: false, reason: 'Invalid Telegram initData signature.' };
    }

    const userRaw = params.get('user');
    if (!userRaw) {
      return { valid: false, reason: 'Missing user payload in Telegram initData.' };
    }
    const tgUser = JSON.parse(userRaw) as {
      id: number;
      first_name?: string;
      last_name?: string;
      username?: string;
      photo_url?: string;
      is_premium?: boolean;
    };
    return {
      valid: true,
      user: tgUser,
      startParam: params.get('start_param') || undefined,
    };
  } catch {
    return { valid: false, reason: 'Malformed Telegram initData.' };
  }
}

export async function upsertFirebaseUser(params: {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName?: string;
  avatarUrl?: string;
}): Promise<AuthUserRecord> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const isBootstrapSuperAdmin = Boolean(
    params.emailVerified && normalizedEmail && BOOTSTRAP_SUPER_ADMINS.has(normalizedEmail),
  );

  const existingRows = await db.select().from(users).where(eq(users.uid, params.uid)).limit(1);
  if (existingRows.length > 0) {
    const existing = existingRows[0];
    const updates: Partial<typeof users.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (normalizedEmail && existing.email !== normalizedEmail) {
      updates.email = normalizedEmail;
    }
    if (params.displayName && existing.displayName === 'Global Earner') {
      updates.displayName = params.displayName;
    }
    if (params.avatarUrl && !existing.avatarUrl) {
      updates.avatarUrl = params.avatarUrl;
    }
    if (isBootstrapSuperAdmin && existing.role !== 'Super Admin') {
      updates.role = 'Super Admin';
      updates.isPremium = true;
    }
    const updated = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, existing.id))
      .returning();
    return updated[0] as AuthUserRecord;
  }

  const inserted = await db
    .insert(users)
    .values({
      uid: params.uid,
      email: normalizedEmail,
      displayName: params.displayName || normalizedEmail.split('@')[0] || 'Global Earner',
      avatarUrl: params.avatarUrl || '',
      role: isBootstrapSuperAdmin ? 'Super Admin' : 'User',
      isPremium: isBootstrapSuperAdmin,
      referralCode: generateReferralCode(params.uid),
      honorScore: 100,
      trustScore: 50,
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email: normalizedEmail,
        updatedAt: new Date(),
      },
    })
    .returning();

  return inserted[0] as AuthUserRecord;
}

export async function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing authentication token' });
    return;
  }
  const rawToken = authHeader.slice('Bearer '.length).trim();
  if (!rawToken) {
    res.status(401).json({ error: 'Unauthorized: Empty token' });
    return;
  }

  try {
    if (rawToken.startsWith('tg:')) {
      const tgVerified = verifyTelegramSessionToken(rawToken.slice(3));
      if (!tgVerified) {
        res.status(401).json({ error: 'Unauthorized: Invalid or expired Telegram session' });
        return;
      }
      const rows = await db
        .select()
        .from(users)
        .where(eq(users.uid, tgVerified.uid))
        .limit(1);
      if (rows.length === 0) {
        res.status(401).json({ error: 'Unauthorized: Account not found' });
        return;
      }
      req.dbUser = rows[0] as AuthUserRecord;
      req.authUid = rows[0].uid;
      req.authEmail = rows[0].email;
      next();
      return;
    }

    const decoded = await adminAuth.verifyIdToken(rawToken);
    req.authUid = decoded.uid;
    req.authEmail = decoded.email || '';
    const dbUser = await upsertFirebaseUser({
      uid: decoded.uid,
      email: decoded.email || '',
      emailVerified: Boolean(decoded.email_verified),
      displayName: typeof decoded.name === 'string' ? decoded.name : undefined,
      avatarUrl: typeof decoded.picture === 'string' ? decoded.picture : undefined,
    });
    req.dbUser = dbUser;
    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(401).json({ error: 'Unauthorized: Token verification failed' });
  }
}

export async function optionalAuth(
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next();
    return;
  }
  const rawToken = authHeader.slice('Bearer '.length).trim();
  if (!rawToken) {
    next();
    return;
  }
  try {
    if (rawToken.startsWith('tg:')) {
      const tgVerified = verifyTelegramSessionToken(rawToken.slice(3));
      if (tgVerified) {
        const rows = await db
          .select()
          .from(users)
          .where(eq(users.uid, tgVerified.uid))
          .limit(1);
        if (rows[0]) req.dbUser = rows[0] as AuthUserRecord;
      }
    } else {
      const decoded = await adminAuth.verifyIdToken(rawToken);
      req.dbUser = await upsertFirebaseUser({
        uid: decoded.uid,
        email: decoded.email || '',
        emailVerified: Boolean(decoded.email_verified),
        displayName: typeof decoded.name === 'string' ? decoded.name : undefined,
        avatarUrl: typeof decoded.picture === 'string' ? decoded.picture : undefined,
      });
    }
  } catch {
    // Ignore optional auth failures
  }
  next();
}

export function requireActiveUser(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!req.dbUser) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  if (req.dbUser.isSuspended) {
    res.status(403).json({
      error: `Account suspended${req.dbUser.suspendReason ? `: ${req.dbUser.suspendReason}` : ''}`,
    });
    return;
  }
  next();
}

export function requireAdminPanel(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!req.dbUser || !isAdminRole(req.dbUser.role)) {
    res.status(403).json({ error: 'Forbidden: Admin access required' });
    return;
  }
  next();
}

export function requirePermission(permission: AdminPermission) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.dbUser || !hasPermission(req.dbUser.role, permission)) {
      res.status(403).json({ error: `Forbidden: Missing permission (${permission})` });
      return;
    }
    next();
  };
}
