import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Activity,
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  Filter,
  Layers,
  Repeat,
  DollarSign,
  ListTodo,
  RefreshCw,
  Share2,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react';
import { authFetch } from '../lib/supabase';

type MetricKey = 'newUsers' | 'completions' | 'totalDeposit' | 'revenue' | 'cumulativeUsers';

interface AnalyticsData {
  days: number;
  totals: Record<string, number>;
  period: Record<string, number>;
  previous: Record<string, number>;
  deltaPct: Record<string, number>;
  series: Array<{ date: string; newUsers: number; completions: number; totalDeposit: number; revenue: number; cumulativeUsers: number }>;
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
  today: {
    newUsers: number; completions: number; submissions: number; activeUsers: number;
    totalDeposit: number; revenue: number; payouts: number; referrals: number; pendingReview: number;
    deltaPct: Record<string, number>;
  };
  funnel: { joined: number; didTask: number; deposited: number; withdrew: number };
  peakHours: Array<{ hour: number; completions: number }>;
  topCategories: Array<{ category: string; completions: number }>;
  retention: { cohort: number; returned: number; rate: number; periodRate: number };
  generatedAt: string;
}

const PERIODS = [
  { days: 7, label: 'Last 7 days' },
  { days: 28, label: 'Last 28 days' },
  { days: 90, label: 'Last 90 days' },
];

