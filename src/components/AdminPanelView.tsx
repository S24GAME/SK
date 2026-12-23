import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Check,
  Copy,
  ExternalLink,
  FolderKanban,
  Loader2,
  Plus,
  RotateCcw,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/supabase';
import { AdminAnalytics } from './AdminAnalytics';
import { ROLES } from '../lib/rbac';
import {
  SOCIAL_TASK_TYPES_BY_PLATFORM,
  SUPPORTED_PLATFORMS,
  USD_REWARD_PRESETS,
  extractTargetHandle,
  safeHref,
  type BannerItem,
  type OfficialLink,
  type PaymentMethod,
  type SocialCategoryItem,
  type TaskItem,
  type UserProfile,
} from '../types';
import { MediaAttachment } from './VideoAttachment';

interface AdminPanelViewProps {
  currentUser: UserProfile;
  onRefreshBootstrap: () => void;
}

type AdminSection =
  | 'overview'
  | 'reports'
  | 'users'
  | 'tasks'
  | 'categories'
  | 'queue'
  | 'deposits'
  | 'withdrawals'
  | 'referrals'
  | 'support'
  | 'links'
  | 'payments'
  | 'banners'
  | 'audit'
  | 'settings';

export function AdminPanelView({ currentUser, onRefreshBootstrap }: AdminPanelViewProps) {
  const [section, setSection] = useState<AdminSection>('overview');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const copyText = async (id: number, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedId(id);
    setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1800);
  };

  // Overview
  const [metrics, setMetrics] = useState<Record<string, number>>({});
  const [recentAudit, setRecentAudit] = useState<
    Array<{
      id: number;
      actorEmail: string;
      actorRole: string;
      action: string;
      targetType: string;
      targetId: string;
      createdAt: string;
    }>
  >([]);

  // Collections
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [tasksList, setTasksList] = useState<TaskItem[]>([]);
  const [queueList, setQueueList] = useState<
    Array<{
      submission: {
        id: number;
        status: string;
        aiVerdict: string;
        aiConfidence: number;
        aiReason: string;
        proofText: string;
        proofUrl: string;
        proofMediaUrl: string;
        proofMediaMime?: string;
      };
      taskTitle: string;
      taskPlatform: string;
      taskReward: number;
      userName: string;
      userHonorScore: number;
    }>
  >([]);
  const [depositsList, setDepositsList] = useState<
    Array<{
      deposit: {
        id: number;
        methodName: string;
        amount: number;
        transactionId: string;
        proofUrl: string;
        status: string;
      };
      userName: string;
      userEmail: string;
    }>
  >([]);
  const [withdrawalsList, setWithdrawalsList] = useState<
    Array<{
      withdrawal: {
        id: number;
        methodName: string;
        amount: number;
        netAmount: number;
        destinationAddress: string;
        status: string;
      };
      userName: string;
      userHonorScore: number;
    }>
  >([]);
  const [referralsList, setReferralsList] = useState<
    Array<{
      referral: { id: number; referralCode: string; status: string; rewardAmount: number };
      referredName: string;
      referredEmail: string;
    }>
  >([]);
  const [ticketsList, setTicketsList] = useState<
    Array<{
      ticket: { id: number; subject: string; category: string; status: string };
      messages?: Array<{ id: number; message: string; senderRole: string; attachmentUrl?: string; attachmentMime?: string; createdAt: string }>;
      userName: string;
    }>
  >([]);
  const [linksList, setLinksList] = useState<OfficialLink[]>([]);
  const [methodsList, setMethodsList] = useState<PaymentMethod[]>([]);
  const [bannersList, setBannersList] = useState<BannerItem[]>([]);
  const [settings, setSettings] = useState<Record<string, unknown>>({});
  const [categoriesList, setCategoriesList] = useState<SocialCategoryItem[]>([]);
  const [reportsData, setReportsData] = useState<{
    financials: {
      totalUserWalletsUsd: number;
      totalEscrowUsd: number;
      totalPaidOutUsd: number;
      pendingDepositsUsd: number;
      pendingWithdrawalsUsd: number;
    };
    submissionsSummary: {
      total: number;
      approved: number;
      needsReview: number;
      rejected: number;
    };
    platformBreakdown: Array<{
      platform: string;
      taskCount: number;
      openSlots: number;
      avgRewardUsd: number;
    }>;
    fraudAlerts: {
      suspiciousUsers: UserProfile[];
      flaggedSubmissions: Array<{
        submission: {
          id: number;
          status: string;
          aiVerdict: string;
          aiConfidence: number;
          aiReason: string;
        };
        userName: string;
        userEmail: string;
        taskTitle: string;
        taskPlatform: string;
      }>;
    };
  } | null>(null);

  // Interactive Forms
  const [scoreReason, setScoreReason] = useState('Manual quality review adjustment');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDesc, setNewTaskDesc] = useState('');
  const [newTaskPlatform, setNewTaskPlatform] = useState<string>('TikTok');
  const [newTaskType, setNewTaskType] = useState<string>('Follow');
  const [newTaskHandle, setNewTaskHandle] = useState('');
  const [newTaskCategory, setNewTaskCategory] = useState('Social Growth');
  const [newTaskReward, setNewTaskReward] = useState('0.10');
  const [newTaskUrl, setNewTaskUrl] = useState('https://www.tiktok.com/@');
  const [newTaskSlots, setNewTaskSlots] = useState('100');
  const [taskFilter, setTaskFilter] = useState<
    'all' | 'pending_approval' | 'active' | 'paused' | 'rejected' | 'user_jobs'
  >('all');
  const [rewardEditMap, setRewardEditMap] = useState<Record<number, string>>({});
  const [bulkText, setBulkText] = useState('');
  const [bulkRows, setBulkRows] = useState<Array<Record<string, string>>>([]);
  const [bulkResult, setBulkResult] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiCount, setAiCount] = useState('10');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiResult, setAiResult] = useState('');

  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');

  const [newLinkLabel, setNewLinkLabel] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('https://');
  const [newLinkCategory, setNewLinkCategory] = useState('official');

  const [newPmName, setNewPmName] = useState('');
  const [newPmType, setNewPmType] = useState('crypto');
  const [newPmAddress, setNewPmAddress] = useState('');
  const [newPmQr, setNewPmQr] = useState('');
  const [editingPmId, setEditingPmId] = useState<number | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmDeletePmId, setConfirmDeletePmId] = useState<number | null>(null);
  const [pmFeedback, setPmFeedback] = useState<{ id: number | null; ok: boolean; msg: string } | null>(null);
  const [settingsFeedback, setSettingsFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const [notifTitle, setNotifTitle] = useState('');
  const [notifBody, setNotifBody] = useState('');
  const [bannerTitle, setBannerTitle] = useState('');
  const [bannerSubtitle, setBannerSubtitle] = useState('');

  const [ticketReplyMap, setTicketReplyMap] = useState<Record<number, string>>({});


  const parseBulkText = (text: string): Array<Record<string, string>> => {
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) return [];
    const split = (line: string) =>
      line.includes('\t') ? line.split('\t') : line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((c) => c.replace(/^"|"$/g, '').trim());
    const first = split(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z]/g, ''));
    const known = ['platform','tasktype','type','category','handle','username','title','targeturl','url','link','reward','slots','totalslots','description'];
    const hasHeader = first.some((h) => known.includes(h));
    const headers = hasHeader ? first : ['platform','tasktype','handle','targeturl','reward','slots'];
    const body = hasHeader ? lines.slice(1) : lines;
    return body.map((line) => {
      const cells = split(line);
      // A bare link per line: use current platform/type defaults.
      if (cells.length === 1 && /^https?:\/\//i.test(cells[0])) {
        return { targeturl: cells[0] };
      }
      const row: Record<string, string> = {};
      headers.forEach((h, i) => { if (cells[i] !== undefined) row[h] = cells[i].trim(); });
      return row;
    }).filter((r) => Object.values(r).some(Boolean));
  };

  const normalizeBulkRow = (r: Record<string, string>) => ({
    platform: r.platform || newTaskPlatform,
    taskType: r.tasktype || r.type || newTaskType,
    category: r.category || newTaskCategory,
    targetHandle: r.handle || r.username || r.targethandle || '',
    title: r.title || '',
    targetUrl: r.targeturl || r.url || r.link || '',
    reward: r.reward || newTaskReward,
    totalSlots: r.slots || r.totalslots || newTaskSlots,
    description: r.description || '',
  });

  const handleBulkFile = async (file: File) => {
    setBulkResult('');
    try {
      if (/\.xlsx?$/i.test(file.name)) {
        const XLSX = await import('xlsx');
        const wb = XLSX.read(await file.arrayBuffer());
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const csv = XLSX.utils.sheet_to_csv(sheet);
        setBulkText(csv);
        setBulkRows(parseBulkText(csv));
      } else {
        const text = await file.text();
        setBulkText(text);
        setBulkRows(parseBulkText(text));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'File read failed. Use .xlsx, .xls or .csv');
    }
  };

  const downloadBulkTemplate = () => {
    const csv = [
      'platform,taskType,category,handle,targetUrl,reward,slots,title,description',
      'TikTok,Follow,Social Growth,@example1,https://www.tiktok.com/@example1,0.10,100,,',
      'TikTok,Like,Social Growth,@example2,https://www.tiktok.com/@example2/video/123,0.05,200,,',
    ].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'sl-bulk-tasks-template.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const runBulkImport = async () => {
    const rows = bulkRows.map(normalizeBulkRow);
    const valid = rows.filter((r) => /^https?:\/\//i.test(r.targetUrl));
    if (valid.length === 0) { setError('No valid rows: each row needs a targetUrl link.'); return; }
    setBulkBusy(true); setBulkResult(''); setError('');
    try {
      const res = await authFetch('/api/admin/tasks/bulk', {
        method: 'POST',
        body: JSON.stringify({ defaults: {}, rows: valid }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Bulk import failed.');
      setBulkResult(`✅ Imported ${data.created} tasks · skipped ${data.skipped + (rows.length - valid.length)} rows`);
      setBulkRows([]); setBulkText('');
      await loadSection('tasks');
      onRefreshBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk import failed.');
    } finally { setBulkBusy(false); }
  };

  const loadSection = async (sec: AdminSection) => {
    setError('');
    try {
      if (sec === 'overview') {
        const res = await authFetch('/api/admin/overview');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setMetrics(data.metrics || {});
        setRecentAudit(data.recentAudit || []);
      } else if (sec === 'reports') {
        const res = await authFetch('/api/admin/reports');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setReportsData(data);
      } else if (sec === 'users') {
        const res = await authFetch('/api/admin/users');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setUsersList(data.users || []);
      } else if (sec === 'tasks') {
        const [tasksRes, catsRes] = await Promise.all([
          authFetch('/api/admin/tasks'),
          authFetch('/api/admin/categories'),
        ]);
        const tasksData = await tasksRes.json();
        if (!tasksRes.ok) throw new Error(tasksData.error);
        setTasksList(tasksData.tasks || []);
        if (catsRes.ok) {
          const catsData = await catsRes.json();
          setCategoriesList(catsData.categories || []);
        }
      } else if (sec === 'categories') {
        const res = await authFetch('/api/admin/categories');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setCategoriesList(data.categories || []);
      } else if (sec === 'queue') {
        const res = await authFetch('/api/admin/submissions');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setQueueList(data.submissions || []);
      } else if (sec === 'deposits') {
        const res = await authFetch('/api/admin/deposits');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setDepositsList(data.deposits || []);
      } else if (sec === 'withdrawals') {
        const res = await authFetch('/api/admin/withdrawals');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setWithdrawalsList(data.withdrawals || []);
      } else if (sec === 'referrals') {
        const res = await authFetch('/api/admin/referrals');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setReferralsList(data.referrals || []);
      } else if (sec === 'support') {
        const res = await authFetch('/api/admin/tickets');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setTicketsList(data.tickets || []);
      } else if (sec === 'links') {
        const res = await authFetch('/api/admin/official-links');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setLinksList(data.links || []);
      } else if (sec === 'payments') {
        const res = await authFetch('/api/admin/payment-methods');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setMethodsList(data.paymentMethods || []);
      } else if (sec === 'banners') {
        const res = await authFetch('/api/admin/banners');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setBannersList(data.banners || []);
      } else if (sec === 'audit') {
        const res = await authFetch('/api/admin/audit-logs');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setRecentAudit(data.logs || []);
      } else if (sec === 'settings') {
        const res = await authFetch('/api/admin/settings');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setSettings(data.settings || {});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Access denied or load failed.');
    }
  };

  useEffect(() => {
    loadSection(section);
  }, [section]);

  const adminMutation = async (url: string, method: string, body?: unknown, msg?: string) => {
    setError('');
    setNotice('');
    try {
      const res = await authFetch(url, {
        method,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Operation failed.');
        return false;
      }
      if (msg) setNotice(msg);
      await loadSection(section);
      onRefreshBootstrap();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operation failed.');
      return false;
    }
  };

  // Payment method Delete: the browser confirm dialog does not work inside
  // the Telegram Mini App webview (no dialog appears), so use inline two-tap confirm.
  const handleDeletePaymentMethod = async (m: PaymentMethod) => {
    if (busyKey) return;
    setBusyKey(`pm-delete-${m.id}`);
    setPmFeedback(null);
    try {
      const ok = await adminMutation(
        `/api/admin/payment-methods/${m.id}`,
        'DELETE',
        undefined,
        `${m.name} deleted`,
      );
      if (ok) {
        setMethodsList((list) => list.filter((x) => x.id !== m.id));
        setConfirmDeletePmId(null);
        if (editingPmId === m.id) setEditingPmId(null);
        setPmFeedback({ id: null, ok: true, msg: `${m.name} deleted — deposit/withdraw theke chole geche.` });
      } else {
        setPmFeedback({ id: m.id, ok: false, msg: `${m.name} delete hoy nai. Uporer error ta dekho, abar try koro.` });
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleSavePaymentMethod = async (m: PaymentMethod) => {
    if (busyKey) return;
    setBusyKey(`pm-save-${m.id}`);
    setPmFeedback(null);
    try {
      const ok = await adminMutation(
        `/api/admin/payment-methods/${m.id}`,
        'PATCH',
        {
          name: m.name,
          type: m.type,
          accountAddress: m.accountAddress,
          accountName: m.accountName,
          qrCodeUrl: m.qrCodeUrl,
          instructions: m.instructions,
          supportsDeposit: m.supportsDeposit,
          supportsWithdraw: m.supportsWithdraw,
          isEnabled: m.isEnabled,
          minDeposit: m.minDeposit,
          minWithdraw: m.minWithdraw,
          feePercent: m.feePercent,
        },
        `${m.name} saved live!`,
      );
      setPmFeedback(
        ok
          ? { id: m.id, ok: true, msg: `${m.name} saved live!` }
          : { id: m.id, ok: false, msg: `${m.name} save hoy nai. Uporer error ta dekho, abar try koro.` },
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveSettings = async () => {
    if (busyKey) return;
    setBusyKey('settings-save');
    setSettingsFeedback(null);
    try {
      const ok = await adminMutation('/api/admin/settings', 'PATCH', settings, 'All settings saved & applied!');
      setSettingsFeedback(
        ok
          ? { ok: true, msg: 'All settings saved & applied live!' }
          : { ok: false, msg: 'Settings save hoy nai. Uporer error ta dekho, abar try koro.' },
      );
    } finally {
      setBusyKey(null);
    }
  };

  const navItems: Array<{ id: AdminSection; label: string }> = [
    { id: 'overview', label: 'Analytics' },
    { id: 'reports', label: 'Reports & Fraud' },
    { id: 'users', label: 'Users & Scores' },
    { id: 'tasks', label: 'Tasks & Jobs' },
    { id: 'categories', label: 'Categories' },
    { id: 'queue', label: 'AI Review Queue' },
    { id: 'deposits', label: 'Deposits' },
    { id: 'withdrawals', label: 'Withdrawals' },
    { id: 'referrals', label: 'Referrals' },
    { id: 'support', label: 'Support Desk' },
    { id: 'links', label: 'Official Links' },
    { id: 'payments', label: 'Payment Methods' },
    { id: 'banners', label: 'Banners & Alerts' },
    { id: 'audit', label: 'Audit Logs' },
    { id: 'settings', label: 'Settings' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Shield size={20} className="text-[#F3D37A]" />
            <h1 className="text-2xl font-bold text-white">Admin Control Center</h1>
          </div>
          <p className="text-xs text-emerald-300/75">
            Signed in as <strong className="text-[#F3D37A]">{currentUser.role}</strong> · All
            mutations are server-verified and logged.
          </p>
        </div>
      </div>

      {/* Admin Navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSection(item.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 ${
              section === item.id
                ? 'border-[#D4AF37] bg-[#D4AF37] text-[#06130E]'
                : 'border-emerald-500/20 bg-[#0B1F17] text-emerald-100 hover:border-emerald-400/40'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="p-3.5 rounded-xl border border-red-400/35 bg-red-950/40 text-red-200 text-xs flex items-center gap-2">
          <AlertTriangle size={16} />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="p-3.5 rounded-xl border border-emerald-400/35 bg-emerald-950/40 text-emerald-200 text-xs">
          {notice}
        </div>
      )}

      {/* Overview — YouTube Studio-style analytics */}
      {section === 'overview' && (
        <div className="space-y-6">
          <AdminAnalytics />

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Pending AI Reviews', value: metrics['pendingReviews'] ?? 0 },
              { label: 'Pending Deposits', value: metrics['pendingDeposits'] ?? 0 },
              { label: 'Pending Withdrawals', value: metrics['pendingWithdrawals'] ?? 0 },
              { label: 'Open Tickets', value: metrics['openTickets'] ?? 0 },
            ].map((k) => (
              <div key={k.label} className="glass-panel rounded-xl p-4">
                <p className="text-[11px] text-emerald-300/75">{k.label}</p>
                <p className="font-mono-num text-xl font-bold text-white mt-1">{k.value}</p>
              </div>
            ))}
          </div>

          <div className="glass-panel rounded-2xl p-5 space-y-3">
            <h2 className="text-sm font-bold text-white">Recent Audit Activity</h2>
            <div className="divide-y divide-emerald-500/10 text-xs">
              {recentAudit.slice(0, 10).map((log) => (
                <div key={log.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <span className="font-semibold text-[#F3D37A]">{log.action}</span> ·{' '}
                    <span className="text-emerald-100">
                      {log.targetType} #{log.targetId}
                    </span>{' '}
                    <span className="text-emerald-300/70">by {log.actorEmail || log.actorRole}</span>
                  </div>
                  <span className="font-mono-num text-emerald-300/60 shrink-0">
                    {new Date(log.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Users, Roles & Honor Score Manager */}
      {section === 'users' && (
        <div className="space-y-4">
          <div className="glass-panel rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center gap-3">
            <label className="text-xs font-semibold text-[#F3D37A] shrink-0">
              Score Adjustment Reason:
            </label>
            <input
              type="text"
              value={scoreReason}
              onChange={(e) => setScoreReason(e.target.value)}
              className="flex-1 min-h-[38px] px-3 rounded-lg bg-[#06130E] border border-emerald-500/20 text-xs text-white"
            />
          </div>

          <div className="space-y-3">
            {usersList.map((u) => (
              <div key={u.id} className="glass-panel rounded-2xl p-4 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-white">
                      {u.displayName}{' '}
                      <span className="text-xs text-emerald-300/75 font-normal">
                        ({u.email || u.telegramUsername || u.uid})
                      </span>
                    </p>
                    <p className="text-xs text-emerald-300/80 font-mono-num mt-0.5">
                      Balance: ${Number(u.walletBalance).toFixed(2)} · Honor: {u.honorScore} ·
                      {u.isSuspended ? 'SUSPENDED' : 'Active'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={u.role}
                      onChange={(e) =>
                        adminMutation(
                          `/api/admin/users/${u.id}/role`,
                          'PATCH',
                          { role: e.target.value },
                          `Updated role for ${u.displayName}`,
                        )
                      }
                      className="min-h-[36px] px-2.5 rounded-lg bg-[#06130E] border border-emerald-500/25 text-xs text-white"
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() =>
                        adminMutation(
                          `/api/admin/users/${u.id}/score`,
                          'POST',
                          { scoreType: 'honor', delta: 10, reason: scoreReason },
                          'Honor +10 applied',
                        )
                      }
                      className="min-h-[36px] px-2.5 rounded-lg border border-emerald-400/30 text-xs text-emerald-300"
                    >
                      Honor +10
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        adminMutation(
                          `/api/admin/users/${u.id}/score`,
                          'POST',
                          { scoreType: 'honor', delta: -15, reason: scoreReason },
                          'Honor -15 applied',
                        )
                      }
                      className="min-h-[36px] px-2.5 rounded-lg border border-amber-400/30 text-xs text-[#F3D37A]"
                    >
                      Honor -15
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        adminMutation(
                          `/api/admin/users/${u.id}/score`,
                          'POST',
                          { scoreType: 'honor', reset: true, reason: scoreReason },
                          'Honor reset to 100',
                        )
                      }
                      className="min-h-[36px] px-2.5 rounded-lg border border-emerald-500/25 text-xs text-emerald-100 flex items-center gap-1"
                    >
                      <RotateCcw size={12} />
                      <span>Reset</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        adminMutation(
                          `/api/admin/users/${u.id}/suspend`,
                          'PATCH',
                          {
                            isSuspended: !u.isSuspended,
                            reason: u.isSuspended ? '' : 'Policy violation',
                          },
                          u.isSuspended ? 'User restored' : 'User suspended',
                        )
                      }
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold ${
                        u.isSuspended
                          ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                          : 'bg-red-500/20 text-red-200 border border-red-400/30'
                      }`}
                    >
                      {u.isSuspended ? 'Restore' : 'Suspend'}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Marketplace Reports & Fraud Detection */}
      {section === 'reports' && reportsData && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {[
              {
                label: 'User Wallets (USD)',
                value: `$${Number(reportsData.financials.totalUserWalletsUsd).toFixed(2)}`,
              },
              {
                label: 'Campaign Escrow (USD)',
                value: `$${Number(reportsData.financials.totalEscrowUsd).toFixed(2)}`,
              },
              {
                label: 'Total Paid Out (USD)',
                value: `$${Number(reportsData.financials.totalPaidOutUsd).toFixed(2)}`,
              },
              {
                label: 'Pending Deposits',
                value: `$${Number(reportsData.financials.pendingDepositsUsd).toFixed(2)}`,
              },
              {
                label: 'Pending Withdrawals',
                value: `$${Number(reportsData.financials.pendingWithdrawalsUsd).toFixed(2)}`,
              },
            ].map((item) => (
              <div key={item.label} className="glass-panel rounded-xl p-4">
                <p className="text-[11px] text-emerald-300/75">{item.label}</p>
                <p className="font-mono-num text-xl font-bold text-[#F3D37A] mt-1">{item.value}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="glass-panel rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-[#F3D37A]">
                <BarChart3 size={16} />
                <h2 className="text-sm font-bold text-white">AI Submission Analytics</h2>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="glass-card-subtle rounded-xl p-3">
                  <p className="text-emerald-300/75">Total</p>
                  <p className="font-mono-num text-lg font-bold text-white mt-0.5">
                    {reportsData.submissionsSummary.total}
                  </p>
                </div>
                <div className="glass-card-subtle rounded-xl p-3">
                  <p className="text-emerald-300/75">Approved</p>
                  <p className="font-mono-num text-lg font-bold text-emerald-300 mt-0.5">
                    {reportsData.submissionsSummary.approved}
                  </p>
                </div>
                <div className="glass-card-subtle rounded-xl p-3">
                  <p className="text-emerald-300/75">Needs Review</p>
                  <p className="font-mono-num text-lg font-bold text-[#F3D37A] mt-0.5">
                    {reportsData.submissionsSummary.needsReview}
                  </p>
                </div>
                <div className="glass-card-subtle rounded-xl p-3">
                  <p className="text-emerald-300/75">Rejected</p>
                  <p className="font-mono-num text-lg font-bold text-red-300 mt-0.5">
                    {reportsData.submissionsSummary.rejected}
                  </p>
                </div>
              </div>

              <div className="pt-2 space-y-2">
                <p className="text-xs font-semibold text-emerald-200">Active Platform Breakdown</p>
                <div className="divide-y divide-emerald-500/10 text-xs">
                  {reportsData.platformBreakdown.map((p) => (
                    <div key={p.platform} className="py-2 flex items-center justify-between">
                      <span className="text-white font-medium">{p.platform}</span>
                      <span className="font-mono-num text-emerald-300/80">
                        {p.taskCount} tasks · {p.openSlots} open slots · avg $
                        {Number(p.avgRewardUsd).toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="glass-panel rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-red-300">
                <AlertTriangle size={16} />
                <h2 className="text-sm font-bold text-white">Suspicious Accounts & Risk Watch</h2>
              </div>
              {reportsData.fraudAlerts.suspiciousUsers.length === 0 ? (
                <p className="text-xs text-emerald-300/75 py-4">
                  No accounts below Honor 75.
                </p>
              ) : (
                <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                  {reportsData.fraudAlerts.suspiciousUsers.map((u) => (
                    <div
                      key={u.id}
                      className="glass-card-subtle rounded-xl p-3 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-white truncate">
                          {u.displayName}{' '}
                          <span className="text-emerald-300/70 font-normal">
                            ({u.email || u.telegramUsername || u.uid})
                          </span>
                        </p>
                        <p className="font-mono-num text-[11px] text-amber-200/90">
                          Honor {u.honorScore} · Balance $
                          {Number(u.walletBalance).toFixed(2)} ·{' '}
                          {u.isSuspended ? 'SUSPENDED' : 'Active'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          adminMutation(
                            `/api/admin/users/${u.id}/suspend`,
                            'PATCH',
                            {
                              isSuspended: !u.isSuspended,
                              reason: u.isSuspended ? '' : 'Flagged in Fraud Monitor',
                            },
                            u.isSuspended ? 'Account restored' : 'Account suspended',
                          )
                        }
                        className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold shrink-0 ${
                          u.isSuspended
                            ? 'border border-emerald-400/35 text-emerald-200'
                            : 'border border-red-400/35 bg-red-500/15 text-red-200'
                        }`}
                      >
                        {u.isSuspended ? 'Restore' : 'Suspend'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="glass-panel rounded-2xl p-5 space-y-3">
            <h2 className="text-sm font-bold text-white">
              Flagged & Needs-Review Proofs ({reportsData.fraudAlerts.flaggedSubmissions.length})
            </h2>
            <div className="space-y-2.5">
              {reportsData.fraudAlerts.flaggedSubmissions.map((item) => (
                <div
                  key={item.submission.id}
                  className="glass-card-subtle rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="font-semibold text-white">
                      #{item.submission.id} {item.taskTitle} ({item.taskPlatform}) — {item.userName}
                    </p>
                    <p className="font-mono-num text-[#F3D37A]">
                      Status: {item.submission.status} · AI {item.submission.aiVerdict} (
                      {item.submission.aiConfidence}%)
                    </p>
                    <p className="text-emerald-200/80">{item.submission.aiReason}</p>
                  </div>
                  {item.submission.status !== 'approved' && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          adminMutation(
                            `/api/admin/submissions/${item.submission.id}/review`,
                            'POST',
                            { decision: 'approved', note: 'Cleared in fraud review' },
                            'Submission approved & USD credited',
                          )
                        }
                        className="min-h-[34px] px-3 rounded-lg bg-emerald-500/20 border border-emerald-400/35 text-emerald-200 font-semibold"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          adminMutation(
                            `/api/admin/submissions/${item.submission.id}/review`,
                            'POST',
                            { decision: 'rejected', note: 'Confirmed fraud/invalid proof' },
                            'Submission rejected',
                          )
                        }
                        className="min-h-[34px] px-3 rounded-lg bg-red-500/20 border border-red-400/35 text-red-200 font-semibold"
                      >
                        Confirm Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tasks & User Jobs */}
      {section === 'tasks' && (
        <div className="space-y-6">
          <div className="glass-panel rounded-2xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-white">Create Official Social Task (USD)</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={newTaskPlatform}
                onChange={(e) => {
                  const p = e.target.value;
                  setNewTaskPlatform(p);
                  const types = SOCIAL_TASK_TYPES_BY_PLATFORM[p] || ['Follow'];
                  setNewTaskType(types[0]);
                }}
                className="min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white"
              >
                {SUPPORTED_PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              <select
                value={newTaskType}
                onChange={(e) => setNewTaskType(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white"
              >
                {(SOCIAL_TASK_TYPES_BY_PLATFORM[newTaskPlatform] || ['Follow']).map((tt) => (
                  <option key={tt} value={tt}>
                    {tt}
                  </option>
                ))}
              </select>
              <select
                value={newTaskCategory}
                onChange={(e) => setNewTaskCategory(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white"
              >
                {(categoriesList.length > 0
                  ? categoriesList.map((c) => c.name)
                  : ['Social Growth', 'Video Engagement', 'Community Join', 'Content Amplification']
                ).map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Username / Handle (e.g. @brand_handle)"
                value={newTaskHandle}
                onChange={(e) => setNewTaskHandle(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white"
              />
              <input
                type="text"
                placeholder="Task Title"
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white"
              />
              <input
                type="url"
                placeholder="Target URL"
                value={newTaskUrl}
                onChange={(e) => setNewTaskUrl(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white"
              />
              <input
                type="number"
                step="0.01"
                min="0.01"
                placeholder="Reward ($ USD)"
                value={newTaskReward}
                onChange={(e) => setNewTaskReward(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white font-mono-num"
              />
              <input
                type="number"
                placeholder="Total Slots"
                value={newTaskSlots}
                onChange={(e) => setNewTaskSlots(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white font-mono-num"
              />
              <input
                type="text"
                placeholder="Description / Instructions"
                value={newTaskDesc}
                onChange={(e) => setNewTaskDesc(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-emerald-300/75">USD Presets:</span>
              {USD_REWARD_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setNewTaskReward(preset.toFixed(2))}
                  className={`px-2.5 py-1 rounded-lg font-mono-num border ${
                    Number(newTaskReward) === preset
                      ? 'border-[#D4AF37] bg-[#D4AF37] text-[#06130E] font-bold'
                      : 'border-emerald-500/25 bg-[#06130E] text-emerald-100'
                  }`}
                >
                  ${preset.toFixed(2)}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                adminMutation(
                  '/api/admin/tasks',
                  'POST',
                  {
                    title: newTaskTitle || `${newTaskPlatform}: ${newTaskType}`,
                    description: newTaskDesc || `Complete ${newTaskType} on ${newTaskPlatform}.`,
                    platform: newTaskPlatform,
                    taskType: newTaskType,
                    targetHandle: newTaskHandle,
                    category: newTaskCategory,
                    reward: Number(newTaskReward),
                    targetUrl: newTaskUrl,
                    totalSlots: Number(newTaskSlots),
                    isFeatured: true,
                  },
                  'Official task published!',
                )
              }
              className="min-h-[40px] px-4 rounded-xl gold-gradient-btn text-xs font-semibold flex items-center gap-1.5"
            >
              <Plus size={14} />
              <span>Publish Task</span>
            </button>
          </div>



          {/* AI Task Generator */}
          <div className="glass-panel rounded-2xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-white">🤖 AI Task Generator (Video Tasks)</h2>
            <p className="text-xs text-emerald-300/75">
              Prompt/topic দাও — AI automatically video-making tasks তৈরি করে add করে দিবে।
              Platform, reward আর slots উপরের form থেকে নিবে। GEMINI_API_KEY Render Environment-এ থাকতে হবে।
            </p>
            <textarea value={aiPrompt} rows={3} onChange={(e) => setAiPrompt(e.target.value)}
              placeholder="e.g. SL Global Tasks promotion video — earn money online from phone, Bangla voiceover, 30 seconds"
              className="w-full px-3 py-2 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white" />
            <div className="flex flex-wrap items-center gap-2">
              <input type="number" min="1" max="50" value={aiCount} onChange={(e) => setAiCount(e.target.value)}
                className="w-24 min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white font-mono-num" />
              <span className="text-xs text-emerald-300/75">tasks · {newTaskPlatform} · ${newTaskReward} · {newTaskSlots} slots</span>
              <button type="button" disabled={aiBusy || !aiPrompt.trim()}
                onClick={async () => {
                  setAiBusy(true); setAiResult(''); setError('');
                  try {
                    const res = await authFetch('/api/admin/tasks/ai-generate', {
                      method: 'POST',
                      body: JSON.stringify({
                        prompt: aiPrompt, count: Number(aiCount) || 10,
                        platform: newTaskPlatform, category: newTaskCategory,
                        reward: Number(newTaskReward), totalSlots: Number(newTaskSlots),
                      }),
                    });
                    const data = await res.json();
                    if (!res.ok) throw new Error(data.error || 'AI generation failed.');
                    setAiResult(`✅ AI created & added ${data.created} video tasks`);
                    await loadSection('tasks');
                    onRefreshBootstrap();
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'AI generation failed.');
                  } finally { setAiBusy(false); }
                }}
                className="min-h-[42px] px-4 rounded-xl gold-gradient-btn text-xs font-semibold disabled:opacity-50">
                {aiBusy ? 'AI generating…' : '✨ Generate & Add Tasks'}
              </button>
            </div>
            {aiResult && <p className="text-xs font-semibold text-emerald-300">{aiResult}</p>}
          </div>

          {/* Bulk Import */}
          <div className="glass-panel rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-white">📥 Bulk Import Tasks (Excel / CSV / Paste)</h2>
              <button type="button" onClick={downloadBulkTemplate}
                className="min-h-[36px] px-3 rounded-lg border border-[#D4AF37]/40 text-[#F3D37A] text-xs font-semibold">
                ⬇ Download Template (CSV)
              </button>
            </div>
            <p className="text-xs text-emerald-300/75">
              Columns: platform, taskType, category, handle, targetUrl, reward, slots — or paste one link per line.
              Empty fields use the platform/type/reward selected above. Example: many TikTok Follow links at once.
            </p>
            <input type="file" accept=".xlsx,.xls,.csv,.txt"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleBulkFile(f); }}
              className="block w-full text-xs text-emerald-100 file:mr-3 file:min-h-[38px] file:px-3 file:rounded-lg file:border-0 file:bg-[#D4AF37] file:text-[#06130E] file:font-semibold" />
            <textarea value={bulkText} rows={5}
              onChange={(e) => { setBulkText(e.target.value); setBulkRows(parseBulkText(e.target.value)); }}
              placeholder={"Paste rows here, e.g.\nhttps://www.tiktok.com/@user1\nhttps://www.tiktok.com/@user2"}
              className="w-full px-3 py-2 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white" />
            {bulkRows.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#F3D37A]">
                  Preview: {bulkRows.length} rows · {bulkRows.map(normalizeBulkRow).filter((r) => /^https?:\/\//i.test(r.targetUrl)).length} valid
                </p>
                <div className="max-h-44 overflow-y-auto rounded-xl border border-emerald-500/15 divide-y divide-emerald-500/10">
                  {bulkRows.slice(0, 20).map((r, i) => {
                    const n = normalizeBulkRow(r);
                    const ok = /^https?:\/\//i.test(n.targetUrl);
                    return (
                      <div key={i} className="px-3 py-2 text-[11px] flex items-center justify-between gap-2">
                        <span className="truncate text-emerald-100">{n.platform} · {n.taskType} · {n.targetHandle || n.targetUrl || '(no link)'}</span>
                        <span className={ok ? 'text-emerald-300 shrink-0' : 'text-red-300 shrink-0'}>{ok ? `$${n.reward}` : 'invalid'}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            {bulkResult && <p className="text-xs font-semibold text-emerald-300">{bulkResult}</p>}
            <button type="button" disabled={bulkBusy || bulkRows.length === 0} onClick={() => void runBulkImport()}
              className="min-h-[42px] px-4 rounded-xl gold-gradient-btn text-xs font-semibold disabled:opacity-50">
              {bulkBusy ? 'Importing…' : `Import ${bulkRows.length} Tasks`}
            </button>
          </div>

          {/* Filter Strip */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {(
              [
                { id: 'all', label: `All (${tasksList.length})` },
                {
                  id: 'pending_approval',
                  label: `Pending Approval (${tasksList.filter((t) => t.status === 'pending_approval').length})`,
                },
                {
                  id: 'user_jobs',
                  label: `User Jobs (${tasksList.filter((t) => t.isUserJob).length})`,
                },
                { id: 'active', label: 'Active' },
                { id: 'paused', label: 'Paused' },
                { id: 'rejected', label: 'Rejected' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setTaskFilter(f.id)}
                className={`px-3 py-1.5 rounded-lg border font-medium ${
                  taskFilter === f.id
                    ? 'border-[#D4AF37] bg-[#D4AF37]/20 text-[#F3D37A]'
                    : 'border-emerald-500/20 bg-[#0B1F17] text-emerald-200/80'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="space-y-2.5">
            {tasksList
              .filter((t) => {
                if (taskFilter === 'all') return true;
                if (taskFilter === 'user_jobs') return t.isUserJob;
                return t.status === taskFilter;
              })
              .map((t) => {
                const handle = extractTargetHandle(t.targetHandle, t.targetUrl);
                const rewardDraft = rewardEditMap[t.id] ?? Number(t.reward).toFixed(2);
                return (
                  <div
                    key={t.id}
                    className="glass-panel rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-semibold text-white truncate">
                        #{t.id} {t.title}{' '}
                        {t.isUserJob && (
                          <span className="text-[11px] font-semibold text-[#F3D37A]">
                            (User Job · Escrow ${Number(t.budgetRemaining).toFixed(2)})
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-emerald-300/80 font-mono-num">
                        {t.platform} · {t.taskType || 'Follow'} · {handle} ·{' '}
                        <span className="text-[#F3D37A]">${Number(t.reward).toFixed(2)} USD</span> ·{' '}
                        {t.remainingSlots}/{t.totalSlots} slots · Status:{' '}
                        <span className="uppercase">{t.status}</span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-emerald-300/75">$</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={rewardDraft}
                          onChange={(e) =>
                            setRewardEditMap((prev) => ({ ...prev, [t.id]: e.target.value }))
                          }
                          className="w-20 min-h-[34px] px-2 rounded-lg bg-[#06130E] border border-emerald-500/25 text-xs text-white font-mono-num"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            adminMutation(
                              `/api/admin/tasks/${t.id}`,
                              'PATCH',
                              { reward: Number(rewardDraft) },
                              `Updated reward to $${Number(rewardDraft).toFixed(2)} USD`,
                            )
                          }
                          className="min-h-[34px] px-2.5 rounded-lg border border-emerald-500/25 text-xs text-emerald-100"
                        >
                          Save $
                        </button>
                      </div>

                      {t.status !== 'active' && t.status !== 'rejected' && (
                        <button
                          type="button"
                          onClick={() =>
                            adminMutation(
                              `/api/admin/tasks/${t.id}/moderate`,
                              'POST',
                              { decision: 'approved' },
                              'Task approved and live!',
                            )
                          }
                          className="min-h-[34px] px-3 rounded-lg bg-emerald-500/20 border border-emerald-400/35 text-xs font-semibold text-emerald-200"
                        >
                          Approve
                        </button>
                      )}

                      {t.status !== 'rejected' && t.status !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={() =>
                            adminMutation(
                              `/api/admin/tasks/${t.id}/moderate`,
                              'POST',
                              {
                                decision: 'rejected',
                                note: 'Rejected by marketplace moderation',
                              },
                              'Task rejected & remaining USD escrow refunded',
                            )
                          }
                          className="min-h-[34px] px-3 rounded-lg bg-red-500/15 border border-red-400/30 text-xs font-semibold text-red-200"
                        >
                          Reject
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          adminMutation(
                            `/api/admin/tasks/${t.id}`,
                            'PATCH',
                            { isFeatured: !t.isFeatured },
                            'Featured status toggled',
                          )
                        }
                        className="min-h-[34px] px-3 rounded-lg border border-[#D4AF37]/30 text-xs text-[#F3D37A]"
                      >
                        {t.isFeatured ? 'Unfeature' : 'Feature'}
                      </button>

                      {t.status !== 'rejected' && t.status !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={() =>
                            adminMutation(
                              `/api/admin/tasks/${t.id}/moderate`,
                              'POST',
                              { decision: t.status === 'active' ? 'paused' : 'active' },
                              'Task status updated',
                            )
                          }
                          className="min-h-[34px] px-3 rounded-lg border border-emerald-500/25 text-xs text-emerald-100"
                        >
                          {t.status === 'active' ? 'Pause' : 'Activate'}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          adminMutation(
                            `/api/admin/tasks/${t.id}`,
                            'DELETE',
                            undefined,
                            'Task archived',
                          )
                        }
                        className="min-h-[34px] px-2.5 rounded-lg border border-red-400/30 text-xs text-red-300"
                        aria-label="Archive task"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* Social Task Categories Manager */}
      {section === 'categories' && (
        <div className="space-y-5">
          <div className="glass-panel rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-[#F3D37A]">
              <FolderKanban size={16} />
              <h2 className="text-sm font-bold text-white">Add Social Task Category</h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                placeholder="Category Name (e.g. TikTok Viral)"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white"
              />
              <input
                type="text"
                placeholder="Short description"
                value={newCatDesc}
                onChange={(e) => setNewCatDesc(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                if (newCatName.trim().length < 2) {
                  setError('Enter a category name.');
                  return;
                }
                const nextCategories: SocialCategoryItem[] = [
                  ...categoriesList,
                  {
                    id: newCatName
                      .trim()
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, '_'),
                    name: newCatName.trim(),
                    description: newCatDesc.trim() || 'Social task category',
                    isEnabled: true,
                  },
                ];
                setNewCatName('');
                setNewCatDesc('');
                adminMutation(
                  '/api/admin/categories',
                  'PUT',
                  { categories: nextCategories },
                  'Category added and saved!',
                );
              }}
              className="min-h-[40px] px-4 rounded-xl gold-gradient-btn text-xs font-semibold flex items-center gap-1.5"
            >
              <Plus size={14} />
              <span>Add Category</span>
            </button>
          </div>

          <div className="space-y-2.5">
            {categoriesList.map((cat, idx) => (
              <div
                key={cat.id}
                className="glass-panel rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white">{cat.name}</p>
                  <p className="text-xs text-emerald-300/75">{cat.description}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const updated = categoriesList.map((item, i) =>
                        i === idx ? { ...item, isEnabled: !item.isEnabled } : item,
                      );
                      adminMutation(
                        '/api/admin/categories',
                        'PUT',
                        { categories: updated },
                        `${cat.name} ${cat.isEnabled ? 'disabled' : 'enabled'}`,
                      );
                    }}
                    className="min-h-[34px] px-3 rounded-lg border border-emerald-500/25 text-xs text-emerald-100"
                  >
                    {cat.isEnabled ? 'Disable' : 'Enable'}
                  </button>
                  {categoriesList.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        const filtered = categoriesList.filter((_, i) => i !== idx);
                        adminMutation(
                          '/api/admin/categories',
                          'PUT',
                          { categories: filtered },
                          'Category removed',
                        );
                      }}
                      className="min-h-[34px] px-2.5 rounded-lg border border-red-400/30 text-xs text-red-300"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* AI Review Queue */}
      {section === 'queue' && (
        <div className="space-y-3">
          {queueList.map((row) => (
            <div key={row.submission.id} className="glass-panel rounded-2xl p-4 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-white">
                    #{row.submission.id} {row.taskTitle} — {row.userName}
                  </p>
                  <p className="text-xs text-emerald-300/75 font-mono-num">
                    Status: <span className="text-[#F3D37A]">{row.submission.status}</span> · AI{' '}
                    {row.submission.aiVerdict} ({row.submission.aiConfidence}%) · Honor{' '}
                    {row.userHonorScore} · Reward ${Number(row.taskReward).toFixed(2)}
                  </p>
                </div>
                {row.submission.status !== 'approved' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        adminMutation(
                          `/api/admin/submissions/${row.submission.id}/review`,
                          'POST',
                          { decision: 'approved', note: 'Verified by reviewer' },
                          'Submission approved & reward credited!',
                        )
                      }
                      className="min-h-[36px] px-3 rounded-lg bg-emerald-500/20 border border-emerald-400/35 text-xs font-semibold text-emerald-200 flex items-center gap-1"
                    >
                      <Check size={14} />
                      <span>Approve</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        adminMutation(
                          `/api/admin/submissions/${row.submission.id}/review`,
                          'POST',
                          { decision: 'rejected', note: 'Proof rejected by reviewer' },
                          'Submission rejected',
                        )
                      }
                      className="min-h-[36px] px-3 rounded-lg bg-red-500/20 border border-red-400/35 text-xs font-semibold text-red-200 flex items-center gap-1"
                    >
                      <X size={14} />
                      <span>Reject</span>
                    </button>
                  </div>
                )}
              </div>
              <p className="text-xs text-emerald-100/85">{row.submission.aiReason}</p>
              <div className="flex flex-wrap gap-3 text-xs text-emerald-300/80">
                {row.submission.proofText && <span>Text: {row.submission.proofText}</span>}
                {row.submission.proofUrl && (
                  <a
                    href={safeHref(row.submission.proofUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#F3D37A] underline flex items-center gap-1"
                  >
                    Proof URL <ExternalLink size={12} />
                  </a>
                )}
                {row.submission.proofMediaUrl && (
                  <div className="w-full max-w-md">
                    <MediaAttachment
                      url={row.submission.proofMediaUrl}
                      mime={row.submission.proofMediaMime}
                      label="Proof Media — watch & download"
                    />
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Deposits */}
      {section === 'deposits' && (
        <div className="space-y-3">
          {depositsList.map(({ deposit, userName, userEmail }) => (
            <div
              key={deposit.id}
              className="glass-panel rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div>
                <p className="text-sm font-semibold text-white">
                  #{deposit.id} {deposit.methodName} · ${Number(deposit.amount).toFixed(2)} —{' '}
                  {userName}
                </p>
                <p className="text-xs text-emerald-300/75 font-mono-num">
                  TX: {deposit.transactionId} · {userEmail} · Status: {deposit.status}
                </p>
                {deposit.proofUrl && (
                  <a
                    href={safeHref(deposit.proofUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-[#F3D37A] underline"
                  >
                    View Payment Receipt
                  </a>
                )}
              </div>
              {deposit.status === 'pending' && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      adminMutation(
                        `/api/admin/deposits/${deposit.id}/review`,
                        'POST',
                        { decision: 'approved', note: 'Verified in treasury' },
                        'Deposit approved & wallet credited!',
                      )
                    }
                    className="min-h-[36px] px-3 rounded-lg bg-emerald-500/20 border border-emerald-400/35 text-xs font-semibold text-emerald-200"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      adminMutation(
                        `/api/admin/deposits/${deposit.id}/review`,
                        'POST',
                        { decision: 'rejected', note: 'TXID not found' },
                        'Deposit rejected',
                      )
                    }
                    className="min-h-[36px] px-3 rounded-lg bg-red-500/20 border border-red-400/35 text-xs font-semibold text-red-200"
                  >
                    Reject
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Withdrawals */}
      {section === 'withdrawals' && (
        <div className="space-y-3">
          {withdrawalsList.map(({ withdrawal, userName, userHonorScore }) => (
            <div
              key={withdrawal.id}
              className="glass-panel rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div>
                <p className="text-sm font-semibold text-white">
                  #{withdrawal.id} {withdrawal.methodName} · Net $
                  {Number(withdrawal.netAmount).toFixed(2)} — {userName}
                </p>
                <div className="flex items-center gap-2 mt-1 flex-wrap">
                  <span className="text-xs text-emerald-300/75">Dest:</span>
                  <span className="text-sm font-mono-num font-semibold text-white break-all select-all">
                    {withdrawal.destinationAddress}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText(withdrawal.id, withdrawal.destinationAddress)}
                    className={`inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg border text-[11px] font-bold transition-all active:scale-95 ${
                      copiedId === withdrawal.id
                        ? 'bg-emerald-500/30 border-emerald-400/60 text-emerald-100'
                        : 'bg-white/10 border-white/20 text-zinc-100'
                    }`}
                    aria-label={`Copy withdraw number ${withdrawal.destinationAddress}`}
                  >
                    {copiedId === withdrawal.id ? <Check size={13} /> : <Copy size={13} />}
                    {copiedId === withdrawal.id ? 'Copied!' : 'Copy'}
                  </button>
                </div>
                <p className="text-xs text-emerald-300/75 font-mono-num mt-1">
                  Honor {userHonorScore} · Status: {withdrawal.status}
                </p>
              </div>
              {withdrawal.status === 'pending' && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      adminMutation(
                        `/api/admin/withdrawals/${withdrawal.id}/review`,
                        'POST',
                        { decision: 'approved', note: 'Payout processed' },
                        'Withdrawal approved!',
                      )
                    }
                    className="min-h-[36px] px-3 rounded-lg bg-emerald-500/20 border border-emerald-400/35 text-xs font-semibold text-emerald-200"
                  >
                    Mark Paid
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      adminMutation(
                        `/api/admin/withdrawals/${withdrawal.id}/review`,
                        'POST',
                        { decision: 'rejected', note: 'Invalid payout address' },
                        'Withdrawal rejected & refunded',
                      )
                    }
                    className="min-h-[36px] px-3 rounded-lg bg-red-500/20 border border-red-400/35 text-xs font-semibold text-red-200"
                  >
                    Reject & Refund
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Referrals */}
      {section === 'referrals' && (
        <div className="space-y-3">
          {referralsList.map(({ referral, referredName, referredEmail }) => (
            <div
              key={referral.id}
              className="glass-panel rounded-xl p-4 flex items-center justify-between gap-3"
            >
              <div>
                <p className="text-sm font-semibold text-white">
                  {referredName} ({referredEmail || 'Telegram'})
                </p>
                <p className="text-xs text-emerald-300/75 font-mono-num">
                  Code: {referral.referralCode} · Status: {referral.status} · Reward $
                  {Number(referral.rewardAmount).toFixed(2)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    adminMutation(
                      `/api/admin/referrals/${referral.id}`,
                      'PATCH',
                      { status: 'Fraud Detected', fraudReason: 'Flagged by moderator' },
                      'Marked as Fraud Detected',
                    )
                  }
                  className="min-h-[34px] px-3 rounded-lg border border-red-400/30 text-xs text-red-300"
                >
                  Flag Fraud
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Support Desk */}
      {section === 'support' && (
        <div className="space-y-3">
          {ticketsList.map(({ ticket, userName, messages }) => (
            <div key={ticket.id} className="glass-panel rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-white">
                    #{ticket.id} {ticket.subject} — {userName}
                  </p>
                  <p className="text-xs text-emerald-300/75">
                    {ticket.category} · Status: {ticket.status}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    adminMutation(
                      `/api/admin/tickets/${ticket.id}`,
                      'PATCH',
                      { status: ticket.status === 'closed' ? 'open' : 'closed' },
                      'Ticket status updated',
                    )
                  }
                  className="min-h-[34px] px-3 rounded-lg border border-emerald-500/25 text-xs text-emerald-100"
                >
                  {ticket.status === 'closed' ? 'Reopen' : 'Close'}
                </button>
              </div>
              {(messages || []).map((m) => (
                <div key={m.id} className="glass-card-subtle rounded-lg p-3 space-y-2">
                  <p className="text-[11px] text-emerald-300/70">{m.senderRole} · {new Date(m.createdAt).toLocaleString()}</p>
                  <p className="text-xs text-emerald-100/90 whitespace-pre-line break-words">{m.message}</p>
                  {m.attachmentUrl && (
                    <MediaAttachment url={m.attachmentUrl} mime={m.attachmentMime} label="Attached Proof — watch & download" />
                  )}
                </div>
              ))}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Write admin reply..."
                  value={ticketReplyMap[ticket.id] || ''}
                  onChange={(e) =>
                    setTicketReplyMap((prev) => ({ ...prev, [ticket.id]: e.target.value }))
                  }
                  className="flex-1 min-h-[38px] px-3 rounded-lg bg-[#06130E] border border-emerald-500/20 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    const msg = ticketReplyMap[ticket.id] || '';
                    if (!msg.trim()) return;
                    adminMutation(
                      `/api/admin/tickets/${ticket.id}/reply`,
                      'POST',
                      { message: msg },
                      'Reply sent to user',
                    );
                    setTicketReplyMap((prev) => ({ ...prev, [ticket.id]: '' }));
                  }}
                  className="min-h-[38px] px-3.5 rounded-lg gold-gradient-btn text-xs font-semibold"
                >
                  Reply
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Official Links Manager */}
      {section === 'links' && (
        <div className="space-y-5">
          <div className="glass-panel rounded-2xl p-4 space-y-3">
            <h2 className="text-sm font-bold text-white">Add Official or Social Link</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                placeholder="Label (e.g. Official Channel)"
                value={newLinkLabel}
                onChange={(e) => setNewLinkLabel(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white"
              />
              <input
                type="url"
                placeholder="https://..."
                value={newLinkUrl}
                onChange={(e) => setNewLinkUrl(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white"
              />
              <select
                value={newLinkCategory}
                onChange={(e) => setNewLinkCategory(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white"
              >
                <option value="official">Official</option>
                <option value="social">Social</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() =>
                adminMutation(
                  '/api/admin/official-links',
                  'POST',
                  { label: newLinkLabel, url: newLinkUrl, category: newLinkCategory },
                  'Link added',
                )
              }
              className="min-h-[40px] px-4 rounded-xl gold-gradient-btn text-xs font-semibold"
            >
              Add Link
            </button>
          </div>

          <div className="space-y-2.5">
            {linksList.map((link) => (
              <div
                key={link.id}
                className="glass-panel rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white">
                    {link.label} ({link.category})
                  </p>
                  <p className="text-xs text-emerald-300/75 truncate">{link.url}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      adminMutation(
                        `/api/admin/official-links/${link.id}`,
                        'PATCH',
                        { isEnabled: !link.isEnabled },
                        'Link visibility updated',
                      )
                    }
                    className="min-h-[34px] px-3 rounded-lg border border-emerald-500/25 text-xs text-emerald-100"
                  >
                    {link.isEnabled ? 'Disable' : 'Enable'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      adminMutation(
                        `/api/admin/official-links/${link.id}`,
                        'DELETE',
                        undefined,
                        'Link deleted',
                      )
                    }
                    className="min-h-[34px] px-2.5 rounded-lg border border-red-400/30 text-xs text-red-300"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Payment Methods & Deposit Addresses/QR Manager */}
      {section === 'payments' && (
        <div className="space-y-5">
          <div className="glass-panel rounded-2xl p-4 space-y-3">
            <h2 className="text-sm font-bold text-white">Add Payment Method / Deposit Address</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                type="text"
                placeholder="Method Name"
                value={newPmName}
                onChange={(e) => setNewPmName(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white"
              />
              <select
                value={newPmType}
                onChange={(e) => setNewPmType(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white"
              >
                <option value="mobile_banking">Mobile Banking</option>
                <option value="crypto">Crypto</option>
                <option value="bank">Bank Transfer</option>
              </select>
              <input
                type="text"
                placeholder="Deposit Address / Number"
                value={newPmAddress}
                onChange={(e) => setNewPmAddress(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white"
              />
              <input
                type="url"
                placeholder="QR Code URL (optional)"
                value={newPmQr}
                onChange={(e) => setNewPmQr(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white"
              />
            </div>
            <button
              type="button"
              onClick={() =>
                adminMutation(
                  '/api/admin/payment-methods',
                  'POST',
                  {
                    name: newPmName,
                    type: newPmType,
                    accountAddress: newPmAddress,
                    qrCodeUrl: newPmQr,
                  },
                  'Payment method added',
                )
              }
              className="min-h-[40px] px-4 rounded-xl gold-gradient-btn text-xs font-semibold"
            >
              Add Method
            </button>
          </div>

          {pmFeedback && pmFeedback.id === null && (
            <div className={`p-3 rounded-xl border text-xs font-semibold ${pmFeedback.ok ? 'border-emerald-400/35 bg-emerald-950/40 text-emerald-200' : 'border-red-400/35 bg-red-950/40 text-red-200'}`}>
              {pmFeedback.msg}
            </div>
          )}
          <div className="space-y-3">
            {methodsList.map((m) => (
              <div key={m.id} className="glass-panel rounded-xl p-4 space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-white">
                      {m.name} ({m.type}){m.isEnabled ? '' : ' · Disabled'}
                    </p>
                    <p className="text-[11px] text-emerald-200/70">
                      {m.supportsDeposit ? 'Deposit ✓' : 'Deposit ✗'} · {m.supportsWithdraw ? 'Withdraw ✓' : 'Withdraw ✗'}
                    </p>
                    <p className="font-mono-num text-xs text-emerald-300/80 break-all">
                      {m.accountAddress}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingPmId(editingPmId === m.id ? null : m.id)}
                      className="min-h-[34px] px-3 rounded-lg gold-gradient-btn text-xs font-semibold"
                    >
                      {editingPmId === m.id ? 'Close Edit' : 'Edit'}
                    </button>
                    {confirmDeletePmId === m.id ? (
                      <>
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() => handleDeletePaymentMethod(m)}
                          className="min-h-[34px] px-3 rounded-lg bg-red-600 text-xs font-bold text-white disabled:opacity-60 inline-flex items-center gap-1.5"
                        >
                          {busyKey === `pm-delete-${m.id}` ? (
                            <>
                              <Loader2 size={13} className="animate-spin" /> Deleting...
                            </>
                          ) : (
                            'Confirm Delete?'
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() => setConfirmDeletePmId(null)}
                          className="min-h-[34px] px-3 rounded-lg border border-emerald-500/25 text-xs text-emerald-100 disabled:opacity-60"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() => {
                          setPmFeedback(null);
                          setConfirmDeletePmId(m.id);
                        }}
                        className="min-h-[34px] px-3 rounded-lg border border-red-400/50 bg-red-950/50 text-xs font-semibold text-red-200 disabled:opacity-60"
                      >
                        Delete
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        adminMutation(
                          `/api/admin/payment-methods/${m.id}`,
                          'PATCH',
                          { isEnabled: !m.isEnabled },
                          `${m.name} status toggled`,
                        )
                      }
                      className="min-h-[34px] px-3 rounded-lg border border-emerald-500/25 text-xs text-emerald-100"
                    >
                      {m.isEnabled ? 'Disable' : 'Enable'}
                    </button>
                  </div>
                </div>
                {editingPmId === m.id && (
                  <div className="space-y-2 rounded-xl border border-emerald-500/20 bg-black/20 p-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                      {([
                        ['name', 'Method Name', 'text'],
                        ['accountAddress', 'Number / Address', 'text'],
                        ['accountName', 'Account Name', 'text'],
                        ['qrCodeUrl', 'QR Code URL', 'url'],
                        ['instructions', 'Instructions', 'text'],
                      ] as const).map(([key, label, inputType]) => (
                        <div key={key}>
                          <label className="block text-emerald-200 mb-1">{label}</label>
                          <input type={inputType} value={String(m[key] ?? '')} onChange={(e) => setMethodsList((list) => list.map((x) => x.id === m.id ? { ...x, [key]: e.target.value } : x))} className="w-full min-h-[36px] px-2 rounded-lg bg-[#06130E] border border-emerald-500/20 text-white" />
                        </div>
                      ))}
                      <div>
                        <label className="block text-emerald-200 mb-1">Type</label>
                        <select value={m.type} onChange={(e) => setMethodsList((list) => list.map((x) => x.id === m.id ? { ...x, type: e.target.value } : x))} className="w-full min-h-[36px] px-2 rounded-lg bg-[#06130E] border border-emerald-500/20 text-white">
                          <option value="mobile_banking">Mobile Banking</option>
                          <option value="crypto">Crypto</option>
                          <option value="bank">Bank Transfer</option>
                        </select>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-4 text-xs text-emerald-100">
                      {([
                        ['supportsDeposit', 'Deposit method'],
                        ['supportsWithdraw', 'Withdraw method'],
                        ['isEnabled', 'Active'],
                      ] as const).map(([key, label]) => (
                        <label key={key} className="flex items-center gap-2 cursor-pointer">
                          <input type="checkbox" checked={Boolean(m[key])} onChange={(e) => setMethodsList((list) => list.map((x) => x.id === m.id ? { ...x, [key]: e.target.checked } : x))} />
                          <span>{label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-3 gap-2 text-[11px]">
                  {([['minDeposit','Min Deposit ($)'],['minWithdraw','Min Withdraw ($)'],['feePercent','Fee (%)']] as const).map(([key,label]) => (
                    <div key={key}>
                      <label className="block text-emerald-200 mb-1">{label}</label>
                      <input type="number" step="0.1" min="0" value={Number(m[key] ?? 0)} onChange={(e) => setMethodsList((list) => list.map((x) => x.id === m.id ? { ...x, [key]: Number(e.target.value) } : x))} className="w-full min-h-[36px] px-2 rounded-lg bg-[#06130E] border border-emerald-500/20 text-white font-mono-num" />
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" disabled={busyKey !== null} onClick={() => handleSavePaymentMethod(m)} className="min-h-[34px] px-3 rounded-lg gold-gradient-btn text-xs font-semibold disabled:opacity-60 inline-flex items-center gap-1.5">
                    {busyKey === `pm-save-${m.id}` ? (
                      <>
                        <Loader2 size={13} className="animate-spin" /> Saving...
                      </>
                    ) : (
                      'Save Changes'
                    )}
                  </button>
                  {pmFeedback && pmFeedback.id === m.id && (
                    <span className={`text-[11px] font-semibold ${pmFeedback.ok ? 'text-emerald-300' : 'text-red-300'}`}>{pmFeedback.msg}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Banners & Broadcast Notifications */}
      {section === 'banners' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="glass-panel rounded-2xl p-5 space-y-3">
            <h2 className="text-sm font-bold text-white">Create Home Banner</h2>
            <input
              type="text"
              placeholder="Banner Title"
              value={bannerTitle}
              onChange={(e) => setBannerTitle(e.target.value)}
              className="w-full min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white"
            />
            <input
              type="text"
              placeholder="Banner Subtitle"
              value={bannerSubtitle}
              onChange={(e) => setBannerSubtitle(e.target.value)}
              className="w-full min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white"
            />
            <button
              type="button"
              onClick={() =>
                adminMutation(
                  '/api/admin/banners',
                  'POST',
                  { title: bannerTitle, subtitle: bannerSubtitle },
                  'Banner added',
                )
              }
              className="min-h-[40px] px-4 rounded-xl gold-gradient-btn text-xs font-semibold"
            >
              Add Banner
            </button>
            <div className="space-y-2 pt-3 border-t border-emerald-500/15">
              {bannersList.map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between gap-2 text-xs text-emerald-100"
                >
                  <span className="truncate">{b.title}</span>
                  <button
                    type="button"
                    onClick={() =>
                      adminMutation(`/api/admin/banners/${b.id}`, 'DELETE', undefined, 'Deleted')
                    }
                    className="text-red-300"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="glass-panel rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-[#F3D37A]">
              <Bell size={16} />
              <h2 className="text-sm font-bold text-white">Send Global Notification</h2>
            </div>
            <input
              type="text"
              placeholder="Notification Title"
              value={notifTitle}
              onChange={(e) => setNotifTitle(e.target.value)}
              className="w-full min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white"
            />
            <textarea
              rows={3}
              placeholder="Broadcast message to all users..."
              value={notifBody}
              onChange={(e) => setNotifBody(e.target.value)}
              className="w-full p-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white"
            />
            <button
              type="button"
              onClick={() =>
                adminMutation(
                  '/api/admin/notifications',
                  'POST',
                  { title: notifTitle, body: notifBody },
                  'Broadcast notification sent!',
                )
              }
              className="min-h-[40px] px-4 rounded-xl gold-gradient-btn text-xs font-semibold"
            >
              Send Broadcast
            </button>
          </div>
        </div>
      )}

      {/* Audit Logs */}
      {section === 'audit' && (
        <div className="glass-panel rounded-2xl p-5 space-y-2">
          <h2 className="text-sm font-bold text-white">Immutable Audit Logs</h2>
          <div className="divide-y divide-emerald-500/10 text-xs">
            {recentAudit.map((log) => (
              <div key={log.id} className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <span className="font-semibold text-[#F3D37A]">{log.action}</span> ·{' '}
                  <span className="text-emerald-100">
                    {log.targetType} #{log.targetId}
                  </span>{' '}
                  <span className="text-emerald-300/70">by {log.actorEmail || log.actorRole}</span>
                </div>
                <span className="font-mono-num text-emerald-300/60 shrink-0">
                  {new Date(log.createdAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Settings */}
      {section === 'settings' && (
        <div className="glass-panel rounded-2xl p-5 space-y-4">
          <h2 className="text-sm font-bold text-white">All Prices, Prizes, Rewards & Rules</h2>
          <p className="text-xs text-emerald-200/70">Admin can adjust everything here. Save করলেই live app-এ apply হবে। Global min withdraw/deposit payment-method min-এর সাথে max হিসেবে কাজ করে।</p>
          <div>
            <label className="block text-xs text-emerald-200 mb-1">Platform Name</label>
            <input type="text" value={String(settings['platformName'] ?? 'SL Global Tasks')} onChange={(e) => setSettings((x) => ({ ...x, platformName: e.target.value }))} className="w-full min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-white text-xs" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            {([
              ['dailyBonusAmount', 'Daily Bonus ($)', 0.35, '0.01'],
              ['referralRewardAmount', 'Referral Reward ($)', 1.5, '0.01'],
              ['signupBonusAmount', 'Signup Bonus ($)', 0, '0.01'],
              ['leaderboardPrizeFirst', 'Leaderboard 1st Prize ($)', 5, '0.5'],
              ['leaderboardPrizeSecond', 'Leaderboard 2nd Prize ($)', 3, '0.5'],
              ['leaderboardPrizeThird', 'Leaderboard 3rd Prize ($)', 1, '0.5'],
              ['minWithdrawAmount', 'Global Min Withdraw ($)', 0, '0.5'],
              ['minDepositAmount', 'Global Min Deposit ($)', 0, '0.5'],
              ['withdrawFeePercent', 'Global Withdraw Fee (%)', 1.5, '0.1'],
              ['jobFeePercent', 'Post Job / Task Fee Tax (%)', 10, '0.1'],
              ['minTaskReward', 'Min Task Reward / Worker ($)', 0.05, '0.01'],
              ['defaultTaskReward', 'Default Task Reward ($)', 0.1, '0.01'],
              ['maxTaskSlots', 'Max Task Slots', 10000, '1'],
              ['minHonorScoreForWithdraw', 'Min Honor for Withdrawal', 60, '1'],
              ['minHonorScoreForAutoApprove', 'Min Honor for Auto-Approval', 70, '1'],
              ['autoApproveConfidenceThreshold', 'AI Auto-Approve Confidence (%)', 80, '1'],
              ['continueDelaySeconds', 'Continue Delay (seconds)', 5, '1'],
            ] as const).map(([key, label, fallback, step]) => (
              <div key={key}>
                <label className="block text-emerald-200 mb-1">{label}</label>
                <input type="number" step={step} min="0" value={Number(settings[key] ?? fallback)} onChange={(e) => setSettings((x) => ({ ...x, [key]: Number(e.target.value) }))} className="w-full min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-white font-mono-num" />
              </div>
            ))}
            {([
              ['useGlobalWithdrawFee', 'Use Global Withdraw Fee (all methods)'],
              ['requireOfficialChannelForReferral', 'Require Official Channel for Referral'],
              ['requireAdminApprovalForJobs', 'Require Admin Approval for User Tasks'],
              ['maintenanceMode', 'Maintenance Mode'],
            ] as const).map(([key, label]) => (
              <div key={key} className="flex items-end">
                <label className="flex items-center gap-2 min-h-[40px] cursor-pointer text-emerald-100">
                  <input type="checkbox" checked={Boolean(settings[key])} onChange={(e) => setSettings((x) => ({ ...x, [key]: e.target.checked }))} />
                  <span>{label}</span>
                </label>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" disabled={busyKey !== null} onClick={handleSaveSettings} className="min-h-[42px] px-5 rounded-xl gold-gradient-btn text-xs font-semibold disabled:opacity-60 inline-flex items-center gap-2">
              {busyKey === 'settings-save' ? (
                <>
                  <Loader2 size={14} className="animate-spin" /> Saving...
                </>
              ) : (
                'Save All Settings'
              )}
            </button>
            {settingsFeedback && (
              <span className={`text-xs font-semibold ${settingsFeedback.ok ? 'text-emerald-300' : 'text-red-300'}`}>{settingsFeedback.msg}</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
