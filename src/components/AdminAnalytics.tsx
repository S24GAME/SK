import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  DollarSign,
  ListTodo,
  RefreshCw,
  Share2,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react';
import { authFetch } from '../lib/supabase';

type MetricKey = 'newUsers' | 'completions' | 'revenue';

interface AnalyticsData {
  days: number;
  totals: Record<string, number>;
  period: Record<string, number>;
  previous: Record<string, number>;
  deltaPct: Record<string, number>;
  series: Array<{ date: string; newUsers: number; completions: number; revenue: number }>;
  topTasks: Array<{ id: number; title: string; platform: string; reward: number; completions: number }>;
  topUsers: Array<{
    id: number; displayName: string; telegramUsername: string; avatarUrl: string;
    totalEarnings: number; honorScore: number; completions: number;
  }>;
  referralStats: {
    total: number; qualified: number; rewards: number;
    topReferrers: Array<{ id: number; displayName: string; telegramUsername: string; avatarUrl: string; referralCount: number }>;
  };
  platformBreakdown: Array<{ platform: string; completions: number }>;
}

const PERIODS = [
  { days: 7, label: 'Last 7 days' },
  { days: 28, label: 'Last 28 days' },
  { days: 90, label: 'Last 90 days' },
];

const METRICS: Array<{ key: MetricKey; label: string; color: string; money?: boolean }> = [
  { key: 'newUsers', label: 'New users', color: '#3ea6ff' },
  { key: 'completions', label: 'Completions', color: '#2ba640' },
  { key: 'revenue', label: 'Revenue', color: '#f3d37a', money: true },
];

const fmt = (n: number) =>
  n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K` : String(Math.round(n * 100) / 100);
const money = (n: number) => `$${n.toFixed(2)}`;
const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

function Delta({ value }: { value: number }) {
  const up = value >= 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`inline-flex items-center gap-0.5 text-[11px] font-semibold ${up ? 'text-emerald-400' : 'text-red-400'}`}>
      <Icon size={13} /> {Math.abs(value)}%
    </span>
  );
}

function AreaChart({ data, metric }: { data: AnalyticsData['series']; metric: MetricKey }) {
  const color = METRICS.find((m) => m.key === metric)?.color || '#3ea6ff';
  const W = 340;
  const H = 150;
  const PAD = 8;
  const values = data.map((d) => d[metric]);
  const max = Math.max(...values, 1);
  const points = values.map((v, i) => {
    const x = PAD + (i / Math.max(values.length - 1, 1)) * (W - PAD * 2);
    const y = H - 18 - (v / max) * (H - 38);
    return [x, y] as const;
  });
  const line = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `${line} L${points[points.length - 1][0].toFixed(1)},${H - 18} L${points[0][0].toFixed(1)},${H - 18} Z`;
  const last = points[points.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${metric} chart`}>
      <defs>
        <linearGradient id="analyticsFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.35" />
          <stop offset="100%" stopColor={color} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <line key={f} x1={PAD} x2={W - PAD} y1={H - 18 - f * (H - 38)} y2={H - 18 - f * (H - 38)} stroke="#ffffff" strokeOpacity="0.07" />
      ))}
      <path d={area} fill="url(#analyticsFill)" />
      <path d={line} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r="4" fill={color} stroke="#0f0f0f" strokeWidth="2" />
      <text x={PAD} y={H - 4} fill="#aaa" fontSize="9">{shortDate(data[0].date)}</text>
      <text x={W / 2} y={H - 4} fill="#aaa" fontSize="9" textAnchor="middle">
        {shortDate(data[Math.floor(data.length / 2)].date)}
      </text>
      <text x={W - PAD} y={H - 4} fill="#aaa" fontSize="9" textAnchor="end">{shortDate(data[data.length - 1].date)}</text>
      <text x={W - PAD} y={12} fill="#aaa" fontSize="9" textAnchor="end">Peak {metric === 'revenue' ? money(max) : fmt(max)}</text>
    </svg>
  );
}

