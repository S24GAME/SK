import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().default(''),
  displayName: text('display_name').notNull().default('Global Earner'),
  avatarUrl: text('avatar_url').notNull().default(''),
  telegramId: text('telegram_id').unique(),
  telegramUsername: text('telegram_username').notNull().default(''),
  role: text('role').notNull().default('User'),
  isPremium: boolean('is_premium').notNull().default(false),
  isSuspended: boolean('is_suspended').notNull().default(false),
  suspendReason: text('suspend_reason').notNull().default(''),
  walletBalance: doublePrecision('wallet_balance').notNull().default(0),
  reservedBalance: doublePrecision('reserved_balance').notNull().default(0),
  todayEarnings: doublePrecision('today_earnings').notNull().default(0),
  totalEarnings: doublePrecision('total_earnings').notNull().default(0),
  honorScore: integer('honor_score').notNull().default(100),
  trustScore: integer('trust_score').notNull().default(50),
  referralCode: text('referral_code').notNull().unique(),
  referredByUserId: integer('referred_by_user_id'),
  dailyBonusLastClaimedAt: timestamp('daily_bonus_last_claimed_at'),
  dailyStreak: integer('daily_streak').notNull().default(0),
  lastActiveDate: text('last_active_date').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const officialLinks = pgTable('official_links', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  label: text('label').notNull(),
  url: text('url').notNull(),
  category: text('category').notNull().default('official'), // 'official' | 'social'
  icon: text('icon').notNull().default('globe'),
  isEnabled: boolean('is_enabled').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const tasks = pgTable('tasks', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  instructions: text('instructions').notNull().default(''),
  platform: text('platform').notNull(),
  taskType: text('task_type').notNull().default('Follow'),
  targetHandle: text('target_handle').notNull().default(''),
  category: text('category').notNull().default('Social Growth'),
  reward: doublePrecision('reward').notNull(),
  estimatedTime: text('estimated_time').notNull().default('2 min'),
  difficulty: text('difficulty').notNull().default('Easy'),
  targetUrl: text('target_url').notNull(),
  proofType: text('proof_type').notNull().default('screenshot'),
  isAiVerified: boolean('is_ai_verified').notNull().default(true),
  isFeatured: boolean('is_featured').notNull().default(false),
  totalSlots: integer('total_slots').notNull().default(100),
  remainingSlots: integer('remaining_slots').notNull().default(100),
  participantCount: integer('participant_count').notNull().default(0),
  status: text('status').notNull().default('active'), // active | paused | completed | draft | cancelled
  country: text('country').notNull().default('Global'),
  language: text('language').notNull().default('English'),
  deadline: text('deadline').notNull().default(''),
  creatorUserId: integer('creator_user_id').references(() => users.id),
  isUserJob: boolean('is_user_job').notNull().default(false),
  budgetTotal: doublePrecision('budget_total').notNull().default(0),
  budgetRemaining: doublePrecision('budget_remaining').notNull().default(0),
  mediaImageUrl: text('media_image_url').notNull().default(''),
  mediaVideoUrl: text('media_video_url').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const taskSessions = pgTable('task_sessions', {
  id: serial('id').primaryKey(),
  taskId: integer('task_id')
    .references(() => tasks.id)
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  openedAt: timestamp('opened_at').defaultNow().notNull(),
  continueUnlockedAt: timestamp('continue_unlocked_at'),
  status: text('status').notNull().default('opened'), // opened | continued | submitted | expired
});

export const submissions = pgTable('submissions', {
  id: serial('id').primaryKey(),
  taskId: integer('task_id')
    .references(() => tasks.id)
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  sessionId: integer('session_id').references(() => taskSessions.id),
  proofType: text('proof_type').notNull(),
  proofText: text('proof_text').notNull().default(''),
  proofUrl: text('proof_url').notNull().default(''),
  proofMediaUrl: text('proof_media_url').notNull().default(''),
  proofMediaMime: text('proof_media_mime').notNull().default(''),
  proofHash: text('proof_hash').notNull().default(''),
  status: text('status').notNull().default('pending'), // pending | ai_checking | approved | needs_review | rejected
  aiVerdict: text('ai_verdict').notNull().default('pending'),
  aiConfidence: integer('ai_confidence').notNull().default(0),
  aiReason: text('ai_reason').notNull().default(''),
  aiChecksJson: jsonb('ai_checks_json').$type<Record<string, unknown>>().default({}),
  reviewedByUserId: integer('reviewed_by_user_id'),
  reviewNote: text('review_note').notNull().default(''),
  rewardCredited: boolean('reward_credited').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  reviewedAt: timestamp('reviewed_at'),
});

export const referrals = pgTable('referrals', {
  id: serial('id').primaryKey(),
  referrerUserId: integer('referrer_user_id')
    .references(() => users.id)
    .notNull(),
  referredUserId: integer('referred_user_id')
    .references(() => users.id)
    .notNull()
    .unique(),
  referralCode: text('referral_code').notNull(),
  status: text('status').notNull().default('Registered'),
  channelJoined: boolean('channel_joined').notNull().default(false),
  firstTaskApproved: boolean('first_task_approved').notNull().default(false),
  rewardAmount: doublePrecision('reward_amount').notNull().default(0),
  fraudReason: text('fraud_reason').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  qualifiedAt: timestamp('qualified_at'),
  paidAt: timestamp('paid_at'),
});

export const paymentMethods = pgTable('payment_methods', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  type: text('type').notNull(), // mobile_banking | crypto | bank
  accountAddress: text('account_address').notNull(),
  accountName: text('account_name').notNull().default('SL Global Treasury'),
  qrCodeUrl: text('qr_code_url').notNull().default(''),
  instructions: text('instructions').notNull().default(''),
  minDeposit: doublePrecision('min_deposit').notNull().default(5),
  minWithdraw: doublePrecision('min_withdraw').notNull().default(10),
  feePercent: doublePrecision('fee_percent').notNull().default(2),
  isEnabled: boolean('is_enabled').notNull().default(true),
  supportsDeposit: boolean('supports_deposit').notNull().default(true),
  supportsWithdraw: boolean('supports_withdraw').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const deposits = pgTable('deposits', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  paymentMethodId: integer('payment_method_id')
    .references(() => paymentMethods.id)
    .notNull(),
  methodName: text('method_name').notNull(),
  amount: doublePrecision('amount').notNull(),
  transactionId: text('transaction_id').notNull(),
  proofUrl: text('proof_url').notNull().default(''),
  status: text('status').notNull().default('pending'), // pending | approved | rejected
  adminNote: text('admin_note').notNull().default(''),
  reviewedByUserId: integer('reviewed_by_user_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  reviewedAt: timestamp('reviewed_at'),
});

export const withdrawals = pgTable('withdrawals', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  paymentMethodId: integer('payment_method_id')
    .references(() => paymentMethods.id)
    .notNull(),
  methodName: text('method_name').notNull(),
  amount: doublePrecision('amount').notNull(),
  feeAmount: doublePrecision('fee_amount').notNull().default(0),
  netAmount: doublePrecision('net_amount').notNull(),
  destinationAddress: text('destination_address').notNull(),
  status: text('status').notNull().default('pending'), // pending | approved | rejected
  adminNote: text('admin_note').notNull().default(''),
  reviewedByUserId: integer('reviewed_by_user_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  reviewedAt: timestamp('reviewed_at'),
});

export const transactions = pgTable('transactions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  type: text('type').notNull(),
  amount: doublePrecision('amount').notNull(),
  balanceBefore: doublePrecision('balance_before').notNull(),
  balanceAfter: doublePrecision('balance_after').notNull(),
  referenceType: text('reference_type').notNull().default('system'),
  referenceId: text('reference_id').notNull().default(''),
  description: text('description').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const supportTickets = pgTable('support_tickets', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  subject: text('subject').notNull(),
  category: text('category').notNull().default('General'),
  priority: text('priority').notNull().default('normal'),
  status: text('status').notNull().default('open'), // open | in_progress | resolved | closed
  assignedAdminId: integer('assigned_admin_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const ticketMessages = pgTable('ticket_messages', {
  id: serial('id').primaryKey(),
  ticketId: integer('ticket_id')
    .references(() => supportTickets.id)
    .notNull(),
  senderUserId: integer('sender_user_id')
    .references(() => users.id)
    .notNull(),
  senderRole: text('sender_role').notNull().default('User'),
  message: text('message').notNull(),
  attachmentUrl: text('attachment_url').notNull().default(''),
  attachmentMime: text('attachment_mime').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const scoreHistory = pgTable('score_history', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  scoreType: text('score_type').notNull(), // honor | trust
  delta: integer('delta').notNull(),
  scoreBefore: integer('score_before').notNull(),
  scoreAfter: integer('score_after').notNull(),
  reason: text('reason').notNull(),
  actorUserId: integer('actor_user_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id'),
  title: text('title').notNull(),
  body: text('body').notNull(),
  type: text('type').notNull().default('info'),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const banners = pgTable('banners', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  subtitle: text('subtitle').notNull().default(''),
  imageUrl: text('image_url').notNull().default(''),
  ctaLabel: text('cta_label').notNull().default('Explore'),
  ctaUrl: text('cta_url').notNull().default('#tasks'),
  isEnabled: boolean('is_enabled').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorUserId: integer('actor_user_id'),
  actorEmail: text('actor_email').notNull().default(''),
  actorRole: text('actor_role').notNull().default('System'),
  action: text('action').notNull(),
  targetType: text('target_type').notNull(),
  targetId: text('target_id').notNull().default(''),
  detailsJson: jsonb('details_json').$type<Record<string, unknown>>().default({}),
  ipAddress: text('ip_address').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  valueJson: jsonb('value_json').$type<Record<string, unknown>>().notNull(),
  updatedByUserId: integer('updated_by_user_id'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  submissions: many(submissions),
  deposits: many(deposits),
  withdrawals: many(withdrawals),
  transactions: many(transactions),
  supportTickets: many(supportTickets),
  scoreHistory: many(scoreHistory),
}));
