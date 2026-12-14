import {
  Briefcase,
  Camera,
  CheckSquare,
  ClipboardList,
  Download,
  Facebook,
  Ghost,
  Globe,
  Instagram,
  Linkedin,
  MessageCircle,
  MessageSquare,
  Play,
  Send,
  Star,
  Video,
} from 'lucide-react';

interface PlatformIconProps {
  platform: string;
  size?: number;
}

const PLATFORM_STYLES: Record<string, { bg: string; color: string }> = {
  Telegram: { bg: 'bg-sky-500/15 border-sky-400/25', color: 'text-sky-300' },
  YouTube: { bg: 'bg-red-500/15 border-red-400/25', color: 'text-red-400' },
  TikTok: { bg: 'bg-emerald-500/15 border-emerald-400/25', color: 'text-emerald-300' },
  Facebook: { bg: 'bg-blue-500/15 border-blue-400/25', color: 'text-blue-300' },
  Instagram: { bg: 'bg-amber-500/15 border-amber-400/25', color: 'text-amber-300' },
  X: { bg: 'bg-zinc-500/20 border-zinc-400/30', color: 'text-zinc-100' },
  WhatsApp: { bg: 'bg-green-500/15 border-green-400/25', color: 'text-green-400' },
  Discord: { bg: 'bg-indigo-500/15 border-indigo-400/25', color: 'text-indigo-300' },
  Reddit: { bg: 'bg-orange-500/15 border-orange-400/25', color: 'text-orange-300' },
  LinkedIn: { bg: 'bg-sky-600/15 border-sky-500/25', color: 'text-sky-300' },
  Snapchat: { bg: 'bg-yellow-500/15 border-yellow-400/25', color: 'text-yellow-300' },
  Website: { bg: 'bg-teal-500/15 border-teal-400/25', color: 'text-teal-300' },
  Survey: { bg: 'bg-amber-500/15 border-amber-400/25', color: 'text-amber-200' },
  Review: { bg: 'bg-yellow-500/15 border-yellow-400/25', color: 'text-yellow-300' },
  'App Install': { bg: 'bg-emerald-500/15 border-emerald-400/25', color: 'text-emerald-300' },
  'Micro Tasks': { bg: 'bg-amber-400/15 border-amber-400/25', color: 'text-amber-300' },
};

export function PlatformIcon({ platform, size = 18 }: PlatformIconProps) {
  const style = PLATFORM_STYLES[platform] || {
    bg: 'bg-emerald-500/15 border-emerald-400/25',
    color: 'text-emerald-300',
  };

  const renderGlyph = () => {
    switch (platform) {
      case 'Telegram':
        return <Send size={size} />;
      case 'YouTube':
        return <Play size={size} />;
      case 'TikTok':
        return <Video size={size} />;
      case 'Facebook':
        return <Facebook size={size} />;
      case 'Instagram':
        return <Instagram size={size} />;
      case 'X':
        return <span className="font-display text-sm font-bold leading-none">𝕏</span>;
      case 'WhatsApp':
        return <MessageCircle size={size} />;
      case 'Discord':
        return <MessageSquare size={size} />;
      case 'Reddit':
        return <MessageSquare size={size} />;
      case 'LinkedIn':
        return <Linkedin size={size} />;
      case 'Snapchat':
        return <Ghost size={size} />;
      case 'Website':
        return <Globe size={size} />;
      case 'Survey':
        return <ClipboardList size={size} />;
      case 'Review':
        return <Star size={size} />;
      case 'App Install':
        return <Download size={size} />;
      case 'Micro Tasks':
        return <CheckSquare size={size} />;
      default:
        return <Briefcase size={size} />;
    }
  };

  return (
    <div
      className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${style.bg} ${style.color}`}
      aria-label={platform}
      title={platform}
    >
      {renderGlyph()}
    </div>
  );
}

export function ProofTypeIcon({ proofType }: { proofType: string }) {
  switch (proofType) {
    case 'screenshot':
    case 'image':
      return <Camera size={14} />;
    case 'video':
      return <Video size={14} />;
    case 'url':
      return <Globe size={14} />;
    default:
      return <ClipboardList size={14} />;
  }
}