function BarChart({ data }: { data: AnalyticsData['series'] }) {
  const max = Math.max(...data.map((d) => d.completions), 1);
  return (
    <div className="flex items-end gap-[3px] h-24" role="img" aria-label="Daily completions bar chart">
      {data.map((d) => (
        <div key={d.date} className="flex-1 flex flex-col items-center justify-end h-full" title={`${shortDate(d.date)}: ${d.completions}`}>
          <div
            className="w-full rounded-t bg-gradient-to-t from-emerald-600 to-emerald-300 min-h-[3px]"
            style={{ height: `${Math.max((d.completions / max) * 100, 3)}%` }}
          />
        </div>
      ))}
    </div>
  );
}

function Avatar({ name, url }: { name: string; url: string }) {
  if (url) return <img src={url} alt="" className="w-9 h-9 rounded-full object-cover shrink-0" />;
  return (
    <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#d4af37] to-emerald-600 flex items-center justify-center text-sm font-bold text-white shrink-0">
      {(name || '?').trim().charAt(0).toUpperCase()}
    </div>
  );
}

export function AdminAnalytics() {
  const [days, setDays] = useState(28);
  const [metric, setMetric] = useState<MetricKey>('newUsers');
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async (d: number) => {
    setLoading(true);
    setError('');
    try {
      const res = await authFetch(`/api/admin/analytics?days=${d}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load analytics.');
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load analytics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(days);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days]);

  const cards = useMemo(() => {
    if (!data) return [];
    const t = data.totals;
    const p = data.period;
    const d = data.deltaPct;
    return [
      { label: 'Total users', value: fmt(t.totalUsers), sub: `+${fmt(p.newUsers)} new`, delta: d.newUsers, icon: Users },
      { label: 'Active tasks', value: fmt(t.activeTasks), sub: `${fmt(t.totalTasks)} total tasks`, delta: undefined as number | undefined, icon: ListTodo },
      { label: 'Completions', value: fmt(p.completions), sub: `${fmt(t.approvedCompletions)} all time`, delta: d.completions, icon: CheckCircle2 },
      { label: 'Revenue', value: money(p.revenue), sub: `${money(t.revenue)} all time`, delta: d.revenue, icon: DollarSign },
      { label: 'Payouts', value: money(p.payouts), sub: `${money(t.payouts)} all time`, delta: d.payouts, icon: Wallet },
      { label: 'Referrals', value: fmt(p.referrals), sub: `${fmt(data.referralStats.total)} all time`, delta: d.referrals, icon: Share2 },
    ];
  }, [data]);

  const metricTotal = data ? data.period[metric] : 0;
  const metricMeta = METRICS.find((m) => m.key === metric)!;
  const maxPlatform = Math.max(...(data?.platformBreakdown.map((p) => p.completions) || [1]), 1);
  const maxTask = Math.max(...(data?.topTasks.map((t) => t.completions) || [1]), 1);

  return (
    <div className="rounded-3xl bg-[#0f0f0f] border border-white/10 p-4 sm:p-5 space-y-5 text-white shadow-2xl">
      {/* Header, YouTube Studio style */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-red-600 flex items-center justify-center">
              <BarChart3 size={18} className="text-white" />
            </span>
            <h2 className="text-xl font-bold">Telegram bot analytics</h2>
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            SL Global Tasks · {PERIODS.find((p) => p.days === days)?.label}
            {data ? ` · ${fmt(data.totals.activeUsers)} active users` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={() => load(days)}
          className="p-2 rounded-full bg-white/5 border border-white/10 text-zinc-300"
          aria-label="Refresh analytics"
        >
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      {/* Period selector */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {PERIODS.map((p) => (
          <button
            key={p.days}
            type="button"
            onClick={() => setDays(p.days)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap ${
              days === p.days ? 'bg-white text-black' : 'bg-white/10 text-zinc-200'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-2xl bg-red-950/50 border border-red-400/30 p-4 text-sm text-red-200">
          {error}{' '}
          <button type="button" onClick={() => load(days)} className="underline font-semibold">Retry</button>
        </div>
      )}

      {loading && !data && (
        <div className="space-y-3 animate-pulse">
          <div className="grid grid-cols-2 gap-3">
            {[1, 2, 3, 4].map((i) => <div key={i} className="h-24 rounded-2xl bg-white/5" />)}
          </div>
          <div className="h-48 rounded-2xl bg-white/5" />
        </div>
      )}

      {data && (
        <>
          {/* Key metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
            {cards.map((c) => (
              <div key={c.label} className="rounded-2xl bg-[#1f1f1f] border border-white/5 p-3.5">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-medium text-zinc-400">{c.label}</p>
                  <c.icon size={15} className="text-zinc-500" />
                </div>
                <p className="text-2xl font-bold mt-1.5 leading-none">{c.value}</p>
                <div className="flex items-center gap-1.5 mt-2">
                  {c.delta !== undefined && <Delta value={c.delta} />}
                  <span className="text-[11px] text-zinc-500">{c.sub}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Main chart card */}
          <div className="rounded-2xl bg-[#1f1f1f] border border-white/5 p-4">
            <div className="flex gap-2 overflow-x-auto pb-2">
              {METRICS.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setMetric(m.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border ${
                    metric === m.key
                      ? 'bg-white/10 border-white/30 text-white'
                      : 'border-transparent text-zinc-400'
                  }`}
                >
                  <span className="inline-block w-2 h-2 rounded-full mr-1.5" style={{ background: m.color }} />
                  {m.label}
                </button>
              ))}
            </div>
            <p className="text-3xl font-bold mt-1">
              {metricMeta.money ? money(metricTotal) : fmt(metricTotal)}
              <span className="text-sm font-medium text-zinc-400 ml-2">{metricMeta.label.toLowerCase()} · {days} days</span>
            </p>
            <div className="mt-2">
              <AreaChart data={data.series} metric={metric} />
            </div>
          </div>

          {/* Daily completions bars */}
          <div className="rounded-2xl bg-[#1f1f1f] border border-white/5 p-4">
            <h3 className="text-sm font-bold">Daily task completions</h3>
            <p className="text-[11px] text-zinc-500 mb-3">Approved submissions per day</p>
            <BarChart data={data.series} />
            <div className="flex justify-between text-[10px] text-zinc-500 mt-1.5">
              <span>{shortDate(data.series[0].date)}</span>
              <span>{shortDate(data.series[data.series.length - 1].date)}</span>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-3">
            {/* Top content = top tasks */}
            <div className="rounded-2xl bg-[#1f1f1f] border border-white/5 p-4">
              <h3 className="text-sm font-bold flex items-center gap-2"><Trophy size={15} className="text-[#f3d37a]" /> Top tasks</h3>
              <p className="text-[11px] text-zinc-500 mb-3">Most completions in this period</p>
              {data.topTasks.length === 0 && <p className="text-xs text-zinc-500">No completions yet in this period.</p>}
              <div className="space-y-3">
                {data.topTasks.map((t, i) => (
                  <div key={t.id}>
                    <div className="flex items-center gap-2.5">
                      <span className="text-xs font-bold text-zinc-500 w-4">{i + 1}</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold truncate">{t.title}</p>
                        <p className="text-[11px] text-zinc-500">{t.platform} · {money(t.reward)} reward</p>
                      </div>
                      <span className="text-sm font-bold">{fmt(t.completions)}</span>
                    </div>
                    <div className="h-1 rounded bg-white/5 mt-1.5 ml-6">
                      <div className="h-full rounded bg-[#3ea6ff]" style={{ width: `${(t.completions / maxTask) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Top users */}
            <div className="rounded-2xl bg-[#1f1f1f] border border-white/5 p-4">
              <h3 className="text-sm font-bold flex items-center gap-2"><Users size={15} className="text-emerald-400" /> Top users</h3>
              <p className="text-[11px] text-zinc-500 mb-3">Most completions in this period</p>
              {data.topUsers.length === 0 && <p className="text-xs text-zinc-500">No completions yet in this period.</p>}
              <div className="space-y-3">
                {data.topUsers.map((u) => (
                  <div key={u.id} className="flex items-center gap-2.5">
                    <Avatar name={u.displayName} url={u.avatarUrl} />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold truncate">{u.displayName}</p>
                      <p className="text-[11px] text-zinc-500 truncate">
                        {u.telegramUsername ? `@${u.telegramUsername} · ` : ''}Honor {u.honorScore} · {money(u.totalEarnings)} earned
                      </p>
                    </div>
                    <span className="text-sm font-bold">{fmt(u.completions)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-3">
            {/* Referrals */}
            <div className="rounded-2xl bg-[#1f1f1f] border border-white/5 p-4">
              <h3 className="text-sm font-bold flex items-center gap-2"><Share2 size={15} className="text-[#f3d37a]" /> Referral stats</h3>
              <div className="grid grid-cols-3 gap-2 mt-3 text-center">
                <div className="rounded-xl bg-white/5 py-2.5">
                  <p className="text-lg font-bold">{fmt(data.referralStats.total)}</p>
                  <p className="text-[10px] text-zinc-500">Total</p>
                </div>
                <div className="rounded-xl bg-white/5 py-2.5">
                  <p className="text-lg font-bold">{fmt(data.referralStats.qualified)}</p>
                  <p className="text-[10px] text-zinc-500">Qualified</p>
                </div>
                <div className="rounded-xl bg-white/5 py-2.5">
                  <p className="text-lg font-bold">{money(data.referralStats.rewards)}</p>
                  <p className="text-[10px] text-zinc-500">Rewards</p>
                </div>
              </div>
              <div className="space-y-2.5 mt-3">
                {data.referralStats.topReferrers.map((r) => (
                  <div key={r.id} className="flex items-center gap-2.5">
                    <Avatar name={r.displayName} url={r.avatarUrl} />
                    <p className="flex-1 min-w-0 text-xs font-semibold truncate">
                      {r.displayName}
                      {r.telegramUsername && <span className="text-zinc-500 font-normal"> @{r.telegramUsername}</span>}
                    </p>
                    <span className="text-sm font-bold">{fmt(r.referralCount)}</span>
                  </div>
                ))}
                {data.referralStats.topReferrers.length === 0 && (
                  <p className="text-xs text-zinc-500">No referrals in this period yet.</p>
                )}
              </div>
            </div>

            {/* Platform breakdown, like traffic sources */}
            <div className="rounded-2xl bg-[#1f1f1f] border border-white/5 p-4">
              <h3 className="text-sm font-bold">Completions by platform</h3>
              <p className="text-[11px] text-zinc-500 mb-3">Where completions come from</p>
              {data.platformBreakdown.length === 0 && <p className="text-xs text-zinc-500">No completions yet in this period.</p>}
              <div className="space-y-3">
                {data.platformBreakdown.map((p) => (
                  <div key={p.platform}>
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold">{p.platform}</span>
                      <span className="text-zinc-400">{fmt(p.completions)}</span>
                    </div>
                    <div className="h-1.5 rounded bg-white/5 mt-1">
                      <div className="h-full rounded bg-gradient-to-r from-red-500 to-[#f3d37a]" style={{ width: `${(p.completions / maxPlatform) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2 mt-4 text-center">
                <div className="rounded-xl bg-white/5 py-2.5">
                  <p className="text-base font-bold">{money(data.totals.pendingDeposits)}</p>
                  <p className="text-[10px] text-zinc-500">Pending deposits</p>
                </div>
                <div className="rounded-xl bg-white/5 py-2.5">
                  <p className="text-base font-bold">{money(data.totals.pendingWithdrawals)}</p>
                  <p className="text-[10px] text-zinc-500">Pending withdrawals</p>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
