// SL Global Tasks — Telegram Bot (webhook mode, zero extra dependencies)
// Env: TELEGRAM_BOT_TOKEN (required), TELEGRAM_BOT_USERNAME,
//      TELEGRAM_WEBHOOK_SECRET, APP_URL / RENDER_EXTERNAL_URL (Mini App URL)
import crypto from 'crypto';

const token = () => process.env['TELEGRAM_BOT_TOKEN'] || '';
export const botUsername = () =>
  (process.env['TELEGRAM_BOT_USERNAME'] || '').replace(/^@/, '');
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
  const webAppUrl = startParam
    ? `${url}${url.includes('?') ? '&' : '?'}tgWebAppStartParam=${encodeURIComponent(startParam)}`
    : url;
  return {
    inline_keyboard: [[{ text: '🚀 Open SL Global Tasks', web_app: { url: webAppUrl } }]],
  };
}

async function send(chatId: number, text: string, startParam?: string) {
  await api('sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    reply_markup: openAppKeyboard(startParam),
  });
}

const WELCOME =
  '👋 <b>Welcome to SL Global Tasks!</b>\n\n' +
  '✅ Complete micro-tasks & earn\n' +
  '💼 Post jobs / campaigns\n' +
  '👥 Refer friends & earn bonus\n' +
  '💰 Withdraw via multiple payment methods\n\n' +
  'Tap the button below to open the app 👇';

export async function handleTelegramUpdate(update: any): Promise<void> {
  const msg = update?.message || update?.edited_message;
  const chatId: number | undefined = msg?.chat?.id;
  const text: string = msg?.text || '';
  if (!chatId || !text) return;
  const [rawCmd, ...args] = text.trim().split(/\s+/);
  const cmd = rawCmd.split('@')[0].toLowerCase();
  const arg = args.join(' ').trim();

  switch (cmd) {
    case '/start': {
      // Deep link: t.me/<bot>?start=<referralCode> → passed to Mini App
      await send(chatId, WELCOME, arg || undefined);
      break;
    }
    case '/tasks':
      await send(chatId, '📋 Open the app and go to the <b>Tasks</b> tab to see available tasks.');
      break;
    case '/wallet':
      await send(chatId, '💰 Open the app and go to the <b>Wallet</b> tab for balance & withdrawals.');
      break;
    case '/referral': {
      const me = botUsername();
      await send(
        chatId,
        '👥 Open the app → <b>Referrals</b> tab to copy your personal referral link' +
          (me ? ` (format: https://t.me/${me}?start=YOUR_CODE).` : '.')
      );
      break;
    }
    case '/help':
      await send(
        chatId,
        '🤖 <b>Commands</b>\n/start — Open the app\n/tasks — Available tasks\n/wallet — Balance & withdraw\n/referral — Referral link\n/help — This help'
      );
      break;
    default:
      if (text.startsWith('/')) await send(chatId, 'Unknown command. Try /help');
      else await send(chatId, WELCOME);
  }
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
    commands: [
      { command: 'start', description: 'Open SL Global Tasks' },
      { command: 'tasks', description: 'Available tasks' },
      { command: 'wallet', description: 'Balance & withdraw' },
      { command: 'referral', description: 'Your referral link' },
      { command: 'help', description: 'Help' },
    ],
  });
  const me: any = await api('getMe', {});
  if (me?.result?.username) console.log(`Telegram bot ready: @${me.result.username}`);
}
