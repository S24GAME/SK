import { useEffect, useRef, useState } from 'react';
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
  type SubmissionItem,
  type TaskItem,
  type UserProfile,
} from '../types';
import { PlatformIcon } from './PlatformIcon';
import { MediaAttachment, VideoAttachment } from './VideoAttachment';
import { SuccessPopup, type PopupState } from './SuccessPopup';

interface JobsViewProps {
  user: UserProfile | null;
  categories?: SocialCategoryItem[];
  jobFeePercent?: number;
  initialTab?: 'post' | 'submissions' | 'posted';
  onRequireAuth: () => void;
  onRefresh: () => void;
}

interface MySubmissionRow {
  submission: SubmissionItem;
  taskTitle: string;
  taskPlatform: string;
  taskReward: number;
}

async function parseJsonSafe(res: Response): Promise<any> {
  try {
    return await res.json();
  } catch {
    return { error: `Server error (${res.status}). Please try again in a moment.` };
  }
}

interface PostedSubmissionRow {
  submission: SubmissionItem;
  workerName: string;
  workerAvatarUrl: string;
  workerHonorScore: number;
}

export function JobsView({ user, categories, jobFeePercent = 10, initialTab, onRequireAuth, onRefresh }: JobsViewProps) {
  const [tab, setTab] = useState<'post' | 'submissions' | 'posted'>(initialTab || 'post');
  const [myJobs, setMyJobs] = useState<TaskItem[]>([]);
  const [loadingJobs, setLoadingJobs] = useState(false);
  const [mySubmissions, setMySubmissions] = useState<MySubmissionRow[]>([]);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);
  const [openJobId, setOpenJobId] = useState<number | null>(null);
  const [postedSubs, setPostedSubs] = useState<Record<number, PostedSubmissionRow[]>>({});
  const [loadingPostedSubs, setLoadingPostedSubs] = useState(false);
  const [reviewBusyId, setReviewBusyId] = useState<number | null>(null);
  const [adminMsgFor, setAdminMsgFor] = useState<number | null>(null);
  const [adminMsgText, setAdminMsgText] = useState('');
  const [adminMsgBusy, setAdminMsgBusy] = useState(false);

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
  const bannerRef = useRef<HTMLDivElement | null>(null);
  const [popup, setPopup] = useState<PopupState | null>(null);

  // The form is long and Publish sits at the bottom, so an error banner at
  // the top is off-screen in the Mini App — publishing looked like it did
  // nothing. Always scroll the result message into view.
  useEffect(() => {
    if (error || success) {
      bannerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [error, success]);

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
  const computedFee = (computedBudget * Math.max(0, jobFeePercent)) / 100;
  const computedTotal = computedBudget + computedFee;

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

  const loadMySubmissions = async () => {
    if (!user) return;
    setLoadingSubmissions(true);
    try {
      const res = await authFetch('/api/submissions/mine');
      const data = await res.json();
      if (Array.isArray(data.submissions)) setMySubmissions(data.submissions);
    } catch {
      // Ignore
    } finally {
      setLoadingSubmissions(false);
    }
  };

  const loadPostedSubmissions = async (jobId: number) => {
    setLoadingPostedSubs(true);
    try {
      const res = await authFetch(`/api/jobs/${jobId}/submissions`);
      const data = await res.json();
      if (Array.isArray(data.submissions)) {
        setPostedSubs((prev) => ({ ...prev, [jobId]: data.submissions }));
      } else if (data.error) {
        setError(data.error);
      }
    } catch {
      // Ignore
    } finally {
      setLoadingPostedSubs(false);
    }
  };

  const toggleJobSubmissions = (jobId: number) => {
    if (openJobId === jobId) {
      setOpenJobId(null);
      return;
    }
    setOpenJobId(jobId);
    loadPostedSubmissions(jobId);
  };

  const reviewSubmission = async (jobId: number, submissionId: number, decision: 'approve' | 'reject') => {
    setError('');
    setSuccess('');
    setReviewBusyId(submissionId);
    try {
      const res = await authFetch(`/api/jobs/${jobId}/submissions/${submissionId}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Review failed.');
        return;
      }
      setSuccess(
        decision === 'approve'
          ? 'Approved! Reward credited to the worker from your job budget.'
          : 'Submission rejected. The worker can submit again.',
      );
      onRefresh();
      await loadPostedSubmissions(jobId);
      await loadMyJobs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Review failed.');
    } finally {
      setReviewBusyId(null);
    }
  };

  const messageAdminAboutSubmission = async (
    job: TaskItem,
    row: PostedSubmissionRow,
  ) => {
    const text = adminMsgText.trim();
    if (text.length < 5) {
      setError('Write a short message for Admin first (at least 5 characters).');
      return;
    }
    setAdminMsgBusy(true);
    setError('');
    try {
      const res = await authFetch('/api/support/tickets', {
        method: 'POST',
        body: JSON.stringify({
          subject: `Job proof issue — Job #${job.id} "${job.title}" · Submission #${row.submission.id}`,
          category: 'Job Proof Report',
          priority: 'high',
          message:
            `I am the poster of Job #${job.id} "${job.title}". I am not satisfied with ` +
            `submission #${row.submission.id} by worker ${row.workerName}.\n\n${text}\n\n` +
            `Proof status: ${row.submission.status}` +
            (row.submission.proofMediaUrl ? `\nProof media: ${row.submission.proofMediaUrl}` : '') +
            (row.submission.proofUrl ? `\nProof URL: ${row.submission.proofUrl}` : ''),
          attachmentUrl: row.submission.proofMediaUrl || '',
          attachmentMime: row.submission.proofMediaMime || '',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not message Admin.');
        return;
      }
      setSuccess('Message sent to Admin ✓ Admin will see it in Admin Panel → Support Desk.');
      setAdminMsgFor(null);
      setAdminMsgText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not message Admin.');
    } finally {
      setAdminMsgBusy(false);
    }
  };

  useEffect(() => {
    if (user && tab === 'posted') {
      loadMyJobs();
    }
    if (user && tab === 'submissions') {
      loadMySubmissions();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, tab]);

  const handleUploadAsset = async (file: File | undefined, kind: 'image' | 'video') => {
    if (!file || !user) return;
    if (file.size > 50 * 1024 * 1024) {
      setError('File is too large. Maximum upload size is 50MB — please compress the video and try again.');
      return;
    }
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

    // Short/empty instructions used to be rejected by the server with the
    // error shown off-screen. Complete them automatically instead.
    const effectiveDescription =
      description.trim().length >= 10
        ? description.trim()
        : `${description.trim()} ${platform} ${taskType} task${
            targetHandle ? ` for ${targetHandle}` : ''
          }. Complete the task exactly as instructed and submit clear proof.`.trim();

    if (!targetUrl.trim() && !mediaVideoUrl.trim() && !mediaImageUrl.trim()) {
      setError('Add a Page / Channel / Video URL, or attach a video/image for workers, then Publish again.');
      return;
    }
    if (!(Number(rewardPerUser) >= 0.05)) {
      setError('Reward per worker must be at least $0.05 USD.');
      return;
    }
    if (!(Math.floor(Number(totalSlots)) >= 1)) {
      setError('Total Workers (Slots) must be at least 1.');
      return;
    }

    if (publish && Number(user.walletBalance) < computedTotal) {
      const balanceMsg = `Balance kom: Publish korte $${computedTotal.toFixed(2)} USD lagbe (budget $${computedBudget.toFixed(2)} + platform fee ${jobFeePercent}% $${computedFee.toFixed(2)}), kintu tomar wallet balance $${Number(user.walletBalance).toFixed(2)} USD. Slots komao, reward komao, ba Wallet theke Deposit koro — othoba Save Draft kore rakho.`;
      setError(balanceMsg);
      setPopup({ variant: 'error', title: 'Balance Kom', message: balanceMsg, amount: `$${Number(user.walletBalance).toFixed(2)} USD` });
      return;
    }

    setBusy(true);
    try {
      if (editingJobId) {
        if (publish) {
          // Save edits first so attached video etc. are kept, then publish.
          const editRes = await authFetch(`/api/jobs/${editingJobId}`, {
            method: 'PATCH',
            body: JSON.stringify({
              action: 'edit', title, description: effectiveDescription,
              rewardPerUser: Number(rewardPerUser), totalSlots: Number(totalSlots),
              country, language, deadline, platform, taskType, targetHandle,
              targetUrl, category, proofType, mediaImageUrl, mediaVideoUrl,
            }),
          });
          const editData = await parseJsonSafe(editRes);
          if (!editRes.ok) {
            setError(editData.error || 'Failed to update draft.');
            setPopup({ variant: 'error', title: 'Job Publish Hoy Nai', message: editData.error || 'Failed to update draft.' });
            setBusy(false);
            return;
          }
        }
        const res = await authFetch(`/api/jobs/${editingJobId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            action: publish ? 'publish' : 'edit',
            title,
            description: effectiveDescription,
            rewardPerUser: Number(rewardPerUser),
            totalSlots: Number(totalSlots),
            country,
            language,
            deadline,
            platform,
            taskType,
            targetHandle,
            targetUrl,
            category,
            proofType,
            mediaImageUrl,
            mediaVideoUrl,
          }),
        });
        const data = await parseJsonSafe(res);
        if (!res.ok) {
          setError(data.error || 'Failed to update draft.');
          setPopup({ variant: 'error', title: 'Job Publish Hoy Nai', message: data.error || 'Failed to update draft.' });
          return;
        }
        setSuccess(publish ? 'Draft published and USD budget deducted!' : 'Draft updated.');
        if (publish) {
          setPopup({
            variant: 'success',
            title: 'Job Posted Successfully! 🎉',
            message: 'Tomar job live hoye geche. Budget wallet theke deducted hoye campaign escrow te reserved ache. Worker proof ashle Jobs I Posted theke review korte parba.',
            amount: `$${computedTotal.toFixed(2)} USD`,
            primaryLabel: 'View My Job',
          });
        }
      } else {
        const res = await authFetch('/api/jobs', {
          method: 'POST',
          body: JSON.stringify({
            title: title.trim() || `${platform} ${taskType} — ${targetHandle || targetUrl}`,
            description: effectiveDescription,
            instructions: effectiveDescription,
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
        const data = await parseJsonSafe(res);
        if (!res.ok) {
          setError(data.error || 'Failed to create task campaign.');
          setPopup({ variant: 'error', title: 'Job Publish Hoy Nai', message: data.error || 'Failed to create task campaign.' });
          return;
        }
        setSuccess(
          publish
            ? data.job?.status === 'pending_approval'
              ? `Task submitted for admin approval! $${computedTotal.toFixed(2)} USD deducted (budget + platform fee).`
              : `Task published live! $${computedTotal.toFixed(2)} USD deducted (budget escrow + platform fee).`
            : 'Saved to My Jobs as Draft.',
        );
        if (publish) {
          setPopup({
            variant: 'success',
            title: 'Job Posted Successfully! 🎉',
            message:
              data.job?.status === 'pending_approval'
                ? 'Job Admin approval er jonno submit hoyeche. Budget wallet theke reserved ache.'
                : 'Tomar job live hoye geche. Budget wallet theke deducted hoye campaign escrow te reserved ache. Worker proof ashle Jobs I Posted theke review korte parba.',
            amount: `$${computedTotal.toFixed(2)} USD`,
            primaryLabel: 'View My Job',
          });
        }
      }
      resetForm();
      onRefresh();
      await loadMyJobs();
      if (!publish) setTab('posted');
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
    setMediaImageUrl(job.mediaImageUrl || '');
    setMediaVideoUrl(job.mediaVideoUrl || '');
    setTab('post');
  };

  return (
    <div className="space-y-6">
      <SuccessPopup
        popup={popup}
        onClose={() => setPopup(null)}
        onPrimary={() => {
          setPopup(null);
          setTab('posted');
        }}
      />
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">My Job</h1>
          <p className="text-xs text-emerald-300/75">
            Post a job with a video attached (e.g. \u201cedit this video for me\u201d), track proof
            you submitted, and review worker submissions on jobs you posted.
          </p>
        </div>

        <div className="flex items-center p-1 rounded-xl bg-[#0B1F17] border border-emerald-500/20 self-start overflow-x-auto max-w-full">
          {[
            { id: 'post' as const, label: 'Post a Job' },
            { id: 'submissions' as const, label: 'My Submissions' },
            { id: 'posted' as const, label: 'Jobs I Posted' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap ${
                tab === t.id
                  ? 'bg-[#D4AF37] text-[#06130E]'
                  : 'text-emerald-200/80 hover:text-white'
              }`}
            >
              {t.id === 'post' && <Plus size={14} />}
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {tab !== 'post' && error && (
        <div ref={bannerRef} className="p-3.5 rounded-xl border border-red-400/35 bg-red-950/40 text-red-200 text-xs flex items-start gap-2">
          <AlertTriangle size={16} className="shrink-0 mt-0.5 text-red-300" />
          <span>{error}</span>
        </div>
      )}

      {tab !== 'post' && success && (
        <div ref={bannerRef} className="p-3.5 rounded-xl border border-emerald-400/35 bg-emerald-950/40 text-emerald-200 text-xs">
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
                placeholder="Explain exact steps to complete this task and what proof screenshot/URL is required... (short likhleo cholbe)"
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

            <div className="md:col-span-2 space-y-3">
              <label className="block text-xs font-medium text-emerald-200">
                Attach Video / Image for Workers (optional)
              </label>
              <p className="text-[11px] text-emerald-300/75">
                Example: upload your raw video and write in Instructions how the worker should
                edit it. Workers can watch and download it in the app. Max 50MB (MP4/WebM/MOV),
                or paste a video link below.
              </p>
              <div className="flex items-end gap-3">
                <label className="flex-1 min-h-[44px] px-3 rounded-xl border border-emerald-500/25 bg-[#06130E] text-xs text-emerald-200 flex items-center justify-center gap-2 cursor-pointer hover:border-[#D4AF37]">
                  <Upload size={14} />
                  <span>{uploadingMedia ? 'Uploading...' : mediaImageUrl ? 'Image Attached ✓' : 'Upload Image'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleUploadAsset(e.target.files?.[0], 'image')}
                  />
                </label>
                <label className="flex-1 min-h-[44px] px-3 rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 text-xs font-semibold text-[#F3D37A] flex items-center justify-center gap-2 cursor-pointer hover:border-[#D4AF37]">
                  <Upload size={14} />
                  <span>{uploadingMedia ? 'Uploading...' : mediaVideoUrl ? 'Video Attached ✓' : 'Upload Video'}</span>
                  <input
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime"
                    className="hidden"
                    onChange={(e) => handleUploadAsset(e.target.files?.[0], 'video')}
                  />
                </label>
              </div>
              <input
                type="url"
                value={mediaVideoUrl.startsWith('http') && !mediaVideoUrl.includes('/storage/v1/object/public/') ? mediaVideoUrl : ''}
                onChange={(e) => setMediaVideoUrl(e.target.value.trim())}
                placeholder="…or paste a video link (https://…)"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#06130E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
              />
              {mediaVideoUrl && (
                <VideoAttachment url={mediaVideoUrl} label="Your Job Video — workers will watch & download this" />
              )}
              {mediaImageUrl && <MediaAttachment url={mediaImageUrl} label="Attached Image" />}
            </div>
          </div>

          {error && (
            <div ref={bannerRef} className="p-3.5 rounded-xl border border-red-400/50 bg-red-950/60 text-red-100 text-sm font-medium flex items-start gap-2">
              <AlertTriangle size={18} className="shrink-0 mt-0.5 text-red-300" />
              <span>{error}</span>
            </div>
          )}
          {success && (
            <div ref={bannerRef} className="p-3.5 rounded-xl border border-emerald-400/50 bg-emerald-950/60 text-emerald-100 text-sm font-medium">
              {success}
            </div>
          )}

          <div className="glass-card-subtle rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs text-emerald-300/75">Total Deducted from USD Wallet</p>
              <p className="font-mono-num text-2xl font-bold text-[#F3D37A]">
                ${computedTotal.toFixed(2)} USD
              </p>
              <p className="text-xs text-emerald-200/80 mt-1">
                Worker budget ${computedBudget.toFixed(2)} + Platform fee {jobFeePercent}% ${computedFee.toFixed(2)}
              </p>
              <p className="text-xs text-emerald-200/80 mt-1">
                Wallet balance: ${user ? Number(user.walletBalance).toFixed(2) : '0.00'} USD
              </p>
              {user && Number(user.walletBalance) < computedTotal && (
                <p className="text-xs font-semibold text-red-300 mt-1">
                  Balance kom — aro ${(computedTotal - Number(user.walletBalance)).toFixed(2)} USD
                  lagbe. Slots/reward komao ba Deposit koro.
                </p>
              )}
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
                <span>Publish & Deduct ${computedTotal.toFixed(2)}</span>
              </button>
            </div>
          </div>
        </div>
      ) : tab === 'submissions' ? (
        <div className="space-y-4">
          <h2 className="text-base font-bold text-white">My Submissions</h2>
          <p className="text-xs text-emerald-300/75 -mt-2">
            Jobs and tasks where you submitted proof as a worker.
          </p>
          {!user ? (
            <div className="glass-panel rounded-2xl p-6 text-center space-y-3">
              <p className="text-sm text-emerald-100">Sign in to see your submissions.</p>
              <button type="button" onClick={onRequireAuth} className="min-h-[42px] px-5 rounded-xl gold-gradient-btn text-xs font-semibold">
                Sign In
              </button>
            </div>
          ) : loadingSubmissions ? (
            <div className="glass-panel rounded-2xl p-6 text-center text-sm text-emerald-200">Loading your submissions...</div>
          ) : mySubmissions.length === 0 ? (
            <div className="glass-panel rounded-2xl p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-white">No submissions yet</p>
              <p className="text-xs text-emerald-300/75">Complete a task and submit proof — it will show here.</p>
            </div>
          ) : (
            mySubmissions.map(({ submission, taskTitle, taskPlatform, taskReward }) => (
              <div key={submission.id} className="glass-panel rounded-2xl p-5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-white truncate">{taskTitle}</h3>
                    <p className="text-xs text-emerald-300/75">
                      {taskPlatform} · {new Date(submission.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full border capitalize ${
                      submission.status === 'approved'
                        ? 'border-emerald-400/40 bg-emerald-950/60 text-emerald-300'
                        : submission.status === 'rejected'
                          ? 'border-red-400/40 bg-red-950/50 text-red-300'
                          : 'border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[#F3D37A]'
                    }`}>
                      {submission.status === 'needs_review' ? 'Under Review' : submission.status.replace('_', ' ')}
                    </span>
                    <p className="font-mono-num text-xs text-[#F3D37A] mt-1.5">
                      ${Number(taskReward).toFixed(2)}{submission.rewardCredited ? ' · Paid ✓' : ''}
                    </p>
                  </div>
                </div>
                {submission.proofText && <p className="text-xs text-emerald-100/85 whitespace-pre-line">{submission.proofText}</p>}
                {submission.proofMediaUrl && (
                  <MediaAttachment url={submission.proofMediaUrl} mime={submission.proofMediaMime} label="Your Submitted Proof" />
                )}
                {submission.reviewNote && (
                  <p className="text-xs text-emerald-300/80">Reviewer note: {submission.reviewNote}</p>
                )}
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <h2 className="text-base font-bold text-white">Jobs I Posted</h2>
          <p className="text-xs text-emerald-300/75 -mt-2">
            Jobs you posted as a job poster. Open submissions to watch worker proof videos,
            download them, then approve to pay or reject.
          </p>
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
              Loading your posted jobs...
            </div>
          ) : myJobs.length === 0 ? (
            <div className="glass-panel rounded-2xl p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-white">No jobs posted yet</p>
              <button
                type="button"
                onClick={() => setTab('post')}
                className="min-h-[42px] px-4 rounded-xl gold-gradient-btn text-xs font-semibold"
              >
                Post Your First Job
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
                {job.mediaVideoUrl && (
                  <VideoAttachment url={job.mediaVideoUrl} label="Your Attached Job Video" />
                )}
                {job.mediaImageUrl && (
                  <MediaAttachment url={job.mediaImageUrl} label="Attached Image" />
                )}
                <button
                  type="button"
                  onClick={() => toggleJobSubmissions(job.id)}
                  className="w-full min-h-[44px] rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 text-xs font-semibold text-[#F3D37A]"
                >
                  {openJobId === job.id ? 'Hide Submissions' : 'View Submissions & Review'}
                </button>
                {openJobId === job.id && (
                  <div className="space-y-3">
                    {loadingPostedSubs ? (
                      <p className="text-xs text-emerald-300/80 text-center py-3">Loading submissions...</p>
                    ) : (postedSubs[job.id] || []).length === 0 ? (
                      <p className="text-xs text-emerald-300/80 text-center py-3">
                        No worker submissions yet. Share your job so workers can start.
                      </p>
                    ) : (
                      (postedSubs[job.id] || []).map(({ submission, workerName, workerHonorScore }) => (
                        <div key={submission.id} className="glass-card-subtle rounded-xl p-4 space-y-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-white truncate">{workerName}</p>
                              <p className="text-[11px] text-emerald-300/75">
                                Honor {workerHonorScore} · {new Date(submission.createdAt).toLocaleString()}
                              </p>
                            </div>
                            <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full border capitalize shrink-0 ${
                              submission.status === 'approved'
                                ? 'border-emerald-400/40 bg-emerald-950/60 text-emerald-300'
                                : submission.status === 'rejected'
                                  ? 'border-red-400/40 bg-red-950/50 text-red-300'
                                  : 'border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[#F3D37A]'
                            }`}>
                              {submission.status === 'needs_review' ? 'Waiting Review' : submission.status.replace('_', ' ')}
                            </span>
                          </div>
                          {submission.proofText && (
                            <p className="text-xs text-emerald-100/85 whitespace-pre-line">{submission.proofText}</p>
                          )}
                          {submission.proofUrl && (
                            <a href={submission.proofUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-[#F3D37A] underline break-all">
                              {submission.proofUrl}
                            </a>
                          )}
                          {submission.proofMediaUrl && (
                            <MediaAttachment
                              url={submission.proofMediaUrl}
                              mime={submission.proofMediaMime}
                              label="Worker Proof — watch & download"
                            />
                          )}
                          {submission.status !== 'approved' && submission.status !== 'rejected' && (
                            <div className="grid grid-cols-2 gap-2.5">
                              <button
                                type="button"
                                disabled={reviewBusyId === submission.id}
                                onClick={() => reviewSubmission(job.id, submission.id, 'approve')}
                                className="min-h-[44px] rounded-xl gold-gradient-btn text-xs font-bold disabled:opacity-60"
                              >
                                {reviewBusyId === submission.id ? 'Working...' : `Approve & Pay $${Number(job.reward).toFixed(2)}`}
                              </button>
                              <button
                                type="button"
                                disabled={reviewBusyId === submission.id}
                                onClick={() => reviewSubmission(job.id, submission.id, 'reject')}
                                className="min-h-[44px] rounded-xl border border-red-400/35 bg-red-950/40 text-xs font-semibold text-red-200 disabled:opacity-60"
                              >
                                Reject
                              </button>
                            </div>
                          )}
                          {submission.status === 'approved' && (
                            <p className="text-xs text-emerald-300 font-semibold">Approved — reward paid to worker ✓</p>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setAdminMsgFor(adminMsgFor === submission.id ? null : submission.id);
                              setAdminMsgText('');
                            }}
                            className="w-full min-h-[42px] rounded-xl border border-amber-400/40 bg-amber-950/30 text-xs font-semibold text-amber-200"
                          >
                            ⚠️ Not satisfied? Message Admin
                          </button>
                          {adminMsgFor === submission.id && (
                            <div className="space-y-2">
                              <textarea
                                rows={3}
                                value={adminMsgText}
                                onChange={(e) => setAdminMsgText(e.target.value)}
                                placeholder="Tell Admin what is wrong with this proof (e.g. edited video quality is bad, wrong video, fake proof)..."
                                className="w-full p-3 rounded-xl bg-[#06130E] border border-amber-400/30 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                              />
                              <button
                                type="button"
                                disabled={adminMsgBusy}
                                onClick={() =>
                                  messageAdminAboutSubmission(job, {
                                    submission,
                                    workerName,
                                    workerAvatarUrl: '',
                                    workerHonorScore,
                                  })
                                }
                                className="w-full min-h-[44px] rounded-xl gold-gradient-btn text-xs font-bold disabled:opacity-60"
                              >
                                {adminMsgBusy ? 'Sending...' : 'Send to Admin'}
                              </button>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
