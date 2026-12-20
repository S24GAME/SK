// SL Global Tasks — Telegram Bot (webhook mode, zero extra dependencies)
// Bot chat only opens the Mini App; all work happens inside the Mini App.
// Env: TELEGRAM_BOT_TOKEN (required), TELEGRAM_BOT_USERNAME,
//      TELEGRAM_WEBHOOK_SECRET, APP_URL / RENDER_EXTERNAL_URL (Mini App URL)
import crypto from 'crypto';

const token = () => process.env['TELEGRAM_BOT_TOKEN'] || '';
// Username learned from getMe at startup — always correct for the token in
// use, so it wins over a possibly wrong/placeholder env value.
let learnedUsername = '';
const PLACEHOLDERS = new Set(['yourbot', 'your_bot', 'bot', 'username', 'telegram_bot_username']);
export const botUsername = () => {
  if (learnedUsername) return learnedUsername;
  const env = (process.env['TELEGRAM_BOT_USERNAME'] || '').trim().replace(/^@/, '');
  if (env && !PLACEHOLDERS.has(env.toLowerCase()) && /^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(env)) {
    return env;
  }
  return 'SL_GLOBAL_TASKS_bot';
};
export const miniAppUrl = () =>
  process.env['APP_URL'] || process.env['RENDER_EXTERNAL_URL'] || '';
export const webhookSecret = () =>
  process.env['TELEGRAM_WEBHOOK_SECRET'] ||
  (token() ? crypto.createHash('sha256').update(token()).digest('hex').slice(0, 32) : '');

async function api(method: string, body: Record<string, unknown>) {
  if (!token()) return null;
  try {
    const r = await fetch(`https://api.telegram.org/bot${token()}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return await r.json().catch(() => null);
  } catch (e) {
    console.error(`Telegram ${method} failed:`, e);
    return null;
  }
}

function openAppKeyboard(startParam?: string) {
  const url = miniAppUrl();
  if (!url) return undefined;
  // Pass the referral code as ?ref= (read directly by the Mini App) as well
  // as tgWebAppStartParam: Telegram does not reliably convert the latter
  // into initData start_param for inline web_app buttons, which silently
  // dropped referral attribution.
  const webAppUrl = startParam
    ? `${url}${url.includes('?') ? '&' : '?'}ref=${encodeURIComponent(startParam)}&tgWebAppStartParam=${encodeURIComponent(startParam)}`
    : url;
  return {
    inline_keyboard: [[{ text: '🚀 Open SL Global Tasks', web_app: { url: webAppUrl } }]],
  };
}

// Pending referral codes from /start <code>, keyed by Telegram user id.
// This is the reliable path: if the user opens the Mini App via the chat
// menu button (which cannot carry ?ref=) instead of the inline button,
// the code is still applied at Telegram auth time.
const pendingReferrals = new Map<string, { code: string; at: number }>();
export function takePendingReferral(telegramId: string): string | undefined {
  const hit = pendingReferrals.get(String(telegramId));
  if (!hit) return undefined;
  pendingReferrals.delete(String(telegramId));
  if (Date.now() - hit.at > 7 * 24 * 3600 * 1000) return undefined;
  return hit.code;
}

const WELCOME =
  '👋 <b>Welcome to SL Global Tasks!</b>\n\nTap the button below to open the app 👇';

export async function handleTelegramUpdate(update: any): Promise<void> {
  const msg = update?.message || update?.edited_message;
  const chatId: number | undefined = msg?.chat?.id;
  const text: string = msg?.text || '';
  if (!chatId || !text) return;

  // Only /start matters; any other message gets the same Mini App button.
  // A referral deep link (t.me/<bot>?start=<code>) is passed silently
  // into the Mini App via tgWebAppStartParam.
  const [rawCmd, ...args] = text.trim().split(/\s+/);
  const cmd = rawCmd.split('@')[0].toLowerCase();
  const startParam = cmd === '/start' ? args.join(' ').trim() || undefined : undefined;
  const fromId = msg?.from?.id;
  if (startParam && fromId) {
    pendingReferrals.set(String(fromId), { code: startParam, at: Date.now() });
  }

  await api('sendMessage', {
    chat_id: chatId,
    text: WELCOME,
    parse_mode: 'HTML',
    reply_markup: openAppKeyboard(startParam),
  });
}

/** Call once on server startup: registers webhook, menu button and commands. */
export async function setupTelegramBot(): Promise<void> {
  if (!token()) {
    console.log('Telegram bot: TELEGRAM_BOT_TOKEN not set, bot disabled.');
    return;
  }
  const url = miniAppUrl();
  if (!url) {
    console.log('Telegram bot: APP_URL/RENDER_EXTERNAL_URL not set, webhook not registered.');
    return;
  }
  const hook = await api('setWebhook', {
    url: `${url.replace(/\/$/, '')}/telegram/webhook`,
    secret_token: webhookSecret(),
    allowed_updates: ['message'],
    drop_pending_updates: true,
  });
  console.log('Telegram setWebhook:', hook?.ok ? 'ok' : hook?.description || 'failed');
  await api('setChatMenuButton', {
    menu_button: { type: 'web_app', text: 'Open App', web_app: { url } },
  });
  await api('setMyCommands', {
    commands: [{ command: 'start', description: 'Open SL Global Tasks' }],
  });
  const me: any = await api('getMe', {});
  if (me?.result?.username) {
    learnedUsername = String(me.result.username).replace(/^@/, '');
    console.log(`Telegram bot ready: @${learnedUsername}`);
  }
}
