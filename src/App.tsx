import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Bell,
  Briefcase,
  CheckCircle2,
  Crown,
  Headphones,
  Home,
  ListChecks,
  LogIn,
  LogOut,
  Mail,
  Settings,
  Shield,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { AdminPanelView } from './components/AdminPanelView';
import { HomeView } from './components/HomeView';
import { JobsView } from './components/JobsView';
import { ReferralsView } from './components/ReferralsView';
import { SupportAndAiView } from './components/SupportAndAiView';
import { TaskExecutionModal } from './components/TaskExecutionModal';
import { TasksView } from './components/TasksView';
import { WalletView } from './components/WalletView';
import {
  authFetch,
  getCurrentSupabaseUser,
  getTelegramSessionToken,
  initSupabaseClient,
  isSupabaseConfigured,
  logOut,
  onSupabaseAuthChange,
  setTelegramSessionToken,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from './lib/supabase';
import type {
  BootstrapPayload,
  NotificationItem,
  TaskItem,
  UserProfile,
} from './types';

type ActiveTab = 'home' | 'tasks' | 'jobs' | 'wallet' | 'referrals' | 'support' | 'admin';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [walletSubTab, setWalletSubTab] = useState<'history' | 'deposit' | 'withdraw'>('history');
  const [jobsInitialTab, setJobsInitialTab] = useState<'post' | 'submissions' | 'posted'>('post');
  const [jobsViewKey, setJobsViewKey] = useState(0);
  const [walletViewKey, setWalletViewKey] = useState(0);
  const handleHomeNavigate = (tab: string) => {
    if (tab === 'wallet-deposit' || tab === 'wallet-withdraw') {
      setWalletSubTab(tab === 'wallet-deposit' ? 'deposit' : 'withdraw');
      setWalletViewKey((k) => k + 1);
      setActiveTab('wallet');
      return;
    }
    if (tab === 'my-jobs') {
      setJobsInitialTab('posted');
      setJobsViewKey((k) => k + 1);
      setActiveTab('jobs');
      return;
    }
    if (tab === 'jobs') {
      setJobsInitialTab('post');
      setJobsViewKey((k) => k + 1);
    }
    setActiveTab(tab as ActiveTab);
  };
  const [bootstrap, setBootstrap] = useState<BootstrapPayload | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [authReady, setAuthReady] = useState(false);
  const [bootstrapError, setBootstrapError] = useState('');

  const [selectedTask, setSelectedTask] = useState<TaskItem | null>(null);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authDisplayName, setAuthDisplayName] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authMessage, setAuthMessage] = useState('');
  const [authError, setAuthError] = useState('');
  const [supabaseReady, setSupabaseReady] = useState(() => isSupabaseConfigured());

  const loadBootstrap = useCallback(async () => {
    try {
      const hasSession = Boolean(getCurrentSupabaseUser() || getTelegramSessionToken());
      const res = hasSession
        ? await authFetch('/api/bootstrap')
        : await fetch('/api/bootstrap');
      const data = (await res.json()) as BootstrapPayload;
      if (!res.ok || !Array.isArray(data.tasks) || !data.settings) {
        setBootstrapError('App data load হচ্ছে না। Database setup (DATABASE_URL) check করে আবার try করো।');
        return;
      }
      setBootstrapError('');
      if (data.authConfig?.configured) {
        initSupabaseClient(data.authConfig.supabaseUrl, data.authConfig.supabaseAnonKey);
        setSupabaseReady(true);
      }
      setBootstrap(data);
      if (data.user) {
        setUser(data.user);
      }
    } catch (err) {
      console.error('Bootstrap load error:', err);
      setBootstrapError('Network problem — connection check করে আবার try করো।');
    }
  }, []);

  const loadProfileAndNotifications = useCallback(async () => {
    if (!getCurrentSupabaseUser() && !getTelegramSessionToken()) return;
    try {
      const res = await authFetch('/api/me');
      if (!res.ok) return;
      const data = await res.json();
      if (data.user) setUser(data.user);
      if (Array.isArray(data.notifications)) setNotifications(data.notifications);
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    // Capture referral code from URL ?ref= or Telegram start_param
    const params = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const urlRef =
      params.get('ref') ||
      params.get('tgWebAppStartParam') ||
      params.get('startapp') ||
      params.get('start_param') ||
      hashParams.get('tgWebAppStartParam') ||
      hashParams.get('startapp');
    const hashData = hashParams.get('tgWebAppData');
    const hashRef = hashData
      ? new URLSearchParams(hashData).get('start_param')
      : null;
    const pendingRef = urlRef || hashRef;
    if (pendingRef) {
      sessionStorage.setItem('sl_pending_ref', pendingRef);
      localStorage.setItem('sl_pending_ref', pendingRef);
    }

    // Telegram Mini App integration
    const tg = (
      window as unknown as {
        Telegram?: {
          WebApp?: {
            ready?: () => void;
            expand?: () => void;
            initData?: string;
            initDataUnsafe?: {
              start_param?: string;
              user?: { id?: number; username?: string; is_premium?: boolean };
            };
          };
        };
      }
    ).Telegram?.WebApp;

    if (tg) {
      tg.ready?.();
      tg.expand?.();
      if (tg.initDataUnsafe?.start_param) {
        sessionStorage.setItem('sl_pending_ref', tg.initDataUnsafe.start_param);
        localStorage.setItem('sl_pending_ref', tg.initDataUnsafe.start_param);
      }
      if (tg.initData) {
        fetch('/api/auth/telegram', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            initData: tg.initData,
            referralCode: sessionStorage.getItem('sl_pending_ref') || localStorage.getItem('sl_pending_ref') || undefined,
          }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            if (data?.token) {
              setTelegramSessionToken(data.token);
              setUser(data.user);
              const claimCode =
                sessionStorage.getItem('sl_pending_ref') ||
                localStorage.getItem('sl_pending_ref');
              if (claimCode && !data.user?.referredByUserId) {
                authFetch('/api/referrals/claim', {
                  method: 'POST',
                  body: JSON.stringify({ referralCode: claimCode }),
                })
                  .then((r) => r.json())
                  .then((claim) => {
                    if (claim?.applied || claim?.reason === 'already_referred') {
                      sessionStorage.removeItem('sl_pending_ref');
                      localStorage.removeItem('sl_pending_ref');
                    }
                  })
                  .catch(() => {});
              } else if (data.user?.referredByUserId) {
                sessionStorage.removeItem('sl_pending_ref');
                localStorage.removeItem('sl_pending_ref');
              }
              loadBootstrap();
              loadProfileAndNotifications();
            }
          })
          .catch(() => {});
      }
    }

    const unsub = onSupabaseAuthChange(async (sbUser) => {
      setAuthReady(true);
      if (sbUser) {
        try {
          const pendingRef = sessionStorage.getItem('sl_pending_ref') || undefined;
          const res = await authFetch('/api/auth/session', {
            method: 'POST',
            body: JSON.stringify({
              referralCode: pendingRef,
              telegramUser: tg?.initDataUnsafe?.user,
            }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.user) setUser(data.user);
            sessionStorage.removeItem('sl_pending_ref');
          }
          await loadProfileAndNotifications();
        } catch (err) {
          console.error('Session sync failed:', err);
        }
      } else if (!getTelegramSessionToken()) {
        setUser(null);
      }
      await loadBootstrap();
    });

    return () => unsub();
  }, [loadBootstrap, loadProfileAndNotifications]);

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthMessage('');
    if (!authEmail.trim() || !authPassword) {
      setAuthError('Please enter your email and password.');
      return;
    }
    setAuthSubmitting(true);
    try {
      if (authMode === 'signup') {
        const res = await signUpWithEmail(authEmail.trim(), authPassword, authDisplayName.trim() || undefined);
        if (res.needsEmailConfirmation) {
          setAuthMessage('Account created. Check your email inbox to confirm your address before signing in.');
          setAuthSubmitting(false);
          return;
        }
      } else {
        await signInWithEmail(authEmail.trim(), authPassword);
      }
      setShowAuthModal(false);
      setAuthPassword('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError('');
    setAuthMessage('');
    try {
      await signInWithGoogle();
      setShowAuthModal(false);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in failed.');
    }
  };

  const handleSignOut = async () => {
    setTelegramSessionToken(null);
    await logOut();
    setUser(null);
    setNotifications([]);
    setShowSettings(false);
    setActiveTab('home');
    await loadBootstrap();
  };

  const handleOpenNotifications = async () => {
    setShowNotifications((prev) => !prev);
    if (user) {
      try {
        await authFetch('/api/notifications/read', { method: 'POST' });
        setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      } catch {
        // Ignore
      }
    }
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const isAdmin = Boolean(user && user.role !== 'User');

  const navLinks: Array<{ id: ActiveTab; label: string; icon: typeof Home }> = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'tasks', label: 'Tasks', icon: ListChecks },
    { id: 'jobs', label: 'My Job', icon: Briefcase },
    { id: 'wallet', label: 'Wallet', icon: Wallet },
    { id: 'referrals', label: 'Team', icon: Users },
    ...(isAdmin ? [{ id: 'admin' as ActiveTab, label: 'Admin', icon: Shield }] : []),
  ];

  return (
    <div className="min-h-screen bg-[#06130E] text-[#ECFDF5] pb-20 lg:pb-10">
      {/* Top Navigation Bar (Clean 3-Zone Contract) */}
      <header className="sticky top-0 z-40 glass-panel border-b border-emerald-500/15">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Logo & Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 text-left"
          >
            <img
              src="/src/assets/images/sl_global_logo_1797171255880.jpg"
              alt="SL Global Tasks"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-xl object-cover border border-[#D4AF37]/40 shrink-0"
            />
            <span className="font-display text-base sm:text-lg font-bold text-white tracking-tight">
              SL Global Tasks
            </span>
          </button>

          {/* Zone 2: Single-line Desktop Navigation */}
          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-emerald-200/80">
            {navLinks.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`whitespace-nowrap shrink-0 transition-colors py-1 border-b-2 ${
                  activeTab === item.id
                    ? 'text-[#F3D37A] border-[#D4AF37]'
                    : 'border-transparent hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Account Controls & Primary Action */}
          <div className="flex items-center gap-2 shrink-0">
            {user && user.isPremium && (
              <span
                title="Premium Member"
                className="hidden sm:inline-flex items-center gap-1 text-xs font-semibold text-[#F3D37A] mr-1"
              >
                <Crown size={15} />
                <span>Premium</span>
              </span>
            )}

            <button
              type="button"
              onClick={handleOpenNotifications}
              aria-label="Notifications"
              className="relative min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-emerald-200/85 hover:bg-emerald-900/40"
            >
              <Bell size={18} />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#D4AF37] text-[#06130E] text-[10px] font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowSettings(true)}
              aria-label="Profile" title="Profile"
              className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-emerald-200/85 hover:bg-emerald-900/40"
            >
              <Settings size={18} />
            </button>

            {user ? (
              <button
                type="button"
                onClick={() => setShowSettings(true)}
                className="flex items-center gap-2 pl-1 pr-2.5 py-1 rounded-xl border border-[#D4AF37]/30 bg-[#0B1F17] whitespace-nowrap shrink-0"
              >
                <img
                  src={
                    user.avatarUrl ||
                    '/src/assets/images/sl_default_avatar_1797171255504.jpg'
                  }
                  alt={user.displayName}
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-lg object-cover"
                />
                <span className="text-xs font-bold text-white">Profile</span>
                <span className="font-mono-num text-xs font-semibold text-[#F3D37A]">
                  ${Number(user.walletBalance).toFixed(2)}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                disabled={!authReady}
                className="min-h-[40px] px-4 rounded-xl gold-gradient-btn text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <LogIn size={14} />
                <span>Sign In</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {!bootstrap ? (
          <div className="glass-panel rounded-2xl p-10 text-center text-sm text-emerald-200/80">
            {bootstrapError ? (
              <>
                <p className="text-base font-semibold text-[#F3D37A]">SL Global Tasks</p>
                <p className="mt-2">{bootstrapError}</p>
                <button type="button" onClick={() => { setBootstrapError(''); loadBootstrap(); }} className="mt-4 px-5 py-2.5 rounded-xl gold-gradient-btn text-xs font-semibold">আবার Try করো</button>
              </>
            ) : (
              <div className="py-10 flex flex-col items-center gap-5 sl-fade-up">
                <div className="relative w-24 h-24">
                  <div className="absolute inset-0 rounded-full border-2 border-[#D4AF37]/25" />
                  <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-[#F3D37A] sl-spin" />
                  <img src="/src/assets/images/sl_global_logo_1797171255880.jpg" alt="SL Global Tasks" className="absolute inset-2 w-20 h-20 rounded-full object-cover" />
                </div>
                <div>
                  <p className="font-display text-xl font-bold text-white">SL Global Tasks</p>
                  <p className="text-xs text-emerald-300/80 mt-1">Loading your dashboard…</p>
                </div>
                <div className="w-52 h-1.5 rounded-full bg-emerald-950 overflow-hidden">
                  <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-emerald-400 to-[#F3D37A] sl-loadbar" />
                </div>
              </div>
            )}
          </div>
        ) : activeTab === 'home' ? (
          <HomeView
            bootstrap={bootstrap}
            user={user}
            onNavigate={handleHomeNavigate}
            onStartTask={(task) => setSelectedTask(task)}
            onRefresh={() => {
              loadBootstrap();
              loadProfileAndNotifications();
            }}
            onRequireAuth={() => setShowAuthModal(true)}
          />
        ) : activeTab === 'tasks' ? (
          <TasksView
            tasks={bootstrap.tasks}
            user={user}
            onStartTask={(task) => setSelectedTask(task)}
            onGoPostJob={() => setActiveTab('jobs')}
          />
        ) : activeTab === 'jobs' ? (
          <JobsView
            key={jobsViewKey}
            initialTab={jobsInitialTab}
            user={user}
            categories={bootstrap.socialCategories}
            jobFeePercent={bootstrap.settings.jobFeePercent ?? 10}
            onRequireAuth={() => setShowAuthModal(true)}
            onRefresh={() => {
              loadBootstrap();
              loadProfileAndNotifications();
            }}
          />
        ) : activeTab === 'wallet' ? (
          <WalletView
            key={walletViewKey}
            initialSubTab={walletSubTab}
            user={user}
            onRequireAuth={() => setShowAuthModal(true)}
            onRefresh={() => {
              loadBootstrap();
              loadProfileAndNotifications();
            }}
          />
        ) : activeTab === 'referrals' ? (
          <ReferralsView user={user} onRequireAuth={() => setShowAuthModal(true)} />
        ) : activeTab === 'support' ? (
          <SupportAndAiView user={user} onRequireAuth={() => setShowAuthModal(true)} />
        ) : activeTab === 'admin' && isAdmin && user ? (
          <AdminPanelView
            currentUser={user}
            onRefreshBootstrap={() => {
              loadBootstrap();
              loadProfileAndNotifications();
            }}
          />
        ) : null}
      </main>

      {/* Mobile Thumb-Zone Bottom Tab Bar */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 glass-panel border-t border-emerald-500/20">
        <div
          className={`grid ${isAdmin ? 'grid-cols-7' : 'grid-cols-6'} items-center h-16 px-0.5`}
        >
          {[
            { id: 'home', label: 'Home', icon: Home },
            { id: 'tasks', label: 'Tasks', icon: ListChecks },
            { id: 'jobs', label: 'My Job', icon: Briefcase },
            { id: 'wallet', label: 'Wallet', icon: Wallet },
            { id: 'referrals', label: 'Team', icon: Users },
            ...(isAdmin ? [{ id: 'admin' as ActiveTab, label: 'Admin', icon: Shield }] : []),
            { id: 'profile', label: 'Profile', icon: User },
          ].map((item) => {
            const Icon = item.icon;
            const active = item.id === 'profile' ? showSettings : activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => (item.id === 'profile' ? setShowSettings(true) : setActiveTab(item.id as ActiveTab))}
                className={`flex flex-col items-center justify-center min-h-[44px] ${
                  active ? 'text-[#F3D37A]' : 'text-emerald-200/70'
                }`}
              >
                <Icon size={20} />
                <span className="text-[9px] font-medium mt-1 whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Task Execution Modal (Open -> Continue -> Proof -> AI Verification -> Reward) */}
      <TaskExecutionModal
        task={selectedTask}
        continueDelaySeconds={bootstrap?.settings.continueDelaySeconds ?? 5}
        isAuthenticated={Boolean(user)}
        onRequireAuth={() => {
          setSelectedTask(null);
          setShowAuthModal(true);
        }}
        onClose={() => setSelectedTask(null)}
        onCompleted={() => {
          loadBootstrap();
          loadProfileAndNotifications();
        }}
      />

      {/* Notifications Drawer */}
      {showNotifications && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm">
          <div className="glass-panel w-full max-w-sm h-full p-5 flex flex-col justify-between overflow-y-auto">
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-emerald-500/15">
                <h2 className="text-base font-bold text-white">Notifications</h2>
                <button
                  type="button"
                  onClick={() => setShowNotifications(false)}
                  className="p-2 rounded-lg text-emerald-200 hover:bg-emerald-900/40"
                >
                  <X size={18} />
                </button>
              </div>
              {notifications.length === 0 ? (
                <p className="text-xs text-emerald-300/75 py-6 text-center">
                  No notifications yet.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {notifications.map((n) => (
                    <div key={n.id} className="glass-card-subtle rounded-xl p-3 text-xs space-y-1">
                      <p className="font-semibold text-[#F3D37A]">{n.title}</p>
                      <p className="text-emerald-100/90">{n.body}</p>
                      <p className="text-[10px] text-emerald-300/60">
                        {new Date(n.createdAt).toLocaleString()}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Profile — full-screen page */}
      {showSettings && (
        <div className="fixed inset-0 z-50 bg-[#04120C] overflow-y-auto sl-fade-up">
          <div className="w-full max-w-2xl mx-auto min-h-full p-5 sm:p-8 space-y-5 pb-24">
            <div className="flex items-center justify-between border-b border-emerald-500/15 pb-3">
              <h2 className="text-xl font-bold text-white">My Profile</h2>
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                className="min-h-[44px] px-4 rounded-xl border border-emerald-500/25 bg-emerald-950/60 text-xs font-semibold text-emerald-100"
              >
                ← Back
              </button>
            </div>

            {user ? (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <img
                    src={
                      user.avatarUrl ||
                      '/src/assets/images/sl_default_avatar_1797171255504.jpg'
                    }
                    alt={user.displayName}
                    referrerPolicy="no-referrer"
                    className="w-20 h-20 rounded-2xl object-cover border-2 border-[#D4AF37]/50"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-white truncate">{user.displayName}</p>
                    <p className="text-xs text-emerald-300/75 truncate">
                      {user.email || user.telegramUsername || user.uid}
                    </p>
                    <p className="text-xs text-[#F3D37A] font-medium mt-0.5">
                      Role: {user.role} {user.isPremium ? '· Premium' : ''}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="glass-card-subtle rounded-xl p-3 col-span-2"><p className="text-emerald-300/75">Honor Score</p><p className="font-mono-num text-xl font-bold text-white mt-0.5">{user.honorScore} / 100</p></div>
                  <div className="glass-card-subtle rounded-xl p-3"><p className="text-emerald-300/75">Balance</p><p className="font-mono-num text-xl font-bold text-white mt-0.5">${Number(user.walletBalance).toFixed(2)}</p></div>
                  <div className="glass-card-subtle rounded-xl p-3"><p className="text-emerald-300/75">Total Referral</p><p className="font-mono-num text-xl font-bold text-white mt-0.5">{user.referralCount ?? bootstrap?.stats.myTotalReferrals ?? 0}</p></div>
                </div>
                <div className="space-y-2">
                  <p className="text-xs font-bold text-white">Withdrawal History</p>
                  {(user.withdrawalHistory || []).length === 0 ? <p className="text-xs text-emerald-300/75">No withdrawals yet.</p> : (user.withdrawalHistory || []).map((w) => (
                    <div key={w.id} className="glass-card-subtle rounded-xl px-3 py-2 flex items-center justify-between text-xs"><span className="text-emerald-100">{w.methodName || 'Withdrawal'} · {new Date(w.createdAt).toLocaleDateString()}</span><span className="font-mono-num text-[#F3D37A]">${Number(w.amount).toFixed(2)} · {w.status}</span></div>
                  ))}
                </div>

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowSettings(false);
                      setActiveTab('referrals');
                    }}
                    className="w-full min-h-[42px] rounded-xl border border-emerald-500/25 text-xs font-semibold text-emerald-100 hover:bg-emerald-900/30"
                  >
                    Manage Referrals ({user.referralCode})
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowSettings(false);
                        setActiveTab('admin');
                      }}
                      className="w-full min-h-[42px] rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/15 text-xs font-semibold text-[#F3D37A]"
                    >
                      Open Admin Control Center
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="w-full min-h-[42px] rounded-xl border border-red-400/30 bg-red-950/30 text-xs font-semibold text-red-200 flex items-center justify-center gap-2"
                  >
                    <LogOut size={14} />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="text-center space-y-4">
                <p className="text-xs text-emerald-200/80">
                  Sign in with Google or launch from Telegram to sync your wallet, tasks, and
                  referrals.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setShowSettings(false);
                    setShowAuthModal(true);
                  }}
                  className="w-full min-h-[44px] rounded-xl gold-gradient-btn text-xs font-semibold"
                >
                  Sign In
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Auth Modal */}
      {showAuthModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="glass-panel w-full max-w-md rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img
                  src="/src/assets/images/sl_global_logo_1797171255880.jpg"
                  alt="SL Global Tasks"
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-xl object-cover border border-[#D4AF37]/40"
                />
                <h2 className="text-lg font-bold text-white">Sign in to SL Global Tasks</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowAuthModal(false)}
                className="p-1.5 rounded-lg text-emerald-200 hover:bg-emerald-900/40"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-2 text-xs text-emerald-200/80">
              <p className="flex items-center gap-2">
                <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                <span>Supabase Auth & Telegram Mini App session protection</span>
              </p>
              <p className="flex items-center gap-2">
                <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                <span>Protected wallet, job escrow, and Honor Score tracking</span>
              </p>
            </div>

            {!supabaseReady && (
              <div className="text-xs text-amber-200 bg-amber-950/40 border border-amber-400/30 rounded-xl p-3">
                Supabase Auth is not configured yet. Add <span className="font-mono">SUPABASE_URL</span> and{' '}
                <span className="font-mono">SUPABASE_ANON_KEY</span> to your environment variables.
              </div>
            )}

            {authError && (
              <p className="text-xs text-red-300 bg-red-950/40 border border-red-400/30 rounded-xl p-3">
                {authError}
              </p>
            )}

            {authMessage && (
              <p className="text-xs text-emerald-200 bg-emerald-950/50 border border-emerald-400/30 rounded-xl p-3">
                {authMessage}
              </p>
            )}

            <div className="flex rounded-xl bg-[#071A13] p-1 border border-emerald-500/20 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('signin');
                  setAuthError('');
                  setAuthMessage('');
                }}
                className={`flex-1 py-2 rounded-lg transition-colors ${
                  authMode === 'signin'
                    ? 'bg-[#D4AF37] text-[#06130E]'
                    : 'text-emerald-200/75 hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('signup');
                  setAuthError('');
                  setAuthMessage('');
                }}
                className={`flex-1 py-2 rounded-lg transition-colors ${
                  authMode === 'signup'
                    ? 'bg-[#D4AF37] text-[#06130E]'
                    : 'text-emerald-200/75 hover:text-white'
                }`}
              >
                Create Account
              </button>
            </div>

            <form onSubmit={handleEmailAuth} className="space-y-3">
              {authMode === 'signup' && (
                <input
                  type="text"
                  value={authDisplayName}
                  onChange={(e) => setAuthDisplayName(e.target.value)}
                  placeholder="Display Name (optional)"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#071A13] border border-emerald-500/25 text-sm text-white placeholder:text-emerald-300/45 focus:outline-none focus:border-[#D4AF37]"
                />
              )}
              <input
                type="email"
                required
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="Email address"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#071A13] border border-emerald-500/25 text-sm text-white placeholder:text-emerald-300/45 focus:outline-none focus:border-[#D4AF37]"
              />
              <input
                type="password"
                required
                minLength={6}
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder="Password (min. 6 characters)"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#071A13] border border-emerald-500/25 text-sm text-white placeholder:text-emerald-300/45 focus:outline-none focus:border-[#D4AF37]"
              />
              <button
                type="submit"
                disabled={authSubmitting || !supabaseReady}
                className="w-full min-h-[46px] rounded-xl gold-gradient-btn text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Mail size={16} />
                <span>
                  {authSubmitting
                    ? 'Please wait...'
                    : authMode === 'signin'
                      ? 'Sign In with Email'
                      : 'Create Supabase Account'}
                </span>
              </button>
            </form>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-emerald-500/20" />
              <span className="px-3 text-[11px] uppercase tracking-wider text-emerald-300/60">
                or
              </span>
              <div className="flex-grow border-t border-emerald-500/20" />
            </div>

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={!supabaseReady}
              className="w-full min-h-[44px] rounded-xl border border-[#D4AF37]/40 bg-[#0B1F17] hover:bg-emerald-950/60 text-sm font-semibold text-[#F3D37A] flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <LogIn size={16} />
              <span>Continue with Google</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
