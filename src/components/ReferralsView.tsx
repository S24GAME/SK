import { useEffect, useState } from 'react';
import { Award, CheckCircle2, Copy, Share2, ShieldCheck } from 'lucide-react';
import { authFetch } from '../lib/supabase';
import type { UserProfile } from '../types';

interface ReferralsViewProps {
  user: UserProfile | null;
  onRequireAuth: () => void;
}

interface ReferralRow {
  referral: {
    id: number;
    status: string;
    channelJoined: boolean;
    firstTaskApproved: boolean;
    rewardAmount: number;
    fraudReason: string;
    createdAt: string;
  };
  referredName: string;
  referredAvatar: string;
  referredHonorScore: number;
}

export function ReferralsView({ user, onRequireAuth }: ReferralsViewProps) {
  const [referrals, setReferrals] = useState<ReferralRow[]>([]);
  const [rewardAmount, setRewardAmount] = useState(1.5);
  const [requireChannel, setRequireChannel] = useState(false);
  const [copied, setCopied] = useState(false);
  const [channelStatus, setChannelStatus] = useState('');
  const [botUsername, setBotUsername] = useState('SLGlobalTask2026Bot');

  useEffect(() => {
    if (!user) return;
    authFetch('/api/referrals')
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.referrals)) setReferrals(data.referrals);
        if (typeof data.referralRewardAmount === 'number') setRewardAmount(data.referralRewardAmount);
        if (typeof data.requireOfficialChannelForReferral === 'boolean') {
          setRequireChannel(data.requireOfficialChannelForReferral);
        }
        if (typeof data.telegramBotUsername === 'string' && data.telegramBotUsername) {
          setBotUsername(data.telegramBotUsername.replace(/^@/, ''));
        }
      })
      .catch(() => {});
  }, [user]);

  if (!user) {
    return (
      <div className="glass-panel rounded-2xl p-8 text-center space-y-4">
        <h2 className="text-xl font-bold text-white">Verified Referral Program</h2>
        <p className="text-sm text-emerald-200/80">
          Sign in to unlock your unique referral link and track qualified earnings.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="min-h-[44px] px-6 rounded-xl gold-gradient-btn text-sm font-semibold"
        >
          Sign In
        </button>
      </div>
    );
  }

  // Referral links must open the Telegram bot (which passes the code into
  // the Mini App), not the direct Render URL.
  const shareUrl = `https://t.me/${botUsername}?start=${encodeURIComponent(user.referralCode)}`;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleShare = async () => {
    if (navigator.share) {
      await navigator.share({
        title: 'Join SL Global Tasks',
        text: `Earn rewards with AI-verified micro-tasks on SL Global Tasks. Use my code ${user.referralCode}:`,
        url: shareUrl,
      });
    } else {
      await handleCopy();
    }
  };

  const handleConfirmChannel = async () => {
    const res = await authFetch('/api/referrals/verify-channel', { method: 'POST' });
    const data = await res.json();
    setChannelStatus(data.message || 'Official channel join recorded.');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Referral Program</h1>
        <p className="text-xs text-emerald-300/75">
          Earn <span className="font-mono-num text-[#F3D37A]">+${rewardAmount.toFixed(2)}</span>{' '}
          for every verified referral who completes their first AI-approved task.
        </p>
      </div>

      <div className="glass-panel rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs text-emerald-300/75">Your Unique Referral Code</p>
            <p className="font-mono-num text-2xl font-bold text-[#F3D37A]">{user.referralCode}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopy}
              className="min-h-[44px] px-4 rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[#F3D37A] text-xs font-semibold flex items-center gap-2"
            >
              <Copy size={15} />
              <span>{copied ? 'Link Copied' : 'Copy Referral Link'}</span>
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="min-h-[44px] px-4 rounded-xl gold-gradient-btn text-xs font-semibold flex items-center gap-2"
            >
              <Share2 size={15} />
              <span>Share Invite</span>
            </button>
          </div>
        </div>

        <div className="p-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs font-mono-num text-emerald-200/90 break-all">
          {shareUrl}
        </div>

        {/* 6-step Qualification Criteria */}
        <div className="space-y-2">
          <p className="text-xs font-semibold text-white">Qualification & Anti-Fraud Steps</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-[11px]">
            {[
              '1. Open Link',
              '2. Start Mini App',
              '3. Register',
              requireChannel ? '4. Join Channel (Req)' : '4. Join Channel',
              '5. 1st Task Approved',
              '6. AI/Admin Verified',
            ].map((step) => (
              <div
                key={step}
                className="glass-card-subtle rounded-lg p-2.5 text-center text-emerald-100 font-medium"
              >
                {step}
              </div>
            ))}
          </div>
        </div>

        {user.referredByUserId && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-emerald-500/15">
            <span className="text-xs text-emerald-200/80">
              Invited by a partner? Confirm your official channel membership if required.
            </span>
            <button
              type="button"
              onClick={handleConfirmChannel}
              className="min-h-[38px] px-3.5 rounded-lg border border-emerald-400/30 text-xs font-semibold text-emerald-200 hover:bg-emerald-900/30"
            >
              Verify Official Channel Joined
            </button>
            {channelStatus && <span className="text-xs text-[#F3D37A]">{channelStatus}</span>}
          </div>
        )}
      </div>

      {/* Referral List */}
      <div className="glass-panel rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Award size={18} className="text-[#F3D37A]" />
            <h2 className="text-base font-bold text-white">Invited Members ({referrals.length})</h2>
          </div>
          <span className="text-xs text-emerald-300/70 flex items-center gap-1">
            <ShieldCheck size={14} />
            <span>Self & duplicate referrals blocked</span>
          </span>
        </div>

        {referrals.length === 0 ? (
          <p className="text-xs text-emerald-300/75 py-4 text-center">
            No referrals yet. Share your link to start earning qualified bonuses.
          </p>
        ) : (
          <div className="divide-y divide-emerald-500/10">
            {referrals.map(({ referral, referredName, referredAvatar, referredHonorScore }) => (
              <div key={referral.id} className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={
                      referredAvatar ||
                      '/src/assets/images/sl_default_avatar_1797171255504.jpg'
                    }
                    alt={referredName}
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 rounded-full object-cover border border-[#D4AF37]/30 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">{referredName}</p>
                    <p className="text-xs text-emerald-300/70 font-mono-num">
                      Honor {referredHonorScore} ·{' '}
                      {referral.firstTaskApproved ? 'First Task Approved' : 'Waiting 1st Task'}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <span
                    className={`text-xs font-semibold flex items-center gap-1 justify-end ${
                      referral.status === 'Reward Paid'
                        ? 'text-emerald-300'
                        : referral.status === 'Fraud Detected' || referral.status === 'Rejected'
                          ? 'text-red-300'
                          : 'text-[#F3D37A]'
                    }`}
                  >
                    {referral.status === 'Reward Paid' && <CheckCircle2 size={13} />}
                    <span>{referral.status}</span>
                  </span>
                  {referral.rewardAmount > 0 && (
                    <p className="font-mono-num text-xs text-emerald-300">
                      +${Number(referral.rewardAmount).toFixed(2)}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
