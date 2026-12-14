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
  todayEarnings: number;
  totalEarnings: number;
  honorScore: number;
  trustScore: number;
  referralCode: string;
  referredByUserId: number | null;
  dailyBonusLastClaimedAt: string | null;
  dailyStreak: number;
  createdAt: string;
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
  settings: {
    minHonorScoreForWithdraw: number;
    referralRewardAmount: number;
    dailyBonusAmount: number;
    requireOfficialChannelForReferral: boolean;
    continueDelaySeconds: number;
    platformName: string;
  };
  stats: {
    totalUsers: number;
    activeTasksCount: number;
    approvedSubmissions: number;
    totalPaidOut: number;
  };
  user: UserProfile | null;
}

export const SUPPORTED_PLATFORMS = [
  'Telegram',
  'YouTube',
  'TikTok',
  'Facebook',
  'Instagram',
  'X',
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

export function safeHref(url: string | undefined | null): string {
  if (!url) return '#';
  const trimmed = url.trim();
  if (trimmed.startsWith('#')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return '#';
  }
  return '#';
}
