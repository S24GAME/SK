export interface UserProfile {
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
  pendingEarnings?: number;
  todayEarnings: number;
  totalEarnings: number;
  honorScore: number;
  trustScore: number;
  referralCode: string;
  referredByUserId: number | null;
  dailyBonusLastClaimedAt: string | null;
  dailyStreak: number;
  createdAt: string;
  referralCount?: number;
  withdrawalHistory?: Array<{id:number;amount:number;status:string;methodName?:string;createdAt:string}>;
}

export interface OfficialLink {
  id: number;
  key: string;
  label: string;
  url: string;
  category: string;
  icon: string;
  isEnabled: boolean;
  sortOrder: number;
}

export interface TaskItem {
  id: number;
  title: string;
  description: string;
  instructions: string;
  platform: string;
  taskType: string;
  targetHandle: string;
  category: string;
  reward: number;
  estimatedTime: string;
  difficulty: string;
  targetUrl: string;
  proofType: string;
  isAiVerified: boolean;
  isFeatured: boolean;
  totalSlots: number;
  remainingSlots: number;
  participantCount: number;
  status: string;
  country: string;
  language: string;
  deadline: string;
  creatorUserId: number | null;
  isUserJob: boolean;
  budgetTotal: number;
  budgetRemaining: number;
  mediaImageUrl: string;
  mediaVideoUrl: string;
  createdAt: string;
}

export interface SubmissionItem {
  id: number;
  taskId: number;
  userId: number;
  proofType: string;
  proofText: string;
  proofUrl: string;
  proofMediaUrl: string;
  proofMediaMime: string;
  status: string;
  aiVerdict: string;
  aiConfidence: number;
  aiReason: string;
  aiChecksJson?: {
    ocrSummary?: string;
    mediaIntegrity?: string;
    urlValidation?: string;
    duplicateRisk?: string;
    manipulationDetected?: boolean;
    spamDetected?: boolean;
    fraudRiskLevel?: string;
  };
  reviewNote: string;
  rewardCredited: boolean;
  createdAt: string;
}

export interface PaymentMethod {
  id: number;
  name: string;
  type: string;
  accountAddress: string;
  accountName: string;
  qrCodeUrl: string;
  instructions: string;
  minDeposit: number;
  minWithdraw: number;
  feePercent: number;
  isEnabled: boolean;
  supportsDeposit: boolean;
  supportsWithdraw: boolean;
}

export interface TransactionItem {
  id: number;
  type: string;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  referenceType: string;
  referenceId: string;
  description: string;
  createdAt: string;
}

export interface DepositItem {
  id: number;
  paymentMethodId: number;
  methodName: string;
  amount: number;
  transactionId: string;
  proofUrl: string;
  status: string;
  adminNote: string;
  createdAt: string;
}

export interface WithdrawalItem {
  id: number;
  paymentMethodId: number;
  methodName: string;
  amount: number;
  feeAmount: number;
  netAmount: number;
  destinationAddress: string;
  status: string;
  adminNote: string;
  createdAt: string;
}

export interface NotificationItem {
  id: number;
  title: string;
  body: string;
  type: string;
  isRead: boolean;
  createdAt: string;
}

export interface BannerItem {
  id: number;
  title: string;
  subtitle: string;
  imageUrl: string;
  ctaLabel: string;
  ctaUrl: string;
  isEnabled: boolean;
}

export interface LeaderboardEntry {
  id: number;
  displayName: string;
  avatarUrl: string;
  totalEarnings: number;
  honorScore: number;
  isPremium: boolean;
}

