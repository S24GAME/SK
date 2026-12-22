import { eq, sql } from 'drizzle-orm';
import { botUsername } from '../lib/telegramBot.ts';
import { db } from './index.ts';
import {
  appSettings,
  banners,
  officialLinks,
  paymentMethods,
  tasks,
} from './schema.ts';

let seedPromise: Promise<void> | null = null;

export const DEFAULT_SETTINGS = {
  minHonorScoreForWithdraw: 60,
  minHonorScoreForAutoApprove: 70,
  autoApproveConfidenceThreshold: 80,
  referralRewardAmount: 1.5,
  dailyBonusAmount: 0.35,
  leaderboardPrizeFirst: 5,
  leaderboardPrizeSecond: 3,
  leaderboardPrizeThird: 1,
  minWithdrawAmount: 0,
  minDepositAmount: 0,
  useGlobalWithdrawFee: false,
  withdrawFeePercent: 1.5,
  jobFeePercent: 10,
  minTaskReward: 0.05,
  defaultTaskReward: 0.1,
  maxTaskSlots: 10000,
  signupBonusAmount: 0,
  requireOfficialChannelForReferral: false,
  requireAdminApprovalForJobs: false,
  continueDelaySeconds: 5,
  platformName: 'SL Global Tasks',
  maintenanceMode: false,
};

export interface SocialCategoryConfig {
  id: string;
  name: string;
  description: string;
  isEnabled: boolean;
}

export const DEFAULT_SOCIAL_CATEGORIES: SocialCategoryConfig[] = [
  { id: 'social_growth', name: 'Social Growth', description: 'Follows, Subscriptions & Page Likes', isEnabled: true },
  { id: 'video_engagement', name: 'Video Engagement', description: 'Watch Video, Reel Likes & Story Views', isEnabled: true },
  { id: 'community', name: 'Community', description: 'Telegram Channels, Groups, Bots & Discord', isEnabled: true },
  { id: 'content_virality', name: 'Content & Virality', description: 'Likes, Comments, Shares, Favorites & Reposts', isEnabled: true },
  { id: 'professional', name: 'Professional', description: 'LinkedIn Connects, Follows & Endorsements', isEnabled: true },
  { id: 'qa_research', name: 'QA, Surveys & Apps', description: 'Website Audits, Surveys, Reviews & App Installs', isEnabled: true },
];

export async function getPlatformSettings(): Promise<typeof DEFAULT_SETTINGS> {
  const rows = await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.key, 'platform_config'))
    .limit(1);
  if (rows.length === 0) return DEFAULT_SETTINGS;
  return {
    ...DEFAULT_SETTINGS,
    ...(rows[0].valueJson as Partial<typeof DEFAULT_SETTINGS>),
  };
}

export async function getSocialCategories(): Promise<SocialCategoryConfig[]> {
  const rows = await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.key, 'social_categories'))
    .limit(1);
  if (rows.length === 0) return DEFAULT_SOCIAL_CATEGORIES;
  const raw = rows[0].valueJson as { categories?: SocialCategoryConfig[] };
  return Array.isArray(raw?.categories) && raw.categories.length > 0
    ? raw.categories
    : DEFAULT_SOCIAL_CATEGORIES;
}

