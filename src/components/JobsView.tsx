import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Edit3,
  Loader2,
  Pause,
  Play,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { authFetch } from '../lib/supabase';
import {
  SOCIAL_TASK_TYPES_BY_PLATFORM,
  SUPPORTED_PLATFORMS,
  USD_REWARD_PRESETS,
  type SocialCategoryItem,
  type TaskItem,
  type UserProfile,
} from '../types';
import { PlatformIcon } from './PlatformIcon';

interface JobsViewProps {
  user: UserProfile | null;
  categories?: SocialCategoryItem[];
  onRequireAuth: () => void;
  onRefresh: () => void;
}

export function JobsView({ user, categories, onRequireAuth, onRefresh }: JobsViewProps) {
  const [tab, setTab] = useState<'post' | 'my-jobs'>('post');
  const [myJobs, setMyJobs] = useState<TaskItem[]>([]);
  const [loadingJobs, setLoadingJobs] = useState(false);

  const [editingJobId, setEditingJobId] = useState<number | null>(null);
  const [platform, setPlatform] = useState<string>('TikTok');
  const [taskType, setTaskType] = useState<string>('Follow');
  const [targetHandle, setTargetHandle] = useState('');
  const [targetUrl, setTargetUrl] = useState('https://www.tiktok.com/@');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Social Growth');
  const [rewardPerUser, setRewardPerUser] = useState('0.10');
  const [isCustomReward, setIsCustomReward] = useState(false);
  const [totalSlots, setTotalSlots] = useState('25');
  const [country, setCountry] = useState('Global');
  const [language, setLanguage] = useState('English');
  const [deadline, setDeadline] = useState('');
  const [proofType, setProofType] = useState('screenshot');
  const [mediaImageUrl, setMediaImageUrl] = useState('');
  const [mediaVideoUrl, setMediaVideoUrl] = useState('');
  const [uploadingMedia, setUploadingMedia] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const platformTaskTypes = SOCIAL_TASK_TYPES_BY_PLATFORM[platform] || ['Follow', 'Like', 'Comment', 'Share'];
  const activeCategories =
    categories && categories.length > 0
      ? categories
      : [
          { id: 'social_growth', name: 'Social Growth', description: '', isEnabled: true },
          { id: 'video_engagement', name: 'Video Engagement', description: '', isEnabled: true },
          { id: 'community', name: 'Community', description: '', isEnabled: true },
          { id: 'content_virality', name: 'Content & Virality', description: '', isEnabled: true },
        ];

  const computedBudget =
    (Number(rewardPerUser) || 0) * Math.max(0, Math.floor(Number(totalSlots) || 0));

  const handlePlatformChange = (nextPlatform: string) => {
    setPlatform(nextPlatform);
    const availableTypes = SOCIAL_TASK_TYPES_BY_PLATFORM[nextPlatform] || ['Follow'];
    setTaskType(availableTypes[0]);
    const urlHints: Record<string, string> = {
      TikTok: 'https://www.tiktok.com/@',
      YouTube: 'https://www.youtube.com/@',
      Facebook: 'https://www.facebook.com/',
      Instagram: 'https://www.instagram.com/',
      X: 'https://x.com/',
      Telegram: 'https://t.me/',
      WhatsApp: 'https://whatsapp.com/channel/',
      Discord: 'https://discord.gg/',
      Reddit: 'https://www.reddit.com/r/',
      LinkedIn: 'https://www.linkedin.com/company/',
    };
    if (!editingJobId && urlHints[nextPlatform]) {
      setTargetUrl(urlHints[nextPlatform]);
    }
  };

  const loadMyJobs = async () => {
    if (!user) return;
    setLoadingJobs(true);
    try {
      const res = await authFetch('/api/jobs/mine');
      const data = await res.json();
      if (Array.isArray(data.jobs)) setMyJobs(data.jobs);
    } catch {
      // Ignore
    } finally {
      setLoadingJobs(false);
    }
  };

  useEffect(() => {
    if (user && tab === 'my-jobs') {
      loadMyJobs();
    }
  }, [user, tab]);

  const handleUploadAsset = async (file: File | undefined, kind: 'image' | 'video') => {
    if (!file || !user) return;
    setUploadingMedia(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await authFetch('/api/upload', { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Upload failed.');
        return;
      }
      if (kind === 'image') setMediaImageUrl(data.url);
      else setMediaVideoUrl(data.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploadingMedia(false);
    }
  };

  const resetForm = () => {
    setEditingJobId(null);
    setTitle('');
    setTargetHandle('');
    setDescription('');
    setRewardPerUser('0.10');
    setIsCustomReward(false);
    setTotalSlots('25');
    setTargetUrl('https://www.tiktok.com/@');
    setMediaImageUrl('');
    setMediaVideoUrl('');
  };

  const handleSaveOrPublish = async (publish: boolean) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setError('');
    setSuccess('');

    if (publish && Number(user.walletBalance) < computedBudget) {
      setError(
        `Insufficient USD wallet balance: Campaign requires $${computedBudget.toFixed(2)} USD, but your balance is $${Number(user.walletBalance).toFixed(2)} USD. Deposit funds or save as draft.`,
      );
      return;
    }

    setBusy(true);
    try {
      if (editingJobId) {
        const res = await authFetch(`/api/jobs/${editingJobId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            action: publish ? 'publish' : 'edit',
            title,
            description,
            rewardPerUser: Number(rewardPerUser),
            totalSlots: Number(totalSlots),
            country,
            language,
            deadline,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || 'Failed to update draft.');
          return;
        }
        setSuccess(publish ? 'Draft published and USD budget deducted!' : 'Draft updated.');
      } else {
        const res = await authFetch('/api/jobs', {
          method: 'POST',
          body: JSON.stringify({
            title: title.trim() || `${platform} ${taskType} — ${targetHandle || targetUrl}`,
            description,
            instructions: description,
            platform,
            taskType,
            targetHandle,
            category,
            rewardPerUser: Number(rewardPerUser),
            totalSlots: Number(totalSlots),
            targetUrl,
            proofType,
            country,
            language,
            deadline,
            mediaImageUrl,
            mediaVideoUrl,
            publish,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || 'Failed to create task campaign.');
          return;
        }
        setSuccess(
          publish
            ? data.job?.status === 'pending_approval'
              ? `Task submitted for admin approval! $${computedBudget.toFixed(2)} USD reserved from wallet.`
              : `Task published live! $${computedBudget.toFixed(2)} USD deducted into campaign escrow.`
            : 'Saved to My Jobs as Draft.',
        );
      }
      resetForm();
      onRefresh();
      await loadMyJobs();
      setTab('my-jobs');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleJobAction = async (
    jobId: number,
    action: 'publish' | 'pause' | 'resume' | 'cancel',
  ) => {
    setError('');
    setSuccess('');
    try {
      const res = await authFetch(`/api/jobs/${jobId}`, {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Action failed.');
        return;
      }
      setSuccess(`Job ${action} completed.`);
      onRefresh();
      await loadMyJobs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    }
  };

  const handleEditDraft = (job: TaskItem) => {
    setEditingJobId(job.id);
    setTitle(job.title);
    setDescription(job.description);
    setPlatform(job.platform);
    setTaskType(job.taskType || 'Follow');
    setTargetHandle(job.targetHandle || '');
    setCategory(job.category);
    setRewardPerUser(Number(job.reward).toFixed(2));
    setIsCustomReward(!USD_REWARD_PRESETS.some((p) => Number(p) === Number(job.reward)));
    setTotalSlots(String(job.totalSlots));
    setTargetUrl(job.targetUrl);
    setCountry(job.country);
    setLanguage(job.language);
    setDeadline(job.deadline);
    setProofType(job.proofType);
    setTab('post');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Social Task Marketplace — Post Job</h1>
          <p className="text-xs text-emerald-300/75">
            Launch USD-funded social growth campaigns across TikTok, YouTube, Facebook, Instagram,
            Telegram, X, and more.
          </p>
        </div>

        <div className="flex items-center p-1 rounded-xl bg-[#0B1F17] border border-emerald-500/20 self-start">
          <button
            type="button"
            onClick={() => setTab('post')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap ${
              tab === 'post'
                ? 'bg-[#D4AF37] text-[#06130E]'
                : 'text-emerald-200/80 hover:text-white'
            }`}
          >
            <Plus size={14} />
            <span>Post Task</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('my-jobs')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap ${
              tab === 'my-jobs'
                ? 'bg-[#D4AF37] text-[#06130E]'
                : 'text-emerald-200/80 hover:text-white'
            }`}
          >
            My Posted Tasks
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl border border-red-400/35 bg-red-950/40 text-red-200 text-xs flex items-start gap-2">
          <AlertTriangle size={16} className="shrink-0 mt-0.5 text-red-300" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="p-3.5 rounded-xl border border-emerald-400/35 bg-emerald-950/40 text-emerald-200 text-xs">
          {success}
        </div>
      )}

      {tab === 'post' ? (
        <div className="glass-panel rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-emerald-500/15 pb-3">
            <h2 className="text-base font-bold text-white">
              {editingJobId ? `Editing Draft #${editingJobId}` : 'Create Social Media Task (USD)'}
            </h2>
            <span className="text-xs text-emerald-200/80 font-mono-num">
              USD Wallet: ${user ? Number(user.walletBalance).toFixed(2) : '0.00'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-emerald-200 mb-1.5">Platform</label>
              <select
                value={platform}
                onChange={(e) => handlePlatformChange(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
              >
                {SUPPORTED_PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-emerald-200 mb-1.5">Task Type</label>
              <select
                value={taskType}
                onChange={(e) => setTaskType(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
              >
                {platformTaskTypes.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-emerald-200 mb-1.5">
                Username / Page / Channel Handle
              </label>
              <input
                type="text"
                value={targetHandle}
                onChange={(e) => setTargetHandle(e.target.value)}
                placeholder="e.g. @random_username"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#06130E] border border-emerald-500/25 text-sm font-mono-num text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-emerald-200 mb-1.5">
                Page / Channel / Video URL
              </label>
              <input
                type="url"
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="https://..."
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#06130E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-emerald-200 mb-1.5">Task Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={`e.g. ${platform} ${taskType} — ${targetHandle || '@username'}`}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#06130E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-emerald-200 mb-1.5">
                Instructions for Workers
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Explain exact steps to complete this task and what proof screenshot/URL is required..."
                className="w-full p-3.5 rounded-xl bg-[#06130E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            {/* USD Reward Preset Selector + Custom Amount */}
            <div className="md:col-span-2 space-y-2">
              <label className="block text-xs font-medium text-emerald-200">
                Reward per Worker (USD $)
              </label>
              <div className="flex flex-wrap gap-2">
                {USD_REWARD_PRESETS.map((preset) => {
                  const active = !isCustomReward && Number(rewardPerUser) === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setIsCustomReward(false);
                        setRewardPerUser(preset.toFixed(2));
                      }}
                      className={`px-3.5 py-2 rounded-xl text-xs font-mono-num font-semibold border transition-colors ${
                        active
                          ? 'border-[#D4AF37] bg-[#D4AF37] text-[#06130E]'
                          : 'border-emerald-500/25 bg-[#06130E] text-emerald-100 hover:border-[#D4AF37]/50'
                      }`}
                    >
                      ${preset.toFixed(2)}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setIsCustomReward(true)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                    isCustomReward
                      ? 'border-[#D4AF37] bg-[#D4AF37] text-[#06130E]'
                      : 'border-emerald-500/25 bg-[#06130E] text-emerald-100 hover:border-[#D4AF37]/50'
                  }`}
                >
                  Custom Amount
                </button>
              </div>
              {isCustomReward && (
                <input
                  type="number"
                  step="0.05"
                  min="0.05"
                  value={rewardPerUser}
                  onChange={(e) => setRewardPerUser(e.target.value)}
                  placeholder="Enter custom USD reward (min $0.05)"
                  className="w-full sm:w-64 min-h-[42px] px-3.5 rounded-xl bg-[#06130E] border border-[#D4AF37]/40 text-sm font-mono-num text-white focus:outline-none focus:border-[#D4AF37]"
                />
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-emerald-200 mb-1.5">
                Total Workers (Slots)
              </label>
              <input
                type="number"
                min="1"
                value={totalSlots}
                onChange={(e) => setTotalSlots(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#06130E] border border-emerald-500/25 text-sm font-mono-num text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-emerald-200 mb-1.5">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
              >
                {activeCategories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-emerald-200 mb-1.5">
                Required Proof Type
              </label>
              <select
                value={proofType}
                onChange={(e) => setProofType(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
              >
                <option value="screenshot">Screenshot</option>
                <option value="image">Image</option>
                <option value="video">Video</option>
                <option value="url">URL</option>
                <option value="text">Text</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-emerald-200 mb-1.5">Deadline</label>
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#06130E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-emerald-200 mb-1.5">Country</label>
              <input
                type="text"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#06130E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div className="flex items-end gap-3">
              <label className="flex-1 min-h-[44px] px-3 rounded-xl border border-emerald-500/25 bg-[#06130E] text-xs text-emerald-200 flex items-center justify-center gap-2 cursor-pointer hover:border-[#D4AF37]">
                <Upload size={14} />
                <span>{mediaImageUrl ? 'Image Attached' : 'Upload Image'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleUploadAsset(e.target.files?.[0], 'image')}
                />
              </label>
              <label className="flex-1 min-h-[44px] px-3 rounded-xl border border-emerald-500/25 bg-[#06130E] text-xs text-emerald-200 flex items-center justify-center gap-2 cursor-pointer hover:border-[#D4AF37]">
                <Upload size={14} />
                <span>{mediaVideoUrl ? 'Video Attached' : 'Upload Video'}</span>
                <input
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => handleUploadAsset(e.target.files?.[0], 'video')}
                />
              </label>
            </div>
          </div>

          <div className="glass-card-subtle rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs text-emerald-300/75">Total Budget (Deducted from USD Wallet)</p>
              <p className="font-mono-num text-2xl font-bold text-[#F3D37A]">
                ${computedBudget.toFixed(2)} USD
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={busy || uploadingMedia}
                onClick={() => handleSaveOrPublish(false)}
                className="min-h-[44px] px-4 rounded-xl border border-emerald-500/25 bg-emerald-950/60 text-xs font-semibold text-emerald-100 hover:bg-emerald-900/40 whitespace-nowrap"
              >
                Save Draft
              </button>
              <button
                type="button"
                disabled={busy || uploadingMedia}
                onClick={() => handleSaveOrPublish(true)}
                className="min-h-[44px] px-5 rounded-xl gold-gradient-btn text-xs font-semibold flex items-center gap-2 whitespace-nowrap"
              >
                {busy && <Loader2 size={15} className="animate-spin" />}
                <span>Publish & Deduct ${computedBudget.toFixed(2)}</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {!user ? (
            <div className="glass-panel rounded-2xl p-6 text-center space-y-3">
              <p className="text-sm text-emerald-100">Sign in to manage your posted jobs.</p>
              <button
                type="button"
                onClick={onRequireAuth}
                className="min-h-[42px] px-5 rounded-xl gold-gradient-btn text-xs font-semibold"
              >
                Sign In
              </button>
            </div>
          ) : loadingJobs ? (
            <div className="glass-panel rounded-2xl p-6 text-center text-sm text-emerald-200">
              Loading your campaigns...
            </div>
          ) : myJobs.length === 0 ? (
            <div className="glass-panel rounded-2xl p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-white">No social tasks posted yet</p>
              <button
                type="button"
                onClick={() => setTab('post')}
                className="min-h-[42px] px-4 rounded-xl gold-gradient-btn text-xs font-semibold"
              >
                Create First Social Task
              </button>
            </div>
          ) : (
            myJobs.map((job) => (
              <div key={job.id} className="glass-panel rounded-2xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <PlatformIcon platform={job.platform} />
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold text-white truncate">{job.title}</h3>
                      <p className="text-xs text-emerald-300/75 font-mono-num">
                        {job.platform} · {job.taskType || 'Follow'} ·{' '}
                        <span className="text-[#F3D37A] capitalize">
                          {job.status.replace('_', ' ')}
                        </span>{' '}
                        · {job.participantCount}/{job.totalSlots} workers · Budget Left $
                        {Number(job.budgetRemaining).toFixed(2)} USD
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {job.status === 'draft' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleEditDraft(job)}
                          className="min-h-[38px] px-3 rounded-lg border border-emerald-500/25 text-xs font-medium text-emerald-100 flex items-center gap-1.5"
                        >
                          <Edit3 size={14} />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleJobAction(job.id, 'publish')}
                          className="min-h-[38px] px-3 rounded-lg gold-gradient-btn text-xs font-semibold"
                        >
                          Publish
                        </button>
                      </>
                    )}
                    {job.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => handleJobAction(job.id, 'pause')}
                        className="min-h-[38px] px-3 rounded-lg border border-[#D4AF37]/35 text-xs font-medium text-[#F3D37A] flex items-center gap-1.5"
                      >
                        <Pause size={14} />
                        <span>Pause</span>
                      </button>
                    )}
                    {job.status === 'paused' && (
                      <button
                        type="button"
                        onClick={() => handleJobAction(job.id, 'resume')}
                        className="min-h-[38px] px-3 rounded-lg border border-emerald-400/35 text-xs font-medium text-emerald-300 flex items-center gap-1.5"
                      >
                        <Play size={14} />
                        <span>Resume</span>
                      </button>
                    )}
                    {(job.status === 'active' ||
                      job.status === 'paused' ||
                      job.status === 'pending_approval' ||
                      job.status === 'draft') && (
                      <button
                        type="button"
                        onClick={() => handleJobAction(job.id, 'cancel')}
                        className="min-h-[38px] px-3 rounded-lg border border-red-400/30 text-xs font-medium text-red-300 flex items-center gap-1.5"
                      >
                        <Trash2 size={14} />
                        <span>Cancel & Refund</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