export interface SupportTicket {
  id: number;
  userId: number;
  subject: string;
  category: string;
  priority: string;
  status: string;
  assignedAdminId: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface TicketMessage {
  id: number;
  ticketId: number;
  senderUserId: number;
  senderRole: string;
  message: string;
  attachmentUrl: string;
  attachmentMime: string;
  createdAt: string;
}

export interface BootstrapPayload {
  officialLinks: OfficialLink[];
  banners: BannerItem[];
  tasks: TaskItem[];
  leaderboard: LeaderboardEntry[];
  recentWithdrawals?: Array<{
    name: string;
    amount: number;
    methodName: string;
    at: string | null;
  }>;
  settings: {
    minHonorScoreForWithdraw: number;
    referralRewardAmount: number;
    dailyBonusAmount: number;
    leaderboardPrizeFirst?: number;
    leaderboardPrizeSecond?: number;
    leaderboardPrizeThird?: number;
    minWithdrawAmount?: number;
    minDepositAmount?: number;
    useGlobalWithdrawFee?: boolean;
    withdrawFeePercent?: number;
    jobFeePercent?: number;
    minTaskReward?: number;
    defaultTaskReward?: number;
    maxTaskSlots?: number;
    signupBonusAmount?: number;
    requireOfficialChannelForReferral: boolean;
    continueDelaySeconds: number;
    platformName: string;
  };
  stats: {
    totalUsers: number;
    activeTasksCount: number;
    approvedSubmissions: number;
    totalPaidOut: number;
    myTotalPaidOut?: number;
    myTotalReferrals?: number;
  };
  user: UserProfile | null;
  socialCategories?: SocialCategoryItem[];
  authConfig?: {
    supabaseUrl: string;
    supabaseAnonKey: string;
    configured: boolean;
  };
}

export interface SocialCategoryItem {
  id: string;
  name: string;
  description: string;
  isEnabled: boolean;
}

export const USD_REWARD_PRESETS = [0.05, 0.1, 0.25, 0.5, 1.0, 2.0] as const;

export const SUPPORTED_PLATFORMS = [
  'TikTok',
  'YouTube',
  'Facebook',
  'Instagram',
  'X',
  'Telegram',
  'WhatsApp',
  'Discord',
  'Reddit',
  'LinkedIn',
  'Snapchat',
  'Website',
  'Survey',
  'Review',
  'App Install',
  'Micro Tasks',
] as const;

export const SOCIAL_TASK_TYPES_BY_PLATFORM: Record<string, string[]> = {
  TikTok: ['Follow', 'Like', 'Comment', 'Share', 'Favorite', 'Watch Video'],
  YouTube: ['Subscribe', 'Like', 'Comment', 'Watch Video', 'Share'],
  Facebook: ['Like Page', 'Follow Page', 'Like Post', 'Comment', 'Share'],
  Instagram: ['Follow', 'Like', 'Comment', 'Reel Like', 'Story View'],
  Telegram: ['Join Channel', 'Join Group', 'Start Bot', 'View Post'],
  X: ['Follow', 'Like', 'Repost', 'Comment', 'Bookmark'],
  WhatsApp: ['Join Channel', 'Join Group', 'Follow Updates', 'Share'],
  Discord: ['Join Server', 'Verify Role', 'React', 'Comment'],
  Reddit: ['Upvote', 'Comment', 'Join Subreddit', 'Share'],
  LinkedIn: ['Follow', 'Connect', 'Like Post', 'Comment', 'Share'],
  Snapchat: ['Subscribe', 'Follow', 'View Story', 'Share'],
  Website: ['Visit Page', 'Sign Up', 'UX Audit', 'Comment'],
  Survey: ['Complete Survey', 'Feedback Form', 'Poll'],
  Review: ['Write Review', 'Rate App', 'Product Feedback'],
  'App Install': ['Install & Open', 'Install & Register', 'Rate App'],
  'Micro Tasks': ['Data Tagging', 'Content Check', 'Verification', 'Custom Task'],
};

export function extractTargetHandle(targetHandle: string | undefined, targetUrl: string | undefined): string {
  const cleanHandle = (targetHandle || '').trim();
  if (cleanHandle) return cleanHandle;
  if (!targetUrl) return '@official';
  try {
    const parsed = new URL(targetUrl);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const last = segments[segments.length - 1] || parsed.hostname.replace(/^www\./, '');
    if (last.startsWith('@')) return last;
    if (/^(t\.me|telegram\.me)$/i.test(parsed.hostname) && segments[0]) {
      return `@${segments[0].replace(/^@/, '')}`;
    }
    if (segments[0]?.startsWith('@')) return segments[0];
    return `@${last.replace(/^@/, '')}`;
  } catch {
    return '@official';
  }
}

export function safeHref(url: string | undefined | null): string {
  if (!url) return '#';
  const trimmed = url.trim();
  if (trimmed.startsWith('#')) return trimmed;
  // Same-origin uploaded files (job video attachments / proof media)
  if (trimmed.startsWith('/api/uploads/')) return trimmed;
  // Bare domains typed by posters/admins (tiktok.com/@x) still open.
  const candidate = /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$)/i.test(trimmed)
    ? `https://${trimmed}`
    : trimmed;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return '#';
  }
  return '#';
}
