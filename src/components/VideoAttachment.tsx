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
  if (!url) return null;
  const src = safeHref(url);
  if (src === '#') return null;
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-[#F3D37A]">🎬 {label}</p>
      <video
        src={src}
        controls
        playsInline
        preload="metadata"
        className="w-full max-h-[60vh] rounded-xl border border-[#D4AF37]/30 bg-black object-contain"
      />
      <div className="flex gap-2">
        <a
          href={downloadHref(url)}
          download
          className="flex-1 min-h-[42px] rounded-xl gold-gradient-btn text-xs font-semibold flex items-center justify-center gap-2"
        >
          <Download size={15} />
          <span>Download Video</span>
        </a>
        <a
          href={src}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1 min-h-[42px] rounded-xl border border-emerald-500/25 bg-emerald-950/60 text-xs font-semibold text-emerald-100 flex items-center justify-center gap-2"
        >
          <ExternalLink size={15} />
          <span>Open Full Screen</span>
        </a>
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
  if (!url) return null;
  if (isVideoUrl(url, mime)) return <VideoAttachment url={url} label={label} />;
  const src = safeHref(url);
  if (src === '#') return null;
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-[#F3D37A]">{label}</p>
      <img
        src={src}
        alt={label}
        referrerPolicy="no-referrer"
        className="w-full max-h-[50vh] rounded-xl border border-emerald-500/20 object-contain bg-black/40"
      />
      <a
        href={downloadHref(url)}
        download
        className="min-h-[40px] rounded-xl border border-emerald-500/25 bg-emerald-950/60 text-xs font-semibold text-emerald-100 flex items-center justify-center gap-2"
      >
        <Download size={15} />
        <span>Download</span>
      </a>
    </div>
  );
}
