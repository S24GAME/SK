import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Award,
  Bot,
  Copy,
  Facebook,
  Gift,
  Globe,
  Headphones,
  Megaphone,
  Plus,
  ShieldCheck,
  Trophy,
  Users,
  Wallet,
  Youtube,
} from 'lucide-react';
import { authFetch } from '../lib/supabase';
import {
  safeHref,
  type BootstrapPayload,
  type OfficialLink,
  type TaskItem,
  type UserProfile,
} from '../types';

interface HomeViewProps {
  bootstrap: BootstrapPayload;
  user: UserProfile | null;
  onNavigate: (tab: string) => void;
  onStartTask: (task: TaskItem) => void;
  onRefresh: () => void;
  onRequireAuth: () => void;
}

function getOfficialLinkIcon(icon: string) {
  switch (icon) {
    case 'megaphone':
      return <Megaphone size={16} />;
    case 'users':
      return <Users size={16} />;
    case 'bot':
      return <Bot size={16} />;
    case 'headphones':
      return <Headphones size={16} />;
    case 'facebook':
      return <Facebook size={16} />;
    case 'youtube':
      return <Youtube size={16} />;
    default:
      return <Globe size={16} />;
  }
}

export function HomeView({
  bootstrap,
  user,
  onNavigate,
  onRefresh,
  onRequireAuth,
}: HomeViewProps) {
  const [bonusMessage, setBonusMessage] = useState('');
  const [claimingBonus, setClaimingBonus] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const officialItems = bootstrap.officialLinks.filter((l) => l.category === 'official');
  const socialItems = bootstrap.officialLinks.filter((l) => l.category === 'social');

  // Occasional live-withdrawal popup: real approved withdrawals only
  // (anonymized by the server). Hidden entirely when there is no real data.
  const recentWithdrawals = bootstrap.recentWithdrawals || [];
  const [wdPopup, setWdPopup] = useState<number | null>(null);
  useEffect(() => {
    if (recentWithdrawals.length === 0) return;
    let idx = 0;
    let hideTimer: number | undefined;
    const show = () => {
      setWdPopup(idx % recentWithdrawals.length);
      idx += 1;
      hideTimer = window.setTimeout(() => setWdPopup(null), 4500);
    };
    const first = window.setTimeout(show, 3500);
    const interval = window.setInterval(show, 18000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(interval);
      if (hideTimer) window.clearTimeout(hideTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recentWithdrawals.length]);

  const handleClaimDailyBonus = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setClaimingBonus(true);
    setBonusMessage('');
    try {
      const res = await authFetch('/api/daily-bonus/claim', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        setBonusMessage(data.error || 'Unable to claim bonus.');
        return;
      }
      setBonusMessage(`+$${Number(data.bonus).toFixed(2)} daily bonus credited!`);
      onRefresh();
    } catch (err) {
      setBonusMessage(err instanceof Error ? err.message : 'Claim failed.');
    } finally {
      setClaimingBonus(false);
    }
  };

  const handleCopyRef = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    await navigator.clipboard.writeText(user.referralCode);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const renderOfficialButton = (item: OfficialLink) => (
    <a
      key={item.id}
      href={safeHref(item.url)}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center justify-between gap-2 px-3.5 py-2.5 min-h-[44px] rounded-xl glass-card-subtle hover:border-[#D4AF37]/40 transition-colors text-xs font-medium text-emerald-50 whitespace-nowrap"
    >
      <span className="flex items-center gap-2 min-w-0 truncate">
        <span className="text-[#F3D37A] shrink-0">{getOfficialLinkIcon(item.icon)}</span>
        <span className="truncate">{item.label}</span>
      </span>
      <ArrowUpRight size={14} className="text-emerald-300/60 shrink-0" />
    </a>
  );

  return (
    <div className="space-y-6 sl-fade-up">
      {/* Hero Banner & Official Links */}
      <section className="relative overflow-hidden rounded-3xl border border-[#D4AF37]/35 sl-glow-card">
        <img
          src="/src/assets/images/sl_hero_emerald_gold_1797171256890.jpg"
          alt="SL Global Tasks emerald and gold backdrop"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-45"
        />
        <div className="relative z-10 bg-gradient-to-r from-[#06130E]/95 via-[#06130E]/85 to-[#06130E]/70 p-5 sm:p-8 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-medium text-[#F3D37A] tracking-wide">
                Telegram Mini App · Gemini AI Proof Verification
              </p>
              <h1 className="text-2xl sm:text-4xl font-bold text-white tracking-tight text-balance">
                SL Global Tasks — Earn, Refer & Grow 🚀
              </h1>
              <p className="text-sm text-emerald-100/80 leading-relaxed">
                Complete micro-tasks with automated AI proof screening, launch your own escrow-backed
                campaigns, and withdraw across 10 payment methods.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="min-h-[44px] px-5 py-2.5 rounded-xl gold-gradient-btn text-sm font-semibold whitespace-nowrap shrink-0"
              >
                Explore Tasks
              </button>
              <button
                type="button"
                onClick={() => onNavigate('jobs')}
                className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[#D4AF37]/40 bg-[#0B1F17]/90 text-[#F3D37A] text-sm font-semibold flex items-center gap-1.5 hover:bg-[#102A20] whitespace-nowrap shrink-0"
              >
                <Plus size={16} />
                <span>Post Job</span>
              </button>
            </div>
          </div>

          {/* Official Links Section */}
          <div className="pt-4 border-t border-emerald-500/15 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold text-emerald-200/90">Official Channels & Links</h2>
              {socialItems.length > 0 && (
                <div className="flex items-center gap-3 text-xs text-emerald-300/80">
                  {socialItems.map((s) => (
                    <a
                      key={s.id}
                      href={safeHref(s.url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1.5 hover:text-[#F3D37A] transition-colors whitespace-nowrap"
                    >
                      {getOfficialLinkIcon(s.icon)}
                      <span>{s.label}</span>
                    </a>
                  ))}
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              {officialItems.map(renderOfficialButton)}
            </div>
          </div>
        </div>
      </section>

      {/* Live Statistics Row */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[
          {
            label: 'Total Paid Out',
            value: `$${bootstrap.stats.totalPaidOut.toLocaleString('en-US', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}`,
          },
          { label: 'Active Tasks', value: String(bootstrap.stats.activeTasksCount) },
          { label: 'Verified Completions', value: String(bootstrap.stats.approvedSubmissions) },
          { label: 'Global Members', value: String(bootstrap.stats.totalUsers) },
        ].map((stat) => (
          <div key={stat.label} className="glass-panel rounded-2xl p-4">
            <p className="text-xs text-emerald-300/75">{stat.label}</p>
            <p className="font-mono-num text-xl sm:text-2xl font-bold text-white mt-1">
              {stat.value}
            </p>
          </div>
        ))}
      </section>

      {/* Wallet Card + Daily Bonus + Referral Card */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Wallet Card */}
        <div className="glass-panel rounded-2xl p-5 flex flex-col justify-between space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs text-emerald-300/75">Available Balance</p>
              <p className="font-mono-num text-3xl font-bold text-[#F3D37A] mt-1">
                ${user ? Number(user.walletBalance).toFixed(2) : '0.00'}
              </p>
              <p className="text-xs text-emerald-200/70 mt-1 font-mono-num">
                Today +${user ? Number(user.todayEarnings).toFixed(2) : '0.00'} · Total $
                {user ? Number(user.totalEarnings).toFixed(2) : '0.00'}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/30 flex items-center justify-center text-[#F3D37A]">
              <Wallet size={20} />
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-emerald-200/80 pt-3 border-t border-emerald-500/15">
            <span>
              Honor Score:{' '}
              <strong className="font-mono-num text-white">{user ? user.honorScore : 100}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Trust Score:{' '}
              <strong className="font-mono-num text-white">{user ? user.trustScore : 50}</strong>
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('wallet')}
              className="min-h-[42px] rounded-xl gold-gradient-btn text-xs font-semibold whitespace-nowrap"
            >
              Deposit / Withdraw
            </button>
            <button
              type="button"
              onClick={() => onNavigate('jobs')}
              className="min-h-[42px] rounded-xl border border-emerald-500/25 bg-emerald-950/60 text-xs font-semibold text-emerald-100 hover:bg-emerald-900/40 whitespace-nowrap"
            >
              My Jobs
            </button>
          </div>
        </div>

        {/* Daily Bonus Card */}
        <div className="glass-panel rounded-2xl p-5 flex flex-col justify-between space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs text-emerald-300/75">Daily Check-In Bonus</p>
              <p className="font-mono-num text-2xl font-bold text-white mt-1">
                +${Number(bootstrap.settings.dailyBonusAmount).toFixed(2)} / day
              </p>
              <p className="text-xs text-emerald-200/75 mt-1">
                Current Streak:{' '}
                <span className="font-mono-num text-[#F3D37A] font-semibold">
                  {user ? user.dailyStreak : 0} days
                </span>
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/25 flex items-center justify-center text-emerald-300">
              <Gift size={20} />
            </div>
          </div>

          {bonusMessage && (
            <p className="text-xs text-[#F3D37A] bg-[#D4AF37]/10 border border-[#D4AF37]/25 rounded-lg px-3 py-2">
              {bonusMessage}
            </p>
          )}

          <button
            type="button"
            onClick={handleClaimDailyBonus}
            disabled={claimingBonus}
            className="w-full min-h-[44px] rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/15 text-[#F3D37A] text-xs font-semibold hover:bg-[#D4AF37]/25 transition-colors whitespace-nowrap"
          >
            {claimingBonus ? 'Claiming...' : user ? 'Claim Daily Bonus' : 'Sign In to Claim'}
          </button>
        </div>

        {/* Referral Quick Card */}
        <div className="glass-panel rounded-2xl p-5 flex flex-col justify-between space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs text-emerald-300/75">Referral Program</p>
              <p className="font-mono-num text-2xl font-bold text-white mt-1">
                +${Number(bootstrap.settings.referralRewardAmount).toFixed(2)} / qualified user
              </p>
              <p className="text-xs text-emerald-200/75 mt-1">
                Paid after invitee completes 1st AI-verified task
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/30 flex items-center justify-center text-[#F3D37A]">
              <Award size={20} />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 flex items-center justify-between text-xs">
              <span className="font-mono-num text-emerald-100 truncate">
                {user ? user.referralCode : 'Sign in for code'}
              </span>
              <button
                type="button"
                onClick={handleCopyRef}
                className="text-[#F3D37A] hover:underline flex items-center gap-1 ml-2 shrink-0"
              >
                <Copy size={13} />
                <span>{copiedCode ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('referrals')}
              className="min-h-[42px] px-4 rounded-xl border border-emerald-500/25 bg-emerald-950/60 text-xs font-semibold text-emerald-100 hover:bg-emerald-900/40 whitespace-nowrap shrink-0"
            >
              Invite
            </button>
          </div>
        </div>
      </section>

      {/* Support / Leaderboard / Team entries */}
      <section className="grid grid-cols-3 gap-3 sm:gap-4">
        {[
          { label: 'Support', sub: 'Help & AI', icon: Headphones, action: () => onNavigate('support') },
          {
            label: 'Leaderboard',
            sub: 'Top earners',
            icon: Trophy,
            action: () =>
              document
                .getElementById('home-leaderboard')
                ?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
          },
          { label: 'Team', sub: 'Referrals', icon: Users, action: () => onNavigate('referrals') },
        ].map((c) => {
          const Icon = c.icon;
          return (
            <button
              key={c.label}
              type="button"
              onClick={c.action}
              className="glass-panel rounded-2xl p-4 flex flex-col items-center gap-1.5 text-center hover:border-[#D4AF37]/40 transition-colors min-h-[44px]"
            >
              <span className="w-10 h-10 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/30 flex items-center justify-center text-[#F3D37A]">
                <Icon size={20} />
              </span>
              <span className="text-sm font-bold text-white">{c.label}</span>
              <span className="text-[11px] text-emerald-300/75">{c.sub}</span>
            </button>
          );
        })}
      </section>

      {/* Leaderboard */}
      <section id="home-leaderboard" className="scroll-mt-20">
        <div className="glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Trophy size={18} className="text-[#F3D37A]" />
              <h2 className="text-base font-bold text-white">Leaderboard</h2>
            </div>
            <span className="text-xs text-emerald-300/70">Top Earners</span>
          </div>

          <div className="divide-y divide-emerald-500/10">
            {bootstrap.leaderboard.slice(0, 5).map((entry, idx) => (
              <div key={entry.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="font-mono-num text-xs font-bold text-[#F3D37A] w-5">
                    #{idx + 1}
                  </span>
                  <img
                    src={
                      entry.avatarUrl ||
                      '/src/assets/images/sl_default_avatar_1797171255504.jpg'
                    }
                    alt={entry.displayName}
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 rounded-full object-cover border border-[#D4AF37]/30 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-emerald-50 truncate">
                      {entry.displayName}
                    </p>
                    <p className="text-[11px] text-emerald-300/70 font-mono-num">
                      Honor {entry.honorScore}
                    </p>
                  </div>
                </div>
                <span className="font-mono-num text-xs font-bold text-emerald-300 shrink-0">
                  ${Number(entry.totalEarnings).toFixed(2)}
                </span>
              </div>
            ))}
            {bootstrap.leaderboard.length === 0 && (
              <p className="text-xs text-emerald-300/70 py-4 text-center">
                Complete tasks to climb the global leaderboard.
              </p>
            )}
          </div>
        </div>
      </section>
      {/* Live withdrawal popup (real data only) */}
      {wdPopup !== null && recentWithdrawals[wdPopup] && (
        <div className="fixed left-3 bottom-20 lg:bottom-6 z-50 glass-panel rounded-2xl px-4 py-3 flex items-center gap-3 shadow-2xl border border-[#D4AF37]/30 max-w-[calc(100vw-1.5rem)]">
          <span className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/25 flex items-center justify-center text-emerald-300 shrink-0">
            <Wallet size={18} />
          </span>
          <div className="text-xs min-w-0">
            <p className="text-emerald-50 font-semibold truncate">
              {recentWithdrawals[wdPopup].name} withdrew $
              {Number(recentWithdrawals[wdPopup].amount).toFixed(2)}
            </p>
            <p className="text-emerald-300/75 truncate">
              via {recentWithdrawals[wdPopup].methodName}
              {recentWithdrawals[wdPopup].at
                ? ` · ${new Date(recentWithdrawals[wdPopup].at as string).toLocaleDateString()}`
                : ''}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={() => setWdPopup(null)}
            className="text-emerald-300/70 hover:text-white text-sm px-1 shrink-0"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