const METRICS: Array<{ key: MetricKey; label: string; color: string; money?: boolean }> = [
  { key: 'newUsers', label: 'New users', color: '#3ea6ff' },
  { key: 'completions', label: 'Completions', color: '#2ba640' },
  { key: 'totalDeposit', label: 'Total Deposit', color: '#38bdf8', money: true },
  { key: 'revenue', label: 'Revenue (fee)', color: '#f3d37a', money: true },
  { key: 'cumulativeUsers', label: 'Total growth', color: '#c084fc' },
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

function CountUp({ value, moneyFmt }: { value: number; moneyFmt?: boolean }) {
  const [shown, setShown] = useState(0);
  const ref = useRef<number>(0);
  useEffect(() => {
    const from = ref.current;
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min((t - t0) / 700, 1);
      const v = from + (value - from) * (1 - Math.pow(1 - k, 3));
      ref.current = v;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{moneyFmt ? money(shown) : fmt(shown)}</>;
}

function AnimBar({ pct, className }: { pct: number; className: string }) {
  const [w, setW] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() => setW(Math.max(0, Math.min(pct, 100))));
    return () => cancelAnimationFrame(id);
  }, [pct]);
  return <div className={`h-full rounded transition-all duration-700 ease-out ${className}`} style={{ width: `${w}%` }} />;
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
      <path key={metric} d={line} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" pathLength={1} strokeDasharray={1} className="analytics-draw" />
      <circle cx={last[0]} cy={last[1]} r="4" fill={color} stroke="#0f0f0f" strokeWidth="2" />
      <text x={PAD} y={H - 4} fill="#aaa" fontSize="9">{shortDate(data[0].date)}</text>
      <text x={W / 2} y={H - 4} fill="#aaa" fontSize="9" textAnchor="middle">
        {shortDate(data[Math.floor(data.length / 2)].date)}
      </text>
      <text x={W - PAD} y={H - 4} fill="#aaa" fontSize="9" textAnchor="end">{shortDate(data[data.length - 1].date)}</text>
      <text x={W - PAD} y={12} fill="#aaa" fontSize="9" textAnchor="end">Peak {metric === 'revenue' || metric === 'totalDeposit' ? money(max) : fmt(max)}</text>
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
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const load = async (d: number) => {
    setLoading(true);
    setError('');
    try {
      const res = await authFetch(`/api/admin/analytics?days=${d}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load analytics.');
      setData(json);
      setUpdatedAt(new Date());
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

  // Realtime: auto-refresh every 60s
  useEffect(() => {
    if (!autoRefresh) return;
    const id = setInterval(() => load(days), 60000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRefresh, days]);

  const exportCsv = () => {
    if (!data) return;
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [
      ['Telegram bot analytics', `${days} days`, new Date().toISOString()].map(esc).join(','),
      '',
      'date,new_users,completions,total_deposit_usd,revenue_fee_usd,cumulative_users',
      ...data.series.map((r) => [r.date, r.newUsers, r.completions, r.totalDeposit, r.revenue, r.cumulativeUsers].join(',')),
      '',
      'metric,value',
      ...Object.entries(data.totals).map(([k, v]) => `${k},${v}`),
      `today_new_users,${data.today.newUsers}`,
      `today_active_users,${data.today.activeUsers}`,
      `today_completions,${data.today.completions}`,
      `funnel_joined,${data.funnel.joined}`,
      `funnel_did_task,${data.funnel.didTask}`,
      `funnel_withdrew,${data.funnel.withdrew}`,
      `retention_rate_pct,${data.retention.rate}`,
      '',
      'top_task,platform,completions',
      ...data.topTasks.map((t) => [esc(t.title), esc(t.platform), t.completions].join(',')),
      '',
      'hour_dhaka,completions',
      ...data.peakHours.map((h) => `${h.hour},${h.completions}`),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sl-analytics-${days}d.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const cards = useMemo(() => {
    if (!data) return [];
    const t = data.totals;
    const p = data.period;
    const d = data.deltaPct;
    return [
      { label: 'Total users', value: fmt(t.totalUsers), sub: `+${fmt(p.newUsers)} new`, delta: d.newUsers, icon: Users },
      { label: 'Active tasks', value: fmt(t.activeTasks), sub: `${fmt(t.totalTasks)} total tasks`, delta: undefined as number | undefined, icon: ListTodo },
      { label: 'Completions', value: fmt(p.completions), sub: `${fmt(t.approvedCompletions)} all time`, delta: d.completions, icon: CheckCircle2 },
      { label: 'Total Deposit', value: money(p.totalDeposit), sub: `${money(t.totalDeposit)} all time`, delta: d.totalDeposit, icon: Wallet },
      { label: 'Revenue (fee cut)', value: money(p.revenue), sub: `${money(t.revenue)} all time · job fee + withdraw fee`, delta: d.revenue, icon: DollarSign },
      { label: 'Payouts', value: money(p.payouts), sub: `${money(t.payouts)} all time`, delta: d.payouts, icon: Wallet },
      { label: 'Referrals', value: fmt(p.referrals), sub: `${fmt(data.referralStats.total)} all time`, delta: d.referrals, icon: Share2 },
    ];
  }, [data]);

  const metricTotal = data ? (metric === 'cumulativeUsers' ? data.series[data.series.length - 1].cumulativeUsers : data.period[metric]) : 0;
  const metricMeta = METRICS.find((m) => m.key === metric)!;
  const maxPlatform = Math.max(...(data?.platformBreakdown.map((p) => p.completions) || [1]), 1);
  const maxTask = Math.max(...(data?.topTasks.map((t) => t.completions) || [1]), 1);

  return (
    <div className="rounded-3xl bg-gradient-to-b from-[#141414] to-[#0f0f0f] border border-white/10 p-4 sm:p-5 space-y-5 text-white shadow-2xl">
      <style>{`@keyframes analyticsDraw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}.analytics-draw{animation:analyticsDraw .9s ease-out}@keyframes analyticsFade{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}.analytics-fade{animation:analyticsFade .5s ease-out both}`}</style>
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
            {data ? ` · ${fmt(data.totals.activeUsers)} active users` : ''}{updatedAt ? ` · updated ${updatedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border text-[11px] font-bold ${autoRefresh ? 'bg-red-600/20 border-red-500/50 text-red-200' : 'bg-white/5 border-white/10 text-zinc-400'}`}
            aria-label="Toggle live auto refresh"
          >
            <span className={`w-2 h-2 rounded-full bg-red-500 ${autoRefresh ? 'animate-pulse' : 'opacity-40'}`} />
            LIVE
          </button>
          <button
            type="button"
            onClick={exportCsv}
            disabled={!data}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/5 border border-white/10 text-zinc-200 text-[11px] font-bold disabled:opacity-40 active:scale-95 transition-transform"
            aria-label="Export analytics CSV"
          >
            <Download size={13} /> CSV
          </button>
          <button
            type="button"
            onClick={() => load(days)}
            className="p-2 rounded-full bg-white/5 border border-white/10 text-zinc-300 active:scale-95 transition-transform"
            aria-label="Refresh analytics"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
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
          {/* Realtime today */}
          <div className="analytics-fade rounded-2xl bg-gradient-to-br from-red-950/60 via-[#1f1f1f] to-[#1f1f1f] border border-red-500/25 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" /> Today · realtime
              </h3>
              <span className="text-[10px] text-zinc-500">Asia/Dhaka · vs yesterday</span>
            </div>
            <div className="grid grid-cols-3 gap-2 mt-3 text-center">
              {[
                { label: 'Active users', value: data.today.activeUsers, delta: data.today.deltaPct.activeUsers },
                { label: 'New users', value: data.today.newUsers, delta: data.today.deltaPct.newUsers },
                { label: 'Completions', value: data.today.completions, delta: data.today.deltaPct.completions },
              ].map((t) => (
                <div key={t.label} className="rounded-xl bg-black/30 py-2.5 px-1">
                  <p className="text-xl font-extrabold"><CountUp value={t.value} /></p>
                  <p className="text-[10px] text-zinc-400">{t.label}</p>
                  <Delta value={t.delta} />
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3 text-[11px] text-zinc-400">
              <span>Submissions <b className="text-white">{fmt(data.today.submissions)}</b></span>
              <span>Total Deposit <b className="text-sky-300">{money(data.today.totalDeposit)}</b></span>
              <span>Revenue (fee) <b className="text-[#f3d37a]">{money(data.today.revenue)}</b></span>
              <span>Payouts <b className="text-white">{money(data.today.payouts)}</b></span>
              <span>Referrals <b className="text-white">{fmt(data.today.referrals)}</b></span>
              <span>Pending review <b className="text-amber-300">{fmt(data.today.pendingReview)}</b></span>
            </div>
          </div>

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
              <CountUp value={metricTotal} moneyFmt={metricMeta.money} />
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
            {/* Conversion funnel */}
            <div className="analytics-fade rounded-2xl bg-[#1f1f1f] border border-white/5 p-4">
              <h3 className="text-sm font-bold flex items-center gap-2"><Filter size={15} className="text-[#3ea6ff]" /> Conversion funnel</h3>
              <p className="text-[11px] text-zinc-500 mb-3">Users who joined in this period</p>
              {[
                { label: 'Joined', value: data.funnel.joined, color: 'bg-[#3ea6ff]' },
                { label: 'Did a task', value: data.funnel.didTask, color: 'bg-emerald-500' },
                { label: 'Deposited', value: data.funnel.deposited, color: 'bg-[#f3d37a]' },
                { label: 'Withdrew', value: data.funnel.withdrew, color: 'bg-purple-400' },
              ].map((f) => (
                <div key={f.label} className="mb-2.5">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold">{f.label}</span>
                    <span className="text-zinc-400">
                      <b className="text-white">{fmt(f.value)}</b>
                      {data.funnel.joined > 0 && ` · ${Math.round((f.value / data.funnel.joined) * 1000) / 10}%`}
                    </span>
                  </div>
                  <div className="h-2.5 rounded bg-white/5 mt-1 overflow-hidden">
                    <AnimBar pct={data.funnel.joined ? (f.value / data.funnel.joined) * 100 : 0} className={f.color} />
                  </div>
                </div>
              ))}
              <div className="rounded-xl bg-white/5 p-3 mt-3 flex items-center gap-3">
                <Repeat size={18} className="text-emerald-400 shrink-0" />
                <div>
                  <p className="text-sm font-bold">Retention {data.retention.rate}%</p>
                  <p className="text-[11px] text-zinc-500">
                    {fmt(data.retention.returned)} of {fmt(data.retention.cohort)} older users active in last 7 days · period {data.retention.periodRate}%
                  </p>
                </div>
              </div>
            </div>

            {/* Peak hours */}
            <div className="analytics-fade rounded-2xl bg-[#1f1f1f] border border-white/5 p-4">
              <h3 className="text-sm font-bold flex items-center gap-2"><Clock size={15} className="text-[#f3d37a]" /> Peak hours</h3>
              <p className="text-[11px] text-zinc-500 mb-3">Completions by hour · Asia/Dhaka</p>
              <div className="flex items-end gap-[2px] h-24" role="img" aria-label="Peak hour chart">
                {data.peakHours.map((h) => {
                  const maxH = Math.max(...data.peakHours.map((x) => x.completions), 1);
                  const peak = h.completions === maxH && maxH > 0;
                  return (
                    <div key={h.hour} className="flex-1 flex flex-col items-center justify-end h-full" title={`${h.hour}:00 — ${h.completions}`}>
                      <div
                        className={`w-full rounded-t min-h-[3px] transition-all duration-700 ${peak ? 'bg-gradient-to-t from-red-600 to-[#f3d37a]' : 'bg-gradient-to-t from-zinc-700 to-zinc-400'}`}
                        style={{ height: `${Math.max((h.completions / maxH) * 100, 3)}%` }}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="flex justify-between text-[10px] text-zinc-500 mt-1.5">
                <span>12 AM</span><span>6 AM</span><span>12 PM</span><span>6 PM</span><span>11 PM</span>
              </div>
              {(() => {
                const best = data.peakHours.reduce((a, b) => (b.completions > a.completions ? b : a), data.peakHours[0]);
                return best && best.completions > 0 ? (
                  <p className="text-[11px] text-zinc-400 mt-2">
                    <Activity size={12} className="inline text-red-400" /> Busiest: <b className="text-white">{best.hour}:00–{best.hour + 1}:00</b> · {fmt(best.completions)} completions
                  </p>
                ) : <p className="text-[11px] text-zinc-500 mt-2">No completions yet in this period.</p>;
              })()}
              <h4 className="text-xs font-bold mt-4 flex items-center gap-1.5"><Layers size={13} className="text-purple-300" /> Top categories</h4>
              <div className="space-y-2 mt-2">
                {data.topCategories.map((c) => (
                  <div key={c.category}>
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold truncate">{c.category}</span>
                      <span className="text-zinc-400">{fmt(c.completions)}</span>
                    </div>
                    <div className="h-1.5 rounded bg-white/5 mt-1 overflow-hidden">
                      <AnimBar pct={(c.completions / Math.max(...data.topCategories.map((x) => x.completions), 1)) * 100} className="bg-gradient-to-r from-purple-500 to-[#3ea6ff]" />
                    </div>
                  </div>
                ))}
                {data.topCategories.length === 0 && <p className="text-xs text-zinc-500">No category data yet.</p>}
              </div>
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
