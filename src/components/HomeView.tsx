import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Bot,
  Facebook,
  Gift,
  Globe,
  Headphones,
  Megaphone,
  Nfc,
  Trophy,
  Plus,
  ShieldCheck,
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
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const prizes = [bootstrap.settings.leaderboardPrizeFirst ?? 5, bootstrap.settings.leaderboardPrizeSecond ?? 3, bootstrap.settings.leaderboardPrizeThird ?? 1];
  const [claimingBonus, setClaimingBonus] = useState(false);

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
      {/* Balance bank card — very top */}
      <section className="relative overflow-hidden rounded-[1.75rem] p-5 sm:p-6 text-white shadow-2xl shadow-emerald-950/60 border border-[#F3D37A]/30 bg-gradient-to-br from-[#0b3d2a] via-[#06231a] to-black">
        <div className="pointer-events-none absolute -top-16 -right-10 w-56 h-56 rounded-full bg-[#D4AF37]/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-20 -left-8 w-56 h-56 rounded-full bg-emerald-400/20 blur-3xl" />
        <div className="relative">
          <div className="flex items-start justify-between">
            <div><p className="text-[11px] tracking-[0.25em] font-bold text-[#F3D37A]">SL GLOBAL TASKS</p><p className="text-[10px] tracking-widest text-emerald-200/70 mt-0.5">PREMIUM WALLET</p></div>
            <Nfc size={22} className="text-[#F3D37A] rotate-90" />
          </div>
          <div className="mt-5 w-12 h-9 rounded-md bg-gradient-to-br from-[#F3D37A] via-[#D4AF37] to-[#9a7b1e] relative"><div className="absolute inset-x-0 top-1/2 h-px bg-black/30" /><div className="absolute inset-y-0 left-1/3 w-px bg-black/30" /><div className="absolute inset-y-0 right-1/3 w-px bg-black/30" /></div>
          <p className="mt-5 text-[11px] tracking-widest text-emerald-200/70">AVAILABLE BALANCE</p>
          <p className="font-mono-num text-4xl font-extrabold mt-1">${user ? Number(user.walletBalance).toFixed(2) : '0.00'}</p>
          <p className="text-xs text-emerald-200/70 mt-1 font-mono-num">Today +${user ? Number(user.todayEarnings).toFixed(2) : '0.00'} · Total ${user ? Number(user.totalEarnings).toFixed(2) : '0.00'}</p>
          <div className="flex items-end justify-between mt-4 gap-3">
            <div className="min-w-0"><p className="text-[10px] tracking-widest text-emerald-200/60">CARD HOLDER</p><p className="text-sm font-bold uppercase truncate">{user ? user.displayName : 'Guest'}</p></div>
            <div className="text-right shrink-0"><p className="text-[10px] tracking-widest text-emerald-200/60">HONOR SCORE</p><p className="text-sm font-bold text-[#F3D37A]">{user ? user.honorScore : 100}</p></div>
          </div>
          <div className="grid grid-cols-2 gap-2.5 mt-5">
            <button type="button" onClick={() => onNavigate('wallet-withdraw')} className="min-h-[46px] rounded-xl gold-gradient-btn text-sm font-bold">Withdraw</button>
            <button type="button" onClick={() => onNavigate('wallet-deposit')} className="min-h-[46px] rounded-xl border border-[#D4AF37]/45 bg-[#D4AF37]/10 text-sm font-bold text-[#F3D37A]">Deposit</button>
          </div>
        </div>
      </section>


      {/* Official links right below balance card */}
      <section className="glass-panel rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold text-emerald-200/90">Official Channels & Links</h2>
          {socialItems.length > 0 && (<div className="flex items-center gap-3 text-xs text-emerald-300/80">{socialItems.map((s) => (<a key={s.id} href={safeHref(s.url)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 hover:text-[#F3D37A] whitespace-nowrap">{getOfficialLinkIcon(s.icon)}<span>{s.label}</span></a>))}</div>)}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">{officialItems.map(renderOfficialButton)}</div>
      </section>

      {/* Hero Banner */}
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

        </div>
      </section>

      {/* Live Statistics Row */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[
          {
            label: 'Total Paid Out',
            value: `$${(bootstrap.stats.myTotalPaidOut ?? 0).toLocaleString('en-US', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}`,
          },
          { label: 'Active Tasks', value: String(bootstrap.stats.activeTasksCount) },
          { label: 'Verified Completions', value: String(bootstrap.stats.approvedSubmissions) },
          { label: 'Total Referral', value: String(bootstrap.stats.myTotalReferrals ?? 0) },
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
      <section className="grid grid-cols-1 gap-4">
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

      </section>

      {/* Support / Team entries */}
      <section className="grid grid-cols-3 gap-3 sm:gap-4">
        {[
          { label: 'Support', sub: 'Help & AI', icon: Headphones, action: () => onNavigate('support') },
          { label: 'Leaderboard', sub: `Win up to $${Number(prizes[0]).toFixed(2)}`, icon: Trophy, action: () => setShowLeaderboard(true) },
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
 

      {/* Recent activity (real approved withdrawals) */}
      {recentWithdrawals.length > 0 && (
        <section className="glass-panel rounded-2xl p-5 space-y-3">
          <h2 className="text-base font-bold text-white">Recent Activities</h2>
          {recentWithdrawals.slice(0, 4).map((w, i) => (
            <div key={i} className="flex items-center justify-between gap-3 text-xs">
              <span className="text-emerald-100 truncate">{w.name} withdrew via {w.methodName}</span>
              <span className="font-mono-num text-[#F3D37A] font-bold shrink-0">${Number(w.amount).toFixed(2)}</span>
            </div>
          ))}
        </section>
      )}

      {/* Big My Job button — bottom of Home */}
      <button
        type="button"
        onClick={() => onNavigate('my-jobs')}
        className="w-full min-h-[64px] rounded-3xl gold-gradient-btn text-lg font-extrabold flex items-center justify-center gap-2.5 shadow-2xl shadow-emerald-950/50 active:scale-[0.99] transition-transform"
      >
        <Plus size={24} />
        <span>My Job</span>
      </button>
      <p className="text-center text-[11px] text-emerald-300/70 -mt-3">
        Post a job · My Submissions · Jobs I Posted
      </p>

      {/* Leaderboard full-screen page — opened from the Home button only */}
      {showLeaderboard && (
        <div className="fixed inset-0 z-50 bg-[#04120C] overflow-y-auto sl-fade-up">
          <div className="w-full max-w-2xl mx-auto min-h-full p-5 sm:p-8 space-y-5 pb-24">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-white flex items-center gap-2"><Trophy size={20} className="text-[#F3D37A]" /> Leaderboard</h2>
              <button type="button" aria-label="Back" onClick={() => setShowLeaderboard(false)} className="min-h-[44px] px-4 rounded-xl border border-emerald-500/25 bg-emerald-950/60 text-xs font-semibold text-emerald-100">← Back</button>
            </div>
            <div className="grid grid-cols-3 gap-2.5 text-center">
              {prizes.map((prize, i) => (
                <div key={i} className={`rounded-2xl p-3 border ${i === 0 ? 'border-[#D4AF37]/60 bg-[#D4AF37]/15' : 'border-emerald-500/20 bg-emerald-950/50'}`}>
                  <p className="text-xl">{['🥇', '🥈', '🥉'][i]}</p>
                  <p className="text-[11px] text-emerald-200/80 mt-1">{['1st Prize', '2nd Prize', '3rd Prize'][i]}</p>
                  <p className="font-mono-num text-base font-extrabold text-[#F3D37A]">${Number(prize).toFixed(2)}</p>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-emerald-300/75">Top earners win these prizes. Prizes are paid by admin after review — not automatic.</p>
            <div className="space-y-1">
              {(bootstrap.leaderboard || []).slice(0, 50).map((e, i) => (
                <div key={e.id} className="flex items-center gap-3 py-1.5">
                  <span className="font-mono-num text-[#F3D37A] font-bold w-8">{['🥇', '🥈', '🥉'][i] || `#${i + 1}`}</span>
                  {e.avatarUrl ? <img src={e.avatarUrl} alt="" className="w-9 h-9 rounded-full object-cover" /> : <span className="w-9 h-9 rounded-full bg-emerald-500/20 flex items-center justify-center text-sm font-bold text-white">{(e.displayName || '?').slice(0, 1)}</span>}
                  <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-white truncate">{e.displayName}</p><p className="text-[11px] text-emerald-300/75">Honor {e.honorScore}</p></div>
                  <div className="text-right shrink-0">
                    <p className="font-mono-num text-sm text-[#F3D37A]">${Number(e.totalEarnings).toFixed(2)}</p>
                    {i < 3 && <p className="text-[10px] text-emerald-300/80">Prize ${Number(prizes[i]).toFixed(2)}</p>}
                  </div>
                </div>
              ))}
              {(bootstrap.leaderboard || []).length === 0 && <p className="text-xs text-emerald-300/75">No earners yet — complete tasks to reach the top!</p>}
            </div>
          </div>
        </div>
      )}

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
