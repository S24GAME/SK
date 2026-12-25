import { useState } from 'react';
import { Download, ExternalLink } from 'lucide-react';
import { safeHref } from '../types';

/** Build a URL that forces download instead of inline playback. */
export function downloadHref(url: string): string {
  if (!url) return '#';
  if (url.startsWith('/api/uploads/')) {
    return `${url}${url.includes('?') ? '&' : '?'}download=1`;
  }
  // Supabase Storage public URLs support ?download=<filename>
  if (url.includes('/storage/v1/object/public/')) {
    const name = url.split('/').pop()?.split('?')[0] || 'video.mp4';
    return `${url}${url.includes('?') ? '&' : '?'}download=${encodeURIComponent(name)}`;
  }
  return safeHref(url);
}

export function isVideoUrl(url: string, mime?: string): boolean {
  if (mime && mime.startsWith('video/')) return true;
  return /\.(mp4|webm|mov)(\?|$)/i.test(url || '');
}

/** Telegram Mini App webviews ignore <a download> and target="_blank",
 *  so proof watch/download must go through the Telegram WebApp API
 *  (downloadFile / openLink) with an ABSOLUTE url. */
function absoluteUrl(url: string): string {
  if (url.startsWith('/')) return `${window.location.origin}${url}`;
  return url;
}

type TgWebApp = {
  openLink?: (u: string) => void;
  downloadFile?: (
    params: { url: string; file_name: string },
    callback?: (accepted: boolean) => void,
  ) => void;
  isVersionAtLeast?: (v: string) => boolean;
};

function tgWebApp(): TgWebApp | undefined {
  return (window as unknown as { Telegram?: { WebApp?: TgWebApp } }).Telegram?.WebApp;
}

export function openExternal(url: string) {
  const abs = absoluteUrl(safeHref(url));
  if (abs.endsWith('#')) return;
  const tg = tgWebApp();
  if (tg?.openLink) {
    tg.openLink(abs);
    return;
  }
  window.open(abs, '_blank', 'noopener,noreferrer');
}

export function downloadExternal(url: string) {
  const abs = absoluteUrl(downloadHref(url));
  if (abs.endsWith('#')) return;
  const tg = tgWebApp();
  const fileName = abs.split('/').pop()?.split('?')[0] || 'video.mp4';
  // Bot API 8.0+ native download prompt inside the Mini App.
  if (tg?.downloadFile && (!tg.isVersionAtLeast || tg.isVersionAtLeast('8.0'))) {
    tg.downloadFile({ url: abs, file_name: fileName }, (accepted) => {
      if (!accepted && tg.openLink) tg.openLink(abs);
    });
    return;
  }
  if (tg?.openLink) {
    // Older Telegram: open the download URL in the external browser,
    // which saves the file (Content-Disposition / ?download=).
    tg.openLink(abs);
    return;
  }
  const a = document.createElement('a');
  a.href = abs;
  a.download = fileName;
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/**
 * Full in-app video player + download button.
 * Used for job attachment videos (poster -> worker) and video proof
 * (worker -> poster/admin) so both sides can watch and download.
 */
export function VideoAttachment({
  url,
  label = 'Attached Video',
}: {
  url: string;
  label?: string;
}) {
  const [loadError, setLoadError] = useState(false);
  if (!url) return null;
  const src = safeHref(url);
  if (src === '#') return null;
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-[#F3D37A]">🎬 {label}</p>
      {!loadError ? (
        <video
          src={src}
          controls
          playsInline
          preload="metadata"
          onError={() => setLoadError(true)}
          className="w-full max-h-[60vh] rounded-xl border border-[#D4AF37]/30 bg-black object-contain"
        />
      ) : (
        <p className="text-xs text-amber-200 bg-amber-950/40 border border-amber-400/30 rounded-xl p-3">
          Video ta ekhane play hocche na (format/device support nai). Niche
          Download ba Open button chap dile full video dekha/download hobe.
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => downloadExternal(url)}
          className="flex-1 min-h-[42px] rounded-xl gold-gradient-btn text-xs font-semibold flex items-center justify-center gap-2"
        >
          <Download size={15} />
          <span>Download Video</span>
        </button>
        <button
          type="button"
          onClick={() => openExternal(url)}
          className="flex-1 min-h-[42px] rounded-xl border border-emerald-500/25 bg-emerald-950/60 text-xs font-semibold text-emerald-100 flex items-center justify-center gap-2"
        >
          <ExternalLink size={15} />
          <span>Open Full Screen</span>
        </button>
      </div>
    </div>
  );
}

/** Image or video proof/attachment preview with download. */
export function MediaAttachment({
  url,
  mime,
  label = 'Attachment',
}: {
  url: string;
  mime?: string;
  label?: string;
}) {
  const [loadError, setLoadError] = useState(false);
  if (!url) return null;
  if (isVideoUrl(url, mime)) return <VideoAttachment url={url} label={label} />;
  const src = safeHref(url);
  if (src === '#') return null;
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-[#F3D37A]">{label}</p>
      {!loadError ? (
        <img
          src={src}
          alt={label}
          referrerPolicy="no-referrer"
          onError={() => setLoadError(true)}
          className="w-full max-h-[50vh] rounded-xl border border-emerald-500/20 object-contain bg-black/40"
        />
      ) : (
        <p className="text-xs text-amber-200 bg-amber-950/40 border border-amber-400/30 rounded-xl p-3">
          Proof image ta load hocche na. Niche Open button chap diye dekho.
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => downloadExternal(url)}
          className="flex-1 min-h-[40px] rounded-xl border border-emerald-500/25 bg-emerald-950/60 text-xs font-semibold text-emerald-100 flex items-center justify-center gap-2"
        >
          <Download size={15} />
          <span>Download</span>
        </button>
        <button
          type="button"
          onClick={() => openExternal(url)}
          className="flex-1 min-h-[40px] rounded-xl border border-emerald-500/25 bg-emerald-950/60 text-xs font-semibold text-emerald-100 flex items-center justify-center gap-2"
        >
          <ExternalLink size={15} />
          <span>Open Proof</span>
        </button>
      </div>
    </div>
  );
}
