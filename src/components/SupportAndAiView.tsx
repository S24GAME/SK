import { useEffect, useState } from 'react';
import {
  Brain,
  ExternalLink,
  Globe,
  Headphones,
  Loader2,
  MapPin,
  Send,
  Upload,
} from 'lucide-react';
import { authFetch } from '../lib/supabase';
import {
  safeHref,
  type SupportTicket,
  type TicketMessage,
  type UserProfile,
} from '../types';

interface SupportAndAiViewProps {
  user: UserProfile | null;
  onRequireAuth: () => void;
}

export function SupportAndAiView({ user, onRequireAuth }: SupportAndAiViewProps) {
  const [section, setSection] = useState<'support' | 'ai-tools'>('support');

  // Support Desk State
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [activeTicketId, setActiveTicketId] = useState<number | null>(null);
  const [messages, setMessages] = useState<TicketMessage[]>([]);
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('Task Proof');
  const [priority, setPriority] = useState('normal');
  const [newMessage, setNewMessage] = useState('');
  const [replyText, setReplyText] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [attachmentMime, setAttachmentMime] = useState('');
  const [uploading, setUploading] = useState(false);
  const [ticketBusy, setTicketBusy] = useState(false);

  // AI Grounding & Thinking Tools State
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResult, setSearchResult] = useState<{
    answer: string;
    sources: Array<{ title: string; uri: string }>;
  } | null>(null);

  const [mapsQuery, setMapsQuery] = useState('');
  const [mapsResult, setMapsResult] = useState<{
    markdown: string;
    places: Array<{ title: string; uri: string; snippets: string[] }>;
  } | null>(null);

  const [thinkingPrompt, setThinkingPrompt] = useState('');
  const [thinkingResult, setThinkingResult] = useState('');
  const [aiBusy, setAiBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  const loadTickets = async () => {
    if (!user) return;
    try {
      const res = await authFetch('/api/support/tickets');
      const data = await res.json();
      if (Array.isArray(data.tickets)) {
        setTickets(data.tickets);
        if (!activeTicketId && data.tickets[0]) {
          setActiveTicketId(data.tickets[0].id);
        }
      }
    } catch {
      // Ignore
    }
  };

  const loadMessages = async (ticketId: number) => {
    try {
      const res = await authFetch(`/api/support/tickets/${ticketId}/messages`);
      const data = await res.json();
      if (Array.isArray(data.messages)) setMessages(data.messages);
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    if (user) loadTickets();
  }, [user]);

  useEffect(() => {
    if (user && activeTicketId) loadMessages(activeTicketId);
  }, [user, activeTicketId]);

  const handleUpload = async (file: File | undefined) => {
    if (!file || !user) return;
    setUploading(true);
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
      setAttachmentUrl(data.url);
      setAttachmentMime(data.mimeType);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleCreateTicket = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setTicketBusy(true);
    setError('');
    try {
      const res = await authFetch('/api/support/tickets', {
        method: 'POST',
        body: JSON.stringify({
          subject,
          category,
          priority,
          message: newMessage,
          attachmentUrl,
          attachmentMime,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to create ticket.');
        return;
      }
      setSubject('');
      setNewMessage('');
      setAttachmentUrl('');
      setAttachmentMime('');
      await loadTickets();
      setActiveTicketId(data.ticket.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create ticket.');
    } finally {
      setTicketBusy(false);
    }
  };

  const handleSendReply = async () => {
    if (!activeTicketId || (!replyText.trim() && !attachmentUrl)) return;
    setTicketBusy(true);
    try {
      const res = await authFetch(`/api/support/tickets/${activeTicketId}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          message: replyText,
          attachmentUrl,
          attachmentMime,
        }),
      });
      if (res.ok) {
        setReplyText('');
        setAttachmentUrl('');
        setAttachmentMime('');
        await loadMessages(activeTicketId);
      }
    } finally {
      setTicketBusy(false);
    }
  };

  const handleSearchAssist = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setAiBusy('search');
    setError('');
    try {
      const res = await authFetch('/api/ai/search-assist', {
        method: 'POST',
        body: JSON.stringify({ query: searchQuery }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Search grounding error');
      setSearchResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search assist failed.');
    } finally {
      setAiBusy(null);
    }
  };

  const handleMapsDiscovery = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setAiBusy('maps');
    setError('');
    try {
      let coords: { latitude: number; longitude: number } | undefined;
      if (navigator.geolocation) {
        coords = await new Promise((resolve) => {
          navigator.geolocation.getCurrentPosition(
            (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
            () => resolve(undefined),
            { timeout: 4000 },
          );
        });
      }
      const res = await authFetch('/api/ai/maps-discovery', {
        method: 'POST',
        body: JSON.stringify({
          query: mapsQuery,
          ...(coords || {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Maps grounding error');
      setMapsResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Maps discovery failed.');
    } finally {
      setAiBusy(null);
    }
  };

  const handleThinkingAnalyze = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setAiBusy('thinking');
    setError('');
    try {
      const res = await authFetch('/api/ai/thinking-analyze', {
        method: 'POST',
        body: JSON.stringify({ prompt: thinkingPrompt }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Thinking analysis failed');
      setThinkingResult(data.analysis);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis failed.');
    } finally {
      setAiBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Support & AI Intelligence</h1>
          <p className="text-xs text-emerald-300/75">
            Direct support ticketing with media attachments and Gemini-grounded task intelligence.
          </p>
        </div>

        <div className="flex items-center p-1 rounded-xl bg-[#0B1F17] border border-emerald-500/20 self-start">
          <button
            type="button"
            onClick={() => setSection('support')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap ${
              section === 'support'
                ? 'bg-[#D4AF37] text-[#06130E]'
                : 'text-emerald-200/80 hover:text-white'
            }`}
          >
            <Headphones size={14} />
            <span>Support Tickets</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('ai-tools')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap ${
              section === 'ai-tools'
                ? 'bg-[#D4AF37] text-[#06130E]'
                : 'text-emerald-200/80 hover:text-white'
            }`}
          >
            <Brain size={14} />
            <span>AI Research & Maps</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl border border-red-400/35 bg-red-950/40 text-red-200 text-xs">
          {error}
        </div>
      )}

      {section === 'support' ? (
        !user ? (
          <div className="glass-panel rounded-2xl p-8 text-center space-y-4">
            <p className="text-sm text-emerald-100">Sign in to open or view support tickets.</p>
            <button
              type="button"
              onClick={onRequireAuth}
              className="min-h-[44px] px-6 rounded-xl gold-gradient-btn text-sm font-semibold"
            >
              Sign In
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Create Ticket + Ticket List */}
            <div className="space-y-4">
              <div className="glass-panel rounded-2xl p-4 space-y-3">
                <h2 className="text-sm font-bold text-white">New Support Ticket</h2>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Subject"
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="min-h-[40px] px-2.5 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white"
                  >
                    <option>Task Proof</option>
                    <option>Deposit</option>
                    <option>Withdraw</option>
                    <option>Honor Score</option>
                    <option>General</option>
                  </select>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value)}
                    className="min-h-[40px] px-2.5 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white"
                  >
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
                <textarea
                  rows={3}
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  placeholder="Describe your issue..."
                  className="w-full p-3 rounded-xl bg-[#06130E] border border-emerald-500/20 text-xs text-white"
                />
                <label className="flex items-center justify-center gap-2 min-h-[40px] px-3 rounded-xl border border-dashed border-emerald-500/30 text-xs text-emerald-200 cursor-pointer">
                  {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                  <span>
                    {attachmentUrl ? 'Screenshot/Video Attached' : 'Attach Screenshot or Video'}
                  </span>
                  <input
                    type="file"
                    accept="image/*,video/*"
                    className="hidden"
                    onChange={(e) => handleUpload(e.target.files?.[0])}
                  />
                </label>
                <button
                  type="button"
                  onClick={handleCreateTicket}
                  disabled={ticketBusy || uploading}
                  className="w-full min-h-[42px] rounded-xl gold-gradient-btn text-xs font-semibold"
                >
                  Create Ticket
                </button>
              </div>

              <div className="glass-panel rounded-2xl p-4 space-y-2">
                <h2 className="text-sm font-bold text-white">Your Tickets</h2>
                {tickets.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTicketId(t.id)}
                    className={`w-full text-left p-3 rounded-xl border transition-colors ${
                      activeTicketId === t.id
                        ? 'border-[#D4AF37] bg-[#D4AF37]/10'
                        : 'border-emerald-500/15 bg-[#06130E]/60 hover:border-emerald-400/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-white truncate">{t.subject}</span>
                      <span className="text-[#F3D37A] capitalize shrink-0">{t.status}</span>
                    </div>
                    <p className="text-[11px] text-emerald-300/70 mt-1">
                      {t.category} · {new Date(t.updatedAt).toLocaleDateString()}
                    </p>
                  </button>
                ))}
                {tickets.length === 0 && (
                  <p className="text-xs text-emerald-300/70">No tickets opened yet.</p>
                )}
              </div>
            </div>

            {/* Active Ticket Conversation */}
            <div className="lg:col-span-2 glass-panel rounded-2xl p-5 flex flex-col justify-between min-h-[420px]">
              {activeTicketId ? (
                <>
                  <div className="space-y-3 overflow-y-auto max-h-[380px] pr-1">
                    {messages.map((m) => (
                      <div
                        key={m.id}
                        className={`p-3 rounded-xl text-xs space-y-1.5 max-w-[85%] ${
                          m.senderRole === 'User'
                            ? 'ml-auto bg-[#D4AF37]/15 border border-[#D4AF37]/30 text-emerald-50'
                            : 'mr-auto bg-emerald-950/80 border border-emerald-500/20 text-emerald-100'
                        }`}
                      >
                        <p className="text-[10px] text-[#F3D37A] font-semibold">
                          {m.senderRole} · {new Date(m.createdAt).toLocaleTimeString()}
                        </p>
                        <p className="whitespace-pre-wrap">{m.message}</p>
                        {m.attachmentUrl && (
                          <a
                            href={safeHref(m.attachmentUrl)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#F3D37A] underline"
                          >
                            View Attachment <ExternalLink size={12} />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="pt-4 mt-4 border-t border-emerald-500/15 flex items-center gap-2">
                    <input
                      type="text"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Write a reply..."
                      className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#06130E] border border-emerald-500/25 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={handleSendReply}
                      disabled={ticketBusy}
                      className="min-h-[44px] px-4 rounded-xl gold-gradient-btn text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Send size={14} />
                      <span>Send</span>
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex-1 flex items-center justify-center text-xs text-emerald-300/70">
                  Select a ticket or create a new one to chat with support.
                </div>
              )}
            </div>
          </div>
        )
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Google Search Grounding */}
          <div className="glass-panel rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-[#F3D37A]">
              <Globe size={18} />
              <h2 className="text-sm font-bold text-white">Live Web Verification (Search)</h2>
            </div>
            <p className="text-xs text-emerald-200/75">
              Verify brand domains, official handles, or current campaign rules using Google Search
              grounding.
            </p>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="e.g. Official Telegram bot verification guidelines"
              className="w-full min-h-[42px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/25 text-xs text-white"
            />
            <button
              type="button"
              onClick={handleSearchAssist}
              disabled={aiBusy !== null}
              className="w-full min-h-[42px] rounded-xl gold-gradient-btn text-xs font-semibold"
            >
              {aiBusy === 'search' ? 'Searching...' : 'Verify with Google Search'}
            </button>
            {searchResult && (
              <div className="glass-card-subtle rounded-xl p-3 space-y-2 text-xs">
                <p className="text-emerald-100 whitespace-pre-wrap">{searchResult.answer}</p>
                {searchResult.sources.length > 0 && (
                  <div className="pt-2 border-t border-emerald-500/15 space-y-1">
                    <p className="font-semibold text-[#F3D37A]">Sources:</p>
                    {searchResult.sources.map((s) => (
                      <a
                        key={s.uri}
                        href={safeHref(s.uri)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block text-emerald-300 hover:underline truncate"
                      >
                        {s.title}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Google Maps Grounding */}
          <div className="glass-panel rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-[#F3D37A]">
              <MapPin size={18} />
              <h2 className="text-sm font-bold text-white">Local Review Finder (Maps)</h2>
            </div>
            <p className="text-xs text-emerald-200/75">
              Discover verified real-world businesses for local review & check-in campaigns via
              Google Maps grounding.
            </p>
            <input
              type="text"
              value={mapsQuery}
              onChange={(e) => setMapsQuery(e.target.value)}
              placeholder="e.g. Top coffee shops or tech hubs nearby"
              className="w-full min-h-[42px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/25 text-xs text-white"
            />
            <button
              type="button"
              onClick={handleMapsDiscovery}
              disabled={aiBusy !== null}
              className="w-full min-h-[42px] rounded-xl gold-gradient-btn text-xs font-semibold"
            >
              {aiBusy === 'maps' ? 'Locating...' : 'Find Places on Maps'}
            </button>
            {mapsResult && (
              <div className="glass-card-subtle rounded-xl p-3 space-y-2 text-xs">
                <p className="text-emerald-100 whitespace-pre-wrap">{mapsResult.markdown}</p>
                {mapsResult.places.length > 0 && (
                  <div className="pt-2 border-t border-emerald-500/15 space-y-1.5">
                    <p className="font-semibold text-[#F3D37A]">Google Maps Places:</p>
                    {mapsResult.places.map((p) => (
                      <a
                        key={p.uri}
                        href={safeHref(p.uri)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1.5 text-emerald-300 hover:underline"
                      >
                        <ExternalLink size={12} className="shrink-0" />
                        <span className="truncate">{p.title}</span>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* High Thinking Mode */}
          <div className="glass-panel rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-[#F3D37A]">
              <Brain size={18} />
              <h2 className="text-sm font-bold text-white">Deep Fraud & Campaign Strategist</h2>
            </div>
            <p className="text-xs text-emerald-200/75">
              Uses Gemini High Thinking mode to evaluate complex campaign targeting, anti-fraud
              rules, or proof disputes.
            </p>
            <textarea
              rows={2}
              value={thinkingPrompt}
              onChange={(e) => setThinkingPrompt(e.target.value)}
              placeholder="Ask a complex campaign optimization or fraud defense question..."
              className="w-full p-3 rounded-xl bg-[#06130E] border border-emerald-500/25 text-xs text-white"
            />
            <button
              type="button"
              onClick={handleThinkingAnalyze}
              disabled={aiBusy !== null}
              className="w-full min-h-[42px] rounded-xl gold-gradient-btn text-xs font-semibold"
            >
              {aiBusy === 'thinking' ? 'Deep Thinking...' : 'Run Deep Analysis'}
            </button>
            {thinkingResult && (
              <div className="glass-card-subtle rounded-xl p-3 text-xs text-emerald-100 whitespace-pre-wrap max-h-60 overflow-y-auto">
                {thinkingResult}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