export async function ensureSeedData(): Promise<void> {
  if (seedPromise) return seedPromise;
  seedPromise = (async () => {
    try {
      await db
        .insert(appSettings)
        .values({
          key: 'social_categories',
          valueJson: { categories: DEFAULT_SOCIAL_CATEGORIES },
        })
        .onConflictDoNothing();

      // Keep the Official Bot link pointing at the real bot username
      // (learned from getMe) even on already-seeded databases.
      await db
        .update(officialLinks)
        .set({ url: `https://t.me/${botUsername()}` })
        .where(eq(officialLinks.key, 'official_bot'));

      const existingSentinel = await db
        .select()
        .from(appSettings)
        .where(eq(appSettings.key, 'seeded_v1'))
        .limit(1);

      if (existingSentinel.length > 0) return;

      // 1. Platform Settings
      await db
        .insert(appSettings)
        .values([
          {
            key: 'platform_config',
            valueJson: DEFAULT_SETTINGS,
          },
          {
            key: 'seeded_v1',
            valueJson: { seededAt: new Date().toISOString() },
          },
        ])
        .onConflictDoNothing();

      // 2. Official Links & Social Links
      await db
        .insert(officialLinks)
        .values([
          {
            key: 'official_channel',
            label: 'Official Channel',
            url: 'https://t.me/SLGlobalTasksChannel',
            category: 'official',
            icon: 'megaphone',
            isEnabled: true,
            sortOrder: 1,
          },
          {
            key: 'official_group',
            label: 'Official Group',
            url: 'https://t.me/SLGlobalTasksGroup',
            category: 'official',
            icon: 'users',
            isEnabled: true,
            sortOrder: 2,
          },
          {
            key: 'official_bot',
            label: 'Official Bot',
            url: `https://t.me/${botUsername()}`,
            category: 'official',
            icon: 'bot',
            isEnabled: true,
            sortOrder: 3,
          },
          {
            key: 'official_support',
            label: 'Official Support',
            url: 'https://t.me/SLGlobalSupport',
            category: 'official',
            icon: 'headphones',
            isEnabled: true,
            sortOrder: 4,
          },
          {
            key: 'official_website',
            label: 'Official Website',
            url: 'https://slglobaltasks.com',
            category: 'official',
            icon: 'globe',
            isEnabled: true,
            sortOrder: 5,
          },
          {
            key: 'social_facebook',
            label: 'Facebook',
            url: 'https://facebook.com/slglobaltasks',
            category: 'social',
            icon: 'facebook',
            isEnabled: true,
            sortOrder: 6,
          },
          {
            key: 'social_youtube',
            label: 'YouTube',
            url: 'https://youtube.com/@slglobaltasks',
            category: 'social',
            icon: 'youtube',
            isEnabled: true,
            sortOrder: 7,
          },
        ])
        .onConflictDoUpdate({
          target: officialLinks.key,
          set: { url: sql`excluded.url`, label: sql`excluded.label` },
        });

      // 3. Payment Methods (all 10 supported methods)
      await db
        .insert(paymentMethods)
        .values([
          {
            name: 'bKash',
            type: 'mobile_banking',
            accountAddress: '01700-000000 (Merchant)',
            accountName: 'SL Global BD Agent',
            instructions: 'Use Send Money or Payment and submit the exact 10-character TXID with screenshot.',
            minDeposit: 2,
            minWithdraw: 5,
            feePercent: 1.5,
            isEnabled: true,
            supportsDeposit: true,
            supportsWithdraw: true,
          },
          {
            name: 'Nagad',
            type: 'mobile_banking',
            accountAddress: '01800-000000 (Personal)',
            accountName: 'SL Global Nagad',
            instructions: 'Send exact amount via Nagad Cash Out/Send Money and upload receipt screenshot.',
            minDeposit: 2,
            minWithdraw: 5,
            feePercent: 1.5,
            isEnabled: true,
            supportsDeposit: true,
            supportsWithdraw: true,
          },
          {
            name: 'Rocket',
            type: 'mobile_banking',
            accountAddress: '01900-000000-7',
            accountName: 'SL Global Rocket',
            instructions: 'Include your user ID in reference when sending via Dutch-Bangla Rocket.',
            minDeposit: 2,
            minWithdraw: 5,
            feePercent: 1.5,
            isEnabled: true,
            supportsDeposit: true,
            supportsWithdraw: true,
          },
          {
            name: 'Binance Pay',
            type: 'crypto',
            accountAddress: 'SLGLOBAL-PAY-884210',
            accountName: 'SL Global Binance Pay',
            instructions: 'Zero network fee via Binance Pay. Enter Order ID as Transaction ID.',
            minDeposit: 5,
            minWithdraw: 5,
            feePercent: 0,
            isEnabled: true,
            supportsDeposit: true,
            supportsWithdraw: true,
          },
          {
            name: 'Binance UID',
            type: 'crypto',
            accountAddress: '519482730',
            accountName: 'SL Global Treasury UID',
            instructions: 'Internal Binance UID transfer (USDT). Instant verification after TXID check.',
            minDeposit: 5,
            minWithdraw: 5,
            feePercent: 0,
            isEnabled: true,
            supportsDeposit: true,
            supportsWithdraw: true,
          },
          {
            name: 'USDT TRC20',
            type: 'crypto',
            accountAddress: 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE',
            accountName: 'TRON TRC20 Vault',
            instructions: 'Send ONLY USDT on TRON (TRC20) network. Paste TX hash after 1 confirmation.',
            minDeposit: 10,
            minWithdraw: 10,
            feePercent: 1,
            isEnabled: true,
            supportsDeposit: true,
            supportsWithdraw: true,
          },
          {
            name: 'USDT BEP20',
            type: 'crypto',
            accountAddress: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
            accountName: 'BNB Smart Chain BEP20',
            instructions: 'Send ONLY USDT on BNB Smart Chain (BEP20). Paste BSCScan TX hash.',
            minDeposit: 5,
            minWithdraw: 5,
            feePercent: 0.5,
            isEnabled: true,
            supportsDeposit: true,
            supportsWithdraw: true,
          },
          {
            name: 'Bitcoin',
            type: 'crypto',
            accountAddress: 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh',
            accountName: 'SL Global BTC Cold Vault',
            instructions: 'Send BTC on Bitcoin mainnet. Credits after 2 network confirmations.',
            minDeposit: 20,
            minWithdraw: 25,
            feePercent: 2,
            isEnabled: true,
            supportsDeposit: true,
            supportsWithdraw: true,
          },
          {
            name: 'Ethereum',
            type: 'crypto',
            accountAddress: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
            accountName: 'SL Global ETH Mainnet',
            instructions: 'Send ETH on Ethereum ERC20 network. Paste Etherscan transaction hash.',
            minDeposit: 15,
            minWithdraw: 20,
            feePercent: 2,
            isEnabled: true,
            supportsDeposit: true,
            supportsWithdraw: true,
          },
          {
            name: 'Bank Transfer',
            type: 'bank',
            accountAddress: 'IBAN: GB29NWBK60161331926819 · SWIFT: NWBKGB2L',
            accountName: 'SL Global Digital Ltd.',
            instructions: 'Wire or local bank transfer. Upload bank receipt PDF/screenshot and reference number.',
            minDeposit: 25,
            minWithdraw: 50,
            feePercent: 2.5,
            isEnabled: true,
            supportsDeposit: true,
            supportsWithdraw: true,
          },
        ])
        .onConflictDoNothing();

      // 4. Banners
      await db
        .insert(banners)
        .values([
          {
            title: 'AI-Verified Micro-Tasks Live',
            subtitle: 'Complete verified social, web, and review missions with instant Gemini proof checks.',
            imageUrl: '/src/assets/images/sl_hero_emerald_gold_1797171256890.jpg',
            ctaLabel: 'Browse Tasks',
            ctaUrl: '#tasks',
            isEnabled: true,
            sortOrder: 1,
          },
          {
            title: 'Launch Your Own Global Campaign',
            subtitle: 'Fund targeted tasks across 16 platforms with real-time escrow budget protection.',
            imageUrl: '/src/assets/images/sl_hero_emerald_gold_1797171256890.jpg',
            ctaLabel: 'Post a Job',
            ctaUrl: '#post-job',
            isEnabled: true,
            sortOrder: 2,
          },
        ])
        .onConflictDoNothing();

      // 5. Seed Featured & Multi-Platform Tasks (covering all 16 platforms)
      const existingTasks = await db.select({ id: tasks.id }).from(tasks).limit(1);
      if (existingTasks.length === 0) {
        await db.insert(tasks).values([
          {
            title: 'Join Official SL Global Announcement Channel',
            description: 'Join our verified Telegram channel and stay active for campaign drops.',
            instructions: '1. Open the Telegram link.\n2. Tap Join Channel.\n3. Take a screenshot showing you joined and your Telegram profile handle.',
            platform: 'Telegram',
            taskType: 'Join Channel',
            targetHandle: '@SLGlobalTasksChannel',
            category: 'Community',
            reward: 0.1,
            estimatedTime: '1 min',
            difficulty: 'Easy',
            targetUrl: 'https://t.me/SLGlobalTasksChannel',
            proofType: 'screenshot',
            isAiVerified: true,
            isFeatured: true,
            totalSlots: 500,
            remainingSlots: 382,
            participantCount: 118,
            status: 'active',
          },
          {
            title: 'Watch & Subscribe to Fintech Spotlight Video',
            description: 'Watch at least 90 seconds of our product walkthrough and subscribe with bell enabled.',
            instructions: 'Open YouTube, watch 90s+, click Subscribe, and upload a screenshot showing the Subscribed button and timestamp.',
            platform: 'YouTube',
            taskType: 'Subscribe',
            targetHandle: '@slglobaltasks',
            category: 'Video Engagement',
            reward: 0.5,
            estimatedTime: '3 min',
            difficulty: 'Easy',
            targetUrl: 'https://youtube.com/@slglobaltasks',
            proofType: 'screenshot',
            isAiVerified: true,
            isFeatured: true,
            totalSlots: 300,
            remainingSlots: 214,
            participantCount: 86,
            status: 'active',
          },
          {
            title: 'Follow TikTok Creator Account',
            description: 'Follow the verified TikTok creator profile and favorite the pinned clip.',
            instructions: 'Submit a clear screenshot showing Following status on @sl_creator_hub.',
            platform: 'TikTok',
            taskType: 'Follow',
            targetHandle: '@sl_creator_hub',
            category: 'Social Growth',
            reward: 0.1,
            estimatedTime: '1 min',
            difficulty: 'Easy',
            targetUrl: 'https://www.tiktok.com/@sl_creator_hub',
            proofType: 'screenshot',
            isAiVerified: true,
            isFeatured: true,
            totalSlots: 400,
            remainingSlots: 312,
            participantCount: 88,
            status: 'active',
          },
          {
            title: 'Repost Launch Thread & Reply on X',
            description: 'Follow the official X account, repost the pinned announcement, and share your post URL.',
            instructions: 'Paste your public X reply/repost URL and upload confirmation screenshot.',
            platform: 'X',
            taskType: 'Repost',
            targetHandle: '@slglobaltasks',
            category: 'Content & Virality',
            reward: 0.25,
            estimatedTime: '2 min',
            difficulty: 'Medium',
            targetUrl: 'https://x.com/slglobaltasks',
            proofType: 'url',
            isAiVerified: true,
            isFeatured: true,
            totalSlots: 250,
            remainingSlots: 190,
            participantCount: 60,
            status: 'active',
          },
          {
            title: 'Instagram Reel Like & Comment Verification',
            description: 'Follow on Instagram, like the latest reel, and leave an authentic 5+ word comment.',
            instructions: 'Upload screenshot showing your visible comment.',
            platform: 'Instagram',
            taskType: 'Reel Like',
            targetHandle: '@slglobal.official',
            category: 'Video Engagement',
            reward: 0.25,
            estimatedTime: '2 min',
            difficulty: 'Easy',
            targetUrl: 'https://instagram.com/slglobal.official',
            proofType: 'image',
            isAiVerified: true,
            isFeatured: false,
            totalSlots: 300,
            remainingSlots: 244,
            participantCount: 56,
            status: 'active',
          },
          {
            title: 'Facebook Page Like & Community Share',
            description: 'Like the official Facebook page and share the pinned milestone update.',
            instructions: 'Upload screenshot of your Like & Share confirmation.',
            platform: 'Facebook',
            taskType: 'Like Page',
            targetHandle: '@slglobaltasks',
            category: 'Social Growth',
            reward: 0.1,
            estimatedTime: '2 min',
            difficulty: 'Easy',
            targetUrl: 'https://facebook.com/slglobaltasks',
            proofType: 'screenshot',
            isAiVerified: true,
            isFeatured: false,
            totalSlots: 350,
            remainingSlots: 295,
            participantCount: 55,
            status: 'active',
          },
          {
            title: 'Join Discord Partner Server & Verify Role',
            description: 'Join the partner Discord server, complete CAPTCHA verification, and introduce yourself.',
            instructions: 'Submit screenshot showing your verified member role in the server.',
            platform: 'Discord',
            category: 'Community',
            reward: 1.1,
            estimatedTime: '4 min',
            difficulty: 'Medium',
            targetUrl: 'https://discord.com',
            proofType: 'screenshot',
            isAiVerified: true,
            isFeatured: true,
            totalSlots: 200,
            remainingSlots: 145,
            participantCount: 55,
            status: 'active',
          },
          {
            title: 'Join WhatsApp Channel Updates Feed',
            description: 'Follow the verified WhatsApp announcements channel and react to the latest update.',
            instructions: 'Upload screenshot showing Following status.',
            platform: 'WhatsApp',
            category: 'Community',
            reward: 0.4,
            estimatedTime: '1 min',
            difficulty: 'Easy',
            targetUrl: 'https://whatsapp.com',
            proofType: 'screenshot',
            isAiVerified: true,
            isFeatured: false,
            totalSlots: 300,
            remainingSlots: 260,
            participantCount: 40,
            status: 'active',
          },
          {
            title: 'Reddit Community Discussion Contribution',
            description: 'Upvote and contribute a thoughtful 2-sentence reply in the partner thread.',
            instructions: 'Paste the direct Reddit comment permalink URL.',
            platform: 'Reddit',
            category: 'Community',
            reward: 0.95,
            estimatedTime: '3 min',
            difficulty: 'Medium',
            targetUrl: 'https://reddit.com',
            proofType: 'url',
            isAiVerified: true,
            isFeatured: false,
            totalSlots: 150,
            remainingSlots: 112,
            participantCount: 38,
            status: 'active',
          },
          {
            title: 'LinkedIn Company Page Follow & Endorse',
            description: 'Follow the fintech partner company page on LinkedIn and like the latest insight post.',
            instructions: 'Submit your LinkedIn profile URL or screenshot confirmation.',
            platform: 'LinkedIn',
            category: 'Professional',
            reward: 1.0,
            estimatedTime: '3 min',
            difficulty: 'Medium',
            targetUrl: 'https://linkedin.com',
            proofType: 'url',
            isAiVerified: true,
            isFeatured: false,
            totalSlots: 180,
            remainingSlots: 139,
            participantCount: 41,
            status: 'active',
          },
          {
            title: 'Snapchat Spotlight Creator Subscribe',
            description: 'Subscribe to the verified Snapchat Spotlight creator profile.',
            instructions: 'Upload screenshot showing Subscribed status.',
            platform: 'Snapchat',
            category: 'Social Growth',
            reward: 0.55,
            estimatedTime: '2 min',
            difficulty: 'Easy',
            targetUrl: 'https://snapchat.com',
            proofType: 'screenshot',
            isAiVerified: true,
            isFeatured: false,
            totalSlots: 200,
            remainingSlots: 170,
            participantCount: 30,
            status: 'active',
          },
          {
            title: 'Website UX Speed & Landing Audit',
            description: 'Visit the partner landing page, browse 2 sections, and note the promo code in the footer.',
            instructions: 'Enter the footer verification phrase and brief UX observation.',
            platform: 'Website',
            category: 'QA & Web',
            reward: 0.75,
            estimatedTime: '3 min',
            difficulty: 'Easy',
            targetUrl: 'https://example.com',
            proofType: 'text',
            isAiVerified: true,
            isFeatured: false,
            totalSlots: 250,
            remainingSlots: 201,
            participantCount: 49,
            status: 'active',
          },
          {
            title: '2026 Global Digital Wallet Usability Survey',
            description: 'Answer 5 concise questions on mobile payout preferences and crypto fees.',
            instructions: 'Submit your concise survey summary text (min 30 characters).',
            platform: 'Survey',
            category: 'Research',
            reward: 1.4,
            estimatedTime: '5 min',
            difficulty: 'Medium',
            targetUrl: 'https://slglobaltasks.com/survey',
            proofType: 'text',
            isAiVerified: true,
            isFeatured: true,
            totalSlots: 200,
            remainingSlots: 128,
            participantCount: 72,
            status: 'active',
          },
          {
            title: 'Verified Product Review & Rating Submission',
            description: 'Test the web calculator tool and write an honest 40+ word usability review.',
            instructions: 'Submit screenshot or direct review URL.',
            platform: 'Review',
            category: 'Reviews',
            reward: 1.6,
            estimatedTime: '6 min',
            difficulty: 'Hard',
            targetUrl: 'https://slglobaltasks.com/reviews',
            proofType: 'text',
            isAiVerified: true,
            isFeatured: false,
            totalSlots: 120,
            remainingSlots: 94,
            participantCount: 26,
            status: 'active',
          },
          {
            title: 'Mobile Companion App Install & Onboarding',
            description: 'Install the verified productivity companion app, open dashboard, and record a 5s screen clip.',
            instructions: 'Upload short screen recording video or screenshot showing app home screen.',
            platform: 'App Install',
            category: 'Mobile Apps',
            reward: 2.25,
            estimatedTime: '5 min',
            difficulty: 'Hard',
            targetUrl: 'https://play.google.com',
            proofType: 'video',
            isAiVerified: true,
            isFeatured: true,
            totalSlots: 100,
            remainingSlots: 71,
            participantCount: 29,
            status: 'active',
          },
          {
            title: 'AI Dataset Tagging Micro Task Batch',
            description: 'Classify 3 storefront images for category accuracy and submit brief verification notes.',
            instructions: 'Submit structured classification text.',
            platform: 'Micro Tasks',
            category: 'Data Labeling',
            reward: 1.2,
            estimatedTime: '4 min',
            difficulty: 'Medium',
            targetUrl: 'https://slglobaltasks.com/micro',
            proofType: 'text',
            isAiVerified: true,
            isFeatured: false,
            totalSlots: 300,
            remainingSlots: 215,
            participantCount: 85,
            status: 'active',
          },
        ]);
      }
    } catch (error) {
      console.error('Seed error:', error);
      seedPromise = null;
      throw error;
    }
  })();
  return seedPromise;
}
