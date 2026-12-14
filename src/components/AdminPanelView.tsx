import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Check,
  ExternalLink,
  Plus,
  RotateCcw,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { ROLES } from '../lib/rbac';
import {
  SUPPORTED_PLATFORMS,
  safeHref,
  type BannerItem,
  type OfficialLink,
  type PaymentMethod,
  type TaskItem,
  type UserProfile,
} from '../types';

interface AdminPanelViewProps {
  currentUser: UserProfile;
  onRefreshBootstrap: () => void;
}

type AdminSection =
  | 'overview'
  | 'users'
  | 'tasks'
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
      userName: string;
    }>
  >([]);
  const [linksList, setLinksList] = useState<OfficialLink[]>([]);
  const [methodsList, setMethodsList] = useState<PaymentMethod[]>([]);
  const [bannersList, setBannersList] = useState<BannerItem[]>([]);
  const [settings, setSettings] = useState<Record<string, unknown>>({});

  // Interactive Forms
  const [scoreReason, setScoreReason] = useState('Manual quality review adjustment');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDesc, setNewTaskDesc] = useState('');
  const [newTaskPlatform, setNewTaskPlatform] = useState<string>('Telegram');
  const [newTaskReward, setNewTaskReward] = useState('0.50');
  const [newTaskUrl, setNewTaskUrl] = useState('https://t.me/');
  const [newTaskSlots, setNewTaskSlots] = useState('100');

  const [newLinkLabel, setNewLinkLabel] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('https://');
  const [newLinkCategory, setNewLinkCategory] = useState('official');

  const [newPmName, setNewPmName] = useState('');
  const [newPmType, setNewPmType] = useState('crypto');
  const [newPmAddress, setNewPmAddress] = useState('');
  const [newPmQr, setNewPmQr] = useState('');

  const [notifTitle, setNotifTitle] = useState('');
  const [notifBody, setNotifBody] = useState('');
  const [bannerTitle, setBannerTitle] = useState('');
  const [bannerSubtitle, setBannerSubtitle] = useState('');

  const [ticketReplyMap, setTicketReplyMap] = useState<Record<number, string>>({});

  const loadSection = async (sec: AdminSection) => {
    setError('');
    try {
      if (sec === 'overview') {
        const res = await authFetch('/api/admin/overview');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setMetrics(data.metrics || {});
        setRecentAudit(data.recentAudit || []);
      } else if (sec === 'users') {
        const res = await authFetch('/api/admin/users');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setUsersList(data.users || []);
      } else if (sec === 'tasks') {
        const res = await authFetch('/api/admin/tasks');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setTasksList(data.tasks || []);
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
        return;
      }
      if (msg) setNotice(msg);
      await loadSection(section);
      onRefreshBootstrap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operation failed.');
    }
  };

  const navItems: Array<{ id: AdminSection; label: string }> = [
    { id: 'overview', label: 'Dashboard' },
    { id: 'users', label: 'Users & Scores' },
    { id: 'tasks', label: 'Tasks & Jobs' },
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

      {/* Overview */}
      {section === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {[
              { label: 'Total Users', value: metrics['totalUsers'] ?? 0 },
              { label: 'Total Wallets', value: `$${(metrics['totalWallets'] ?? 0).toFixed(2)}` },
              { label: 'Active Tasks', value: metrics['activeTasks'] ?? 0 },
              { label: 'Pending AI Reviews', value: metrics['pendingReviews'] ?? 0 },
              { label: 'Pending Deposits', value: metrics['pendingDeposits'] ?? 0 },
              { label: 'Pending Withdrawals', value: metrics['pendingWithdrawals'] ?? 0 },
              { label: 'Open Tickets', value: metrics['openTickets'] ?? 0 },
              { label: 'User Jobs', value: metrics['userJobs'] ?? 0 },
              { label: 'Suspended Users', value: metrics['suspendedUsers'] ?? 0 },
              { label: 'Paid Out', value: `$${(metrics['totalPaidOut'] ?? 0).toFixed(2)}` },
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

      {/* Users, Roles & Honor/Trust Score Manager */}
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
                      Trust: {u.trustScore} · {u.isSuspended ? 'SUSPENDED' : 'Active'}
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

      {/* Tasks & User Jobs */}
      {section === 'tasks' && (
        <div className="space-y-6">
          <div className="glass-panel rounded-2xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-white">Create Official Task</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                placeholder="Task Title"
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white"
              />
              <select
                value={newTaskPlatform}
                onChange={(e) => setNewTaskPlatform(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white"
              >
                {SUPPORTED_PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              <input
                type="url"
                placeholder="Target URL"
                value={newTaskUrl}
                onChange={(e) => setNewTaskUrl(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white"
              />
              <input
                type="number"
                step="0.05"
                placeholder="Reward ($)"
                value={newTaskReward}
                onChange={(e) => setNewTaskReward(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white"
              />
              <input
                type="number"
                placeholder="Slots"
                value={newTaskSlots}
                onChange={(e) => setNewTaskSlots(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white"
              />
              <input
                type="text"
                placeholder="Description"
                value={newTaskDesc}
                onChange={(e) => setNewTaskDesc(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white"
              />
            </div>
            <button
              type="button"
              onClick={() =>
                adminMutation(
                  '/api/admin/tasks',
                  'POST',
                  {
                    title: newTaskTitle,
                    description: newTaskDesc,
                    platform: newTaskPlatform,
                    reward: Number(newTaskReward),
                    targetUrl: newTaskUrl,
                    totalSlots: Number(newTaskSlots),
                    isFeatured: true,
                  },
                  'Task created!',
                )
              }
              className="min-h-[40px] px-4 rounded-xl gold-gradient-btn text-xs font-semibold flex items-center gap-1.5"
            >
              <Plus size={14} />
              <span>Publish Task</span>
            </button>
          </div>

          <div className="space-y-2.5">
            {tasksList.map((t) => (
              <div
                key={t.id}
                className="glass-panel rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate">
                    #{t.id} {t.title} {t.isUserJob ? '(User Job)' : ''}
                  </p>
                  <p className="text-xs text-emerald-300/75 font-mono-num">
                    {t.platform} · ${Number(t.reward).toFixed(2)} · {t.remainingSlots}/{t.totalSlots}{' '}
                    slots · Status: {t.status}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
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
                  <button
                    type="button"
                    onClick={() =>
                      adminMutation(
                        `/api/admin/tasks/${t.id}`,
                        'PATCH',
                        { status: t.status === 'active' ? 'paused' : 'active' },
                        'Task status updated',
                      )
                    }
                    className="min-h-[34px] px-3 rounded-lg border border-emerald-500/25 text-xs text-emerald-100"
                  >
                    {t.status === 'active' ? 'Pause' : 'Activate'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      adminMutation(`/api/admin/tasks/${t.id}`, 'DELETE', undefined, 'Task archived')
                    }
                    className="min-h-[34px] px-2.5 rounded-lg border border-red-400/30 text-xs text-red-300"
                    aria-label="Archive task"
                  >
                    <Trash2 size={14} />
                  </button>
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
                  <a
                    href={safeHref(row.submission.proofMediaUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#F3D37A] underline flex items-center gap-1"
                  >
                    Uploaded Media <ExternalLink size={12} />
                  </a>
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
                <p className="text-xs text-emerald-300/75 font-mono-num">
                  Dest: {withdrawal.destinationAddress} · Honor {userHonorScore} · Status:{' '}
                  {withdrawal.status}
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
          {ticketsList.map(({ ticket, userName }) => (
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

          <div className="space-y-3">
            {methodsList.map((m) => (
              <div key={m.id} className="glass-panel rounded-xl p-4 space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-white">
                      {m.name} ({m.type})
                    </p>
                    <p className="font-mono-num text-xs text-emerald-300/80 break-all">
                      {m.accountAddress}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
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
          <h2 className="text-sm font-bold text-white">Platform Thresholds & Security Rules</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block text-emerald-200 mb-1">Min Honor Score for Withdrawal</label>
              <input
                type="number"
                value={Number(settings['minHonorScoreForWithdraw'] ?? 60)}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, minHonorScoreForWithdraw: Number(e.target.value) }))
                }
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-white font-mono-num"
              />
            </div>
            <div>
              <label className="block text-emerald-200 mb-1">
                Min Honor Score for Auto-Approval
              </label>
              <input
                type="number"
                value={Number(settings['minHonorScoreForAutoApprove'] ?? 70)}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    minHonorScoreForAutoApprove: Number(e.target.value),
                  }))
                }
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-white font-mono-num"
              />
            </div>
            <div>
              <label className="block text-emerald-200 mb-1">
                AI Auto-Approve Confidence (%)
              </label>
              <input
                type="number"
                value={Number(settings['autoApproveConfidenceThreshold'] ?? 80)}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    autoApproveConfidenceThreshold: Number(e.target.value),
                  }))
                }
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-white font-mono-num"
              />
            </div>
            <div>
              <label className="block text-emerald-200 mb-1">Referral Reward ($)</label>
              <input
                type="number"
                step="0.1"
                value={Number(settings['referralRewardAmount'] ?? 1.5)}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, referralRewardAmount: Number(e.target.value) }))
                }
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-white font-mono-num"
              />
            </div>
            <div>
              <label className="block text-emerald-200 mb-1">Daily Bonus ($)</label>
              <input
                type="number"
                step="0.05"
                value={Number(settings['dailyBonusAmount'] ?? 0.35)}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, dailyBonusAmount: Number(e.target.value) }))
                }
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-white font-mono-num"
              />
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-2 min-h-[40px] cursor-pointer text-emerald-100">
                <input
                  type="checkbox"
                  checked={Boolean(settings['requireOfficialChannelForReferral'])}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      requireOfficialChannelForReferral: e.target.checked,
                    }))
                  }
                />
                <span>Require Official Channel for Referral</span>
              </label>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              adminMutation('/api/admin/settings', 'PATCH', settings, 'Platform settings saved!')
            }
            className="min-h-[42px] px-5 rounded-xl gold-gradient-btn text-xs font-semibold"
          >
            Save Settings
          </button>
        </div>
      )}
    </div>
  );
}
