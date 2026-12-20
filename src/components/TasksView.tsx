import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock, LayoutGrid, Plus, Search, ShieldCheck, XCircle } from 'lucide-react';
import { authFetch } from '../lib/supabase';
import {
  SUPPORTED_PLATFORMS,
  extractTargetHandle,
  type SubmissionItem,
  type TaskItem,
  type UserProfile,
} from '../types';
import { PlatformIcon, ProofTypeIcon } from './PlatformIcon';

interface TasksViewProps {
  tasks: TaskItem[];
  user: UserProfile | null;
  onStartTask: (task: TaskItem) => void;
  onGoPostJob: () => void;
}

interface SubmissionRow {
  submission: SubmissionItem;
  taskTitle: string;
  taskPlatform: string;
  taskReward: number;
}

export function TasksView({ tasks, user, onStartTask, onGoPostJob }: TasksViewProps) {
  const [subTab, setSubTab] = useState<'browse' | 'submissions'>('browse');
  const [selectedPlatform, setSelectedPlatform] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [mySubmissions, setMySubmissions] = useState<SubmissionRow[]>([]);
  const [loadingSubs, setLoadingSubs] = useState(false);

  useEffect(() => {
    if (subTab === 'submissions' && user) {
      setLoadingSubs(true);
      authFetch('/api/submissions/mine')
        .then((r) => r.json())
        .then((data) => {
          if (Array.isArray(data.submissions)) setMySubmissions(data.submissions);
        })
        .catch(() => {})
        .finally(() => setLoadingSubs(false));
    }
  }, [subTab, user]);

  const filteredTasks = tasks.filter((t) => {
    if (selectedPlatform !== 'All' && t.platform !== selectedPlatform) return false;
    const q = searchQuery.trim().toLowerCase();
    if (
      q &&
      !t.title.toLowerCase().includes(q) &&
      !t.description.toLowerCase().includes(q) &&
      !(t.taskType || '').toLowerCase().includes(q) &&
      !(t.targetHandle || '').toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Global Tasks</h1>
          <p className="text-xs text-emerald-300/75">
            Select any task, complete the verified workflow, and earn instant AI-screened rewards.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center p-1 rounded-xl bg-[#0B1F17] border border-emerald-500/20">
            <button
              type="button"
              onClick={() => setSubTab('browse')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap ${
                subTab === 'browse'
                  ? 'bg-[#D4AF37] text-[#06130E]'
                  : 'text-emerald-200/80 hover:text-white'
              }`}
            >
              Browse Tasks
            </button>
            <button
              type="button"
              onClick={() => setSubTab('submissions')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap ${
                subTab === 'submissions'
                  ? 'bg-[#D4AF37] text-[#06130E]'
                  : 'text-emerald-200/80 hover:text-white'
              }`}
            >
              My Submissions
            </button>
          </div>
          <button
            type="button"
            onClick={onGoPostJob}
            className="min-h-[40px] px-3.5 rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/15 text-[#F3D37A] text-xs font-semibold flex items-center gap-1.5 hover:bg-[#D4AF37]/25 whitespace-nowrap shrink-0"
          >
            <Plus size={15} />
            <span>Post Job</span>
          </button>
        </div>
      </div>

      {subTab === 'browse' && selectedPlatform === null ? (
        <div className="space-y-4 sl-fade-up">
          <p className="text-sm font-semibold text-white">Choose a category</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            <button type="button" onClick={() => setSelectedPlatform('All')}
              className="glass-panel rounded-2xl p-4 flex flex-col items-center gap-2 hover:border-[#D4AF37]/50 transition-colors min-h-[104px] justify-center">
              <LayoutGrid size={26} className="text-[#F3D37A]" />
              <span className="text-sm font-bold text-white">All Tasks</span>
              <span className="text-[11px] text-emerald-300/75">{tasks.length} tasks</span>
            </button>
            {SUPPORTED_PLATFORMS.map((platform) => {
              const count = tasks.filter((t) => t.platform === platform).length;
              return (
                <button key={platform} type="button" onClick={() => setSelectedPlatform(platform)}
                  className="glass-panel rounded-2xl p-4 flex flex-col items-center gap-2 hover:border-[#D4AF37]/50 transition-colors min-h-[104px] justify-center">
                  <PlatformIcon platform={platform} size={26} />
                  <span className="text-sm font-bold text-white">{platform}</span>
                  <span className="text-[11px] text-emerald-300/75">{count} tasks</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : subTab === 'browse' ? (
        <>
          <button type="button" onClick={() => setSelectedPlatform(null)}
            className="flex items-center gap-1.5 text-xs font-semibold text-[#F3D37A] min-h-[36px]">
            <ArrowLeft size={15} /> Categories · {selectedPlatform}
          </button>
          <div className="relative">
            <Search
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-emerald-300/60"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tasks by title, platform, or keyword..."
              className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-[#0B1F17] border border-emerald-500/20 text-sm text-emerald-50 placeholder:text-emerald-300/40 focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          {/* 16 Platforms Filter Bar */}
          <div className="flex items-center gap-2 overflow-x-auto pb-2">
            {['All', ...SUPPORTED_PLATFORMS].map((platform) => (
              <button
                key={platform}
                type="button"
                onClick={() => setSelectedPlatform(platform)}
                className={`px-3.5 py-2 min-h-[38px] rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                  selectedPlatform === platform
                    ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#F3D37A]'
                    : 'border-emerald-500/15 bg-[#0B1F17]/70 text-emerald-200/80 hover:border-emerald-400/35'
                }`}
              >
                {platform}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredTasks.map((task) => {
              const handle = extractTargetHandle(task.targetHandle, task.targetUrl);
              const taskTypeLabel = task.taskType || 'Follow';
              return (
                <div
                  key={task.id}
                  className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 hover:border-[#D4AF37]/35 transition-colors"
                >
                  <div className="flex items-start gap-3">
                    <PlatformIcon platform={task.platform} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                        <span className="text-[#F3D37A]">{task.platform}</span>
                        <span className="text-emerald-400/50">·</span>
                        <span className="text-emerald-200">{taskTypeLabel}</span>
                        <span className="text-emerald-400/50">·</span>
                        <span className="font-mono-num text-emerald-300/85 truncate">{handle}</span>
                      </div>
                      <h3 className="text-base font-semibold text-white line-clamp-1 mt-0.5">
                        {task.title}
                      </h3>
                      <p className="text-xs text-emerald-200/75 mt-1 line-clamp-2">
                        {task.description}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono-num text-lg font-bold text-[#F3D37A]">
                        ${Number(task.reward).toFixed(2)}
                      </p>
                      <p className="text-[11px] text-emerald-300/70">USD · {task.estimatedTime}</p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-emerald-500/15 text-xs text-emerald-300/75">
                    <div className="flex items-center gap-2 truncate">
                      {task.isAiVerified && (
                        <>
                          <span className="flex items-center gap-1 text-emerald-300">
                            <ShieldCheck size={13} />
                            <span>AI Verified</span>
                          </span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      <span className="flex items-center gap-1 capitalize">
                        <ProofTypeIcon proofType={task.proofType} />
                        <span>{task.proofType}</span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num">{task.remainingSlots} slots left</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onStartTask(task)}
                      className="min-h-[40px] px-4 rounded-xl gold-gradient-btn text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      ▶ Start Task
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {filteredTasks.length === 0 && (
            <div className="glass-panel rounded-2xl p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-white">No matching tasks found</p>
              <p className="text-xs text-emerald-300/70">
                Try another platform filter or post your own campaign.
              </p>
            </div>
          )}
        </>
      ) : (
        <div className="space-y-3">
          {!user ? (
            <div className="glass-panel rounded-2xl p-6 text-center text-sm text-emerald-200">
              Sign in to view your submission verification history.
            </div>
          ) : loadingSubs ? (
            <div className="glass-panel rounded-2xl p-6 text-center text-sm text-emerald-200">
              Loading submissions...
            </div>
          ) : mySubmissions.length === 0 ? (
            <div className="glass-panel rounded-2xl p-6 text-center text-sm text-emerald-200/80">
              You have not submitted any task proofs yet.
            </div>
          ) : (
            mySubmissions.map(({ submission, taskTitle, taskPlatform, taskReward }) => (
              <div key={submission.id} className="glass-panel rounded-2xl p-4 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <PlatformIcon platform={taskPlatform} size={16} />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{taskTitle}</p>
                      <p className="text-xs text-emerald-300/75 font-mono-num">
                        {taskPlatform} · +${Number(taskReward).toFixed(2)} · Confidence{' '}
                        {submission.aiConfidence}%
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold shrink-0">
                    {submission.status === 'approved' ? (
                      <>
                        <CheckCircle2 size={15} className="text-emerald-400" />
                        <span className="text-emerald-300">Approved</span>
                      </>
                    ) : submission.status === 'rejected' ? (
                      <>
                        <XCircle size={15} className="text-red-400" />
                        <span className="text-red-300">Rejected</span>
                      </>
                    ) : (
                      <>
                        <Clock size={15} className="text-[#F3D37A]" />
                        <span className="text-[#F3D37A]">Needs Review</span>
                      </>
                    )}
                  </div>
                </div>
                <p className="text-xs text-emerald-100/80">
                  {submission.reviewNote || submission.aiReason}
                </p>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
