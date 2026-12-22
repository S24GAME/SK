import { AlertTriangle, Check, X } from 'lucide-react';

export interface PopupState {
  variant: 'success' | 'error';
  title: string;
  message: string;
  amount?: string;
  primaryLabel?: string;
}

interface SuccessPopupProps {
  popup: PopupState | null;
  onClose: () => void;
  onPrimary?: () => void;
}

/**
 * Premium emerald/gold result popup shared by Post Job, task submit,
 * withdraw and balance-added flows — success or failure is never silent.
 */
export function SuccessPopup({ popup, onClose, onPrimary }: SuccessPopupProps) {
  if (!popup) return null;
  const ok = popup.variant === 'success';
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4">
      <style>{`
        @keyframes sl-pop-in { 0% { opacity:0; transform:scale(.85) translateY(16px);} 60% { transform:scale(1.03) translateY(-2px);} 100% { opacity:1; transform:scale(1) translateY(0);} }
        @keyframes sl-check-draw { from { stroke-dashoffset: 40; } to { stroke-dashoffset: 0; } }
        @keyframes sl-ring-pulse { 0% { box-shadow: 0 0 0 0 rgba(212,175,55,.45);} 100% { box-shadow: 0 0 0 22px rgba(212,175,55,0);} }
        @keyframes sl-sparkle { 0% { opacity:0; transform:translateY(6px) scale(.6);} 50% { opacity:1;} 100% { opacity:0; transform:translateY(-14px) scale(1.1);} }
      `}</style>
      <div
        className="relative w-full max-w-sm rounded-3xl border border-[#D4AF37]/40 bg-gradient-to-b from-[#0B2E22] to-[#06130E] p-6 text-center shadow-2xl"
        style={{ animation: 'sl-pop-in .45s cubic-bezier(.2,1.4,.4,1) both' }}
        role="dialog"
        aria-modal="true"
        aria-label={popup.title}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute right-3 top-3 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-emerald-200/70 hover:text-white hover:bg-emerald-500/10"
          aria-label="Close popup"
        >
          <X size={18} />
        </button>

        {ok && (
          <>
            <span className="absolute left-8 top-10 text-[#F3D37A]" style={{ animation: 'sl-sparkle 1.2s ease-out .15s both' }}>✦</span>
            <span className="absolute right-10 top-16 text-emerald-300" style={{ animation: 'sl-sparkle 1.2s ease-out .35s both' }}>✦</span>
            <span className="absolute left-14 top-24 text-[#F3D37A]" style={{ animation: 'sl-sparkle 1.2s ease-out .55s both' }}>✦</span>
          </>
        )}

        <div
          className={`mx-auto flex h-20 w-20 items-center justify-center rounded-full border-2 ${
            ok
              ? 'border-[#D4AF37] bg-emerald-500/15 text-emerald-300'
              : 'border-red-400/70 bg-red-950/60 text-red-300'
          }`}
          style={ok ? { animation: 'sl-ring-pulse 1s ease-out .2s 2' } : undefined}
        >
          {ok ? (
            <svg width="44" height="44" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M4 12.5 L9.5 18 L20 6.5"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray="40"
                style={{ animation: 'sl-check-draw .55s ease-out .25s both' }}
              />
            </svg>
          ) : (
            <AlertTriangle size={40} />
          )}
        </div>

        <h3 className="mt-4 text-xl font-bold text-white">{popup.title}</h3>
        <p className="mt-2 text-sm leading-relaxed text-emerald-100/90">{popup.message}</p>

        {popup.amount && (
          <div className="mt-4 rounded-2xl border border-[#D4AF37]/30 bg-black/30 px-4 py-3">
            <p className="font-mono-num text-2xl font-bold text-[#F3D37A]">{popup.amount}</p>
          </div>
        )}

        <div className="mt-5 flex gap-3">
          {popup.primaryLabel && onPrimary && (
            <button
              type="button"
              onClick={onPrimary}
              className="min-h-[48px] flex-1 rounded-xl gold-gradient-btn text-sm font-bold flex items-center justify-center gap-2"
            >
              <Check size={17} />
              {popup.primaryLabel}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className={`min-h-[48px] rounded-xl text-sm font-semibold ${
              popup.primaryLabel && onPrimary
                ? 'flex-1 border border-emerald-500/30 bg-emerald-950/60 text-emerald-50'
                : 'w-full gold-gradient-btn font-bold'
            }`}
          >
            {ok ? 'Done' : 'Try Again'}
          </button>
        </div>
      </div>
    </div>
  );
}
