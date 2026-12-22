import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  ShieldCheck,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { authFetch } from '../lib/supabase';
import { safeHref, type SubmissionItem, type TaskItem } from '../types';
import { PlatformIcon } from './PlatformIcon';
import { MediaAttachment, VideoAttachment } from './VideoAttachment';
import { SuccessPopup, type PopupState } from './SuccessPopup';

interface TaskExecutionModalProps {
  task: TaskItem | null;
  continueDelaySeconds: number;
  isAuthenticated: boolean;
  onRequireAuth: () => void;
  onClose: () => void;
  onCompleted: () => void;
}

type FlowStep = 'details' | 'opened' | 'proof' | 'result';

interface AiVerificationOutcome {
  submission: SubmissionItem;
  aiResult: {
    decision: 'approved' | 'needs_review' | 'rejected';
    confidence: number;
    reason: string;
    checks: {
      ocrSummary: string;
      mediaIntegrity: string;
      urlValidation: string;
      duplicateRisk: string;
      manipulationDetected: boolean;
      spamDetected: boolean;
      fraudRiskLevel: string;
    };
  };
  rewardCredited: boolean;
}

export function TaskExecutionModal({
  task,
  continueDelaySeconds,
  isAuthenticated,
  onRequireAuth,
  onClose,
  onCompleted,
}: TaskExecutionModalProps) {
  const [step, setStep] = useState<FlowStep>('details');
  const [countdown, setCountdown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [proofType, setProofType] = useState('screenshot');
  const [proofText, setProofText] = useState('');
  const [proofUrl, setProofUrl] = useState('');
  const [proofMediaUrl, setProofMediaUrl] = useState('');
  const [proofMediaMime, setProofMediaMime] = useState('');
  const [uploading, setUploading] = useState(false);
  const [outcome, setOutcome] = useState<AiVerificationOutcome | null>(null);
  const [popup, setPopup] = useState<PopupState | null>(null);

  useEffect(() => {
    if (task) {
      setStep('details');
      setCountdown(0);
      setError('');
      setProofType(task.proofType || 'screenshot');
      setProofText('');
      setProofUrl('');
      setProofMediaUrl('');
      setProofMediaMime('');
      setOutcome(null);
    }
  }, [task]);

  useEffect(() => {
    if (step !== 'opened' || countdown <= 0) return;
    const timer = window.setTimeout(() => setCountdown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [step, countdown]);

  if (!task) return null;

  const handleOpenTask = async () => {
    if (!isAuthenticated) {
      onRequireAuth();
      return;
    }
    setError('');
    setBusy(true);
    try {
      const res = await authFetch(`/api/tasks/${task.id}/open`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not start task.');
        return;
      }
      const target = safeHref(task.targetUrl);
      if (target !== '#') {
        const tg = (window as unknown as { Telegram?: { WebApp?: { openLink?: (u: string) => void } } })
          .Telegram?.WebApp;
        if (tg?.openLink) {
          tg.openLink(target);
        } else {
          const anchor = document.createElement('a');
          anchor.href = target;
          anchor.target = '_blank';
          anchor.rel = 'noopener noreferrer';
          anchor.click();
        }
      }
      setCountdown(Math.min(10, Math.max(2, continueDelaySeconds)));
      setStep('opened');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open task.');
    } finally {
      setBusy(false);
    }
  };

  const handleContinue = async () => {
    if (countdown > 0) return;
    setError('');
    setBusy(true);
    try {
      const res = await authFetch(`/api/tasks/${task.id}/continue`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Task is no longer active.');
        return;
      }
      setStep('proof');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to continue.');
    } finally {
      setBusy(false);
    }
  };

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await authFetch('/api/upload', {
        method: 'POST',
        body: form,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Upload failed.');
        return;
      }
      setProofMediaUrl(data.url);
      setProofMediaMime(data.mimeType);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmitProof = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await authFetch(`/api/tasks/${task.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({
          proofType,
          proofText,
          proofUrl,
          proofMediaUrl,
          proofMediaMime,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Submission failed.');
        setPopup({ variant: 'error', title: 'Submit Hoy Nai', message: data.error || 'Submission failed.' });
        return;
      }
      setOutcome(data);
      setStep('result');
      if (data.aiResult?.decision === 'rejected') {
        setPopup({
          variant: 'error',
          title: 'Task Submit Rejected',
          message: data.aiResult?.reason || 'Proof ta accept hoy nai. Thik kore abar submit koro.',
        });
      } else {
        setPopup({
          variant: 'success',
          title: 'Task Complete Successful! 🎉',
          message:
            data.aiResult?.decision === 'approved'
              ? data.rewardCredited
                ? 'Proof approved! Reward tomar wallet balance e add hoye geche.'
                : 'Proof approved hoyeche!'
              : 'Proof submit hoyeche. Review sesh hole result jante parba.',
          amount: `+$${Number(task.reward).toFixed(2)} USD`,
        });
      }
      onCompleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setBusy(false);
    }
  };

  const stepIndex = step === 'details' ? 1 : step === 'opened' ? 2 : step === 'proof' ? 3 : 4;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4">
      <SuccessPopup popup={popup} onClose={() => setPopup(null)} />
      <div className="glass-panel w-full sm:max-w-xl rounded-t-3xl sm:rounded-2xl max-h-[92vh] overflow-y-auto p-5 sm:p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-emerald-500/15">
          <div className="flex items-center gap-3 min-w-0">
            <PlatformIcon platform={task.platform} />
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-semibold text-emerald-50 truncate">
                {task.title}
              </h3>
              <p className="text-xs text-emerald-300/75 flex items-center gap-2 mt-0.5">
                <span>{task.platform}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num text-[#F3D37A] font-semibold">
                  +${Number(task.reward).toFixed(2)}
                </span>
                <span aria-hidden="true">·</span>
                <span>{task.estimatedTime}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-emerald-200/70 hover:text-white hover:bg-emerald-500/10"
            aria-label="Close task dialog"
          >
            <X size={20} />
          </button>
        </div>

        {/* Step Progression Indicator */}
        <div className="grid grid-cols-4 gap-2 my-4 text-[11px] font-medium">
          {['1. Details', '2. Open Task', '3. Proof', '4. AI Verify'].map((label, idx) => {
            const active = stepIndex >= idx + 1;
            return (
              <div
                key={label}
                className={`py-1.5 px-2 rounded-lg text-center border ${
                  active
                    ? 'border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[#F3D37A]'
                    : 'border-emerald-500/10 bg-emerald-950/40 text-emerald-300/50'
                }`}
              >
                {label}
              </div>
            );
          })}
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl border border-red-400/30 bg-red-950/40 text-red-200 text-xs flex items-start gap-2">
            <AlertTriangle size={16} className="shrink-0 mt-0.5 text-red-300" />
            <span>{error}</span>
          </div>
        )}

        {step === 'details' && (
          <div className="space-y-4">
            <div className="glass-card-subtle rounded-xl p-4 space-y-2">
              <p className="text-xs font-semibold text-[#F3D37A]">Task Instructions</p>
              <p className="text-sm text-emerald-100/90 whitespace-pre-line leading-relaxed">
                {task.instructions || task.description}
              </p>
            </div>

            {task.mediaVideoUrl && (
              <VideoAttachment url={task.mediaVideoUrl} label="Job Video — watch & download" />
            )}
            {task.mediaImageUrl && (
              <MediaAttachment url={task.mediaImageUrl} label="Job Image" />
            )}

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="glass-card-subtle rounded-xl p-3">
                <p className="text-[11px] text-emerald-300/70">Reward</p>
                <p className="font-mono-num text-base font-bold text-[#F3D37A]">
                  ${Number(task.reward).toFixed(2)}
                </p>
              </div>
              <div className="glass-card-subtle rounded-xl p-3">
                <p className="text-[11px] text-emerald-300/70">Remaining Slots</p>
                <p className="font-mono-num text-base font-bold text-emerald-100">
                  {task.remainingSlots} / {task.totalSlots}
                </p>
              </div>
              <div className="glass-card-subtle rounded-xl p-3">
                <p className="text-[11px] text-emerald-300/70">Proof Type</p>
                <p className="text-sm font-semibold text-emerald-100 capitalize">
                  {task.proofType}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs text-emerald-300/80">
              <ShieldCheck size={16} className="text-[#D4AF37] shrink-0" />
              <span>
                Every submission passes Gemini AI OCR, duplicate, manipulation, and fraud checks
                before reward credit.
              </span>
            </div>

            <button
              type="button"
              onClick={handleOpenTask}
              disabled={busy}
              className="w-full min-h-[48px] gold-gradient-btn font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-transform active:scale-[0.99] whitespace-nowrap shrink-0"
            >
              {busy ? <Loader2 size={18} className="animate-spin" /> : <ExternalLink size={18} />}
              <span>Open Task</span>
            </button>
          </div>
        )}

        {step === 'opened' && (
          <div className="space-y-4">
            <div className="glass-card-subtle rounded-xl p-4 space-y-2">
              <p className="text-sm font-semibold text-emerald-50">
                Complete the task in the opened window
              </p>
              <p className="text-xs text-emerald-200/80 leading-relaxed">
                {task.targetUrl ? (
                  <>
                    Once you have completed the action at{' '}
                    <a
                      href={safeHref(task.targetUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#F3D37A] underline break-all"
                    >
                      {task.targetUrl}
                    </a>
                    , click Continue below to unlock proof submission.
                  </>
                ) : (
                  'Watch/download the job video, do the work as instructed, then click Continue to submit your proof (e.g. your edited video).'
                )}
              </p>
            </div>

            {task.mediaVideoUrl && (
              <VideoAttachment url={task.mediaVideoUrl} label="Job Video — watch & download" />
            )}
            <div className="flex flex-col sm:flex-row gap-3">
              {task.targetUrl && (
              <a
                href={safeHref(task.targetUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 min-h-[44px] rounded-xl border border-emerald-500/25 bg-emerald-950/60 text-emerald-100 text-sm font-medium flex items-center justify-center gap-2 hover:bg-emerald-900/40 whitespace-nowrap shrink-0"
              >
                <ExternalLink size={16} />
                <span>Re-open Task Link</span>
              </a>
              )}

              <button
                type="button"
                onClick={handleContinue}
                disabled={countdown > 0 || busy}
                className={`flex-1 min-h-[48px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap shrink-0 ${
                  countdown > 0 || busy
                    ? 'bg-emerald-900/40 text-emerald-300/50 cursor-not-allowed border border-emerald-500/15'
                    : 'gold-gradient-btn'
                }`}
              >
                {busy ? (
                  <Loader2 size={18} className="animate-spin" />
                ) : countdown > 0 ? (
                  <>
                    <Clock size={16} />
                    <span>Continue in {countdown}s</span>
                  </>
                ) : (
                  <>
                    <span>Continue</span>
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {step === 'proof' && (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-emerald-200 mb-1.5">
                Proof Format
              </label>
              <select
                value={proofType}
                onChange={(e) => setProofType(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/25 text-sm text-emerald-50 focus:outline-none focus:border-[#D4AF37]"
              >
                <option value="screenshot">Screenshot</option>
                <option value="image">Image</option>
                <option value="video">Video Recording</option>
                <option value="url">Proof URL / Link</option>
                <option value="text">Text Confirmation</option>
              </select>
            </div>

            {(proofType === 'screenshot' || proofType === 'image' || proofType === 'video') && (
              <div>
                <label className="block text-xs font-medium text-emerald-200 mb-1.5">
                  Upload {proofType === 'video' ? 'Video (MP4/WEBM/MOV)' : 'Screenshot / Image'}
                </label>
                <label className="flex flex-col items-center justify-center gap-2 p-4 rounded-xl border border-dashed border-[#D4AF37]/35 bg-[#06130E]/60 hover:bg-emerald-950/40 cursor-pointer">
                  {uploading ? (
                    <Loader2 size={22} className="animate-spin text-[#F3D37A]" />
                  ) : (
                    <Upload size={22} className="text-[#F3D37A]" />
                  )}
                  <span className="text-xs text-emerald-200/80">
                    {proofMediaUrl
                      ? 'Uploaded successfully — tap to replace'
                      : 'Tap to select file (max 50MB)'}
                  </span>
                  <input
                    type="file"
                    accept={proofType === 'video' ? 'video/*' : 'image/*'}
                    className="hidden"
                    onChange={(e) => handleFileUpload(e.target.files?.[0])}
                  />
                </label>
                {proofMediaUrl && proofMediaMime.startsWith('video/') && (
                  <div className="mt-2">
                    <VideoAttachment url={proofMediaUrl} label="Your Video Proof" />
                  </div>
                )}
                {proofMediaUrl && proofMediaMime.startsWith('image/') && (
                  <img
                    src={proofMediaUrl}
                    alt="Uploaded task proof preview"
                    referrerPolicy="no-referrer"
                    className="mt-2 max-h-40 rounded-xl border border-emerald-500/20 object-contain"
                  />
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-emerald-200 mb-1.5">
                Proof URL (optional unless URL task)
              </label>
              <input
                type="url"
                value={proofUrl}
                onChange={(e) => setProofUrl(e.target.value)}
                placeholder="https://..."
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/25 text-sm text-emerald-50 placeholder:text-emerald-400/40 focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-emerald-200 mb-1.5">
                Proof Details / Username / Confirmation Notes
              </label>
              <textarea
                rows={3}
                value={proofText}
                onChange={(e) => setProofText(e.target.value)}
                placeholder="Enter your handle, confirmation details, or summary..."
                className="w-full p-3 rounded-xl bg-[#06130E] border border-emerald-500/25 text-sm text-emerald-50 placeholder:text-emerald-400/40 focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <button
              type="button"
              onClick={handleSubmitProof}
              disabled={busy || uploading}
              className="w-full min-h-[48px] gold-gradient-btn font-semibold text-sm rounded-xl flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
            >
              {busy ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  <span>Submitting...</span>
                </>
              ) : (
                <>
                  <ShieldCheck size={18} />
                  <span>{task.isUserJob ? 'Submit to Job Poster' : 'Submit for AI Verification'}</span>
                </>
              )}
            </button>
          </div>
        )}

        {step === 'result' && outcome && (
          <div className="space-y-4">
            <div
              className={`rounded-xl p-4 border ${
                outcome.aiResult.decision === 'approved'
                  ? 'border-emerald-400/35 bg-emerald-950/50'
                  : outcome.aiResult.decision === 'needs_review'
                    ? 'border-[#D4AF37]/40 bg-amber-950/30'
                    : 'border-red-400/35 bg-red-950/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  {outcome.aiResult.decision === 'approved' ? (
                    <CheckCircle2 size={20} className="text-emerald-400" />
                  ) : outcome.aiResult.decision === 'needs_review' ? (
                    <Clock size={20} className="text-[#F3D37A]" />
                  ) : (
                    <XCircle size={20} className="text-red-400" />
                  )}
                  <span className="font-display font-bold text-base text-white capitalize">
                    {outcome.aiResult.decision.replace('_', ' ')}
                  </span>
                </div>
                <span className="font-mono-num text-xs text-emerald-200/80">
                  Confidence: {outcome.aiResult.confidence}%
                </span>
              </div>
              <p className="text-sm text-emerald-100/90 leading-relaxed">
                {outcome.aiResult.reason}
              </p>
            </div>

            <div className="glass-card-subtle rounded-xl p-4 space-y-2 text-xs">
              <p className="font-semibold text-[#F3D37A]">AI Verification Checks</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-emerald-200/85">
                <div>OCR / Content: {outcome.aiResult.checks.ocrSummary}</div>
                <div>Media Integrity: {outcome.aiResult.checks.mediaIntegrity}</div>
                <div>URL Validation: {outcome.aiResult.checks.urlValidation}</div>
                <div>Duplicate Risk: {outcome.aiResult.checks.duplicateRisk}</div>
                <div>
                  Manipulation: {outcome.aiResult.checks.manipulationDetected ? 'Flagged' : 'Clean'}
                </div>
                <div>Fraud Risk: {outcome.aiResult.checks.fraudRiskLevel}</div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[44px] rounded-xl bg-emerald-900/50 border border-emerald-500/25 text-sm font-semibold text-emerald-50 hover:bg-emerald-800/50"
            >
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
