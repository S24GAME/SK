import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { handleTelegramUpdate, setupTelegramBot, webhookSecret } from './src/lib/telegramBot.ts';
import { ensureTables } from './src/db/ensureTables.ts';
import { createAdminRouter } from './src/routes/adminRoutes.ts';
import { createUserRouter, UPLOADS_DIR } from './src/routes/userRoutes.ts';

async function startServer() {
  const app = express();
  const PORT = Number(process.env['PORT']) || 3000;

  app.set('trust proxy', 1);

  // Security headers (allow iframe embedding in AI Studio / Telegram WebView)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Strict origin validation for mutating API requests when Origin header is present
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    if (origin && host) {
      try {
        const originHost = new URL(origin).host;
        const allowedHosts = new Set([String(host)]);
        if (process.env['APP_URL']) {
          allowedHosts.add(new URL(process.env['APP_URL']).host);
        }
        if (process.env['RENDER_EXTERNAL_URL']) {
          allowedHosts.add(new URL(process.env['RENDER_EXTERNAL_URL']).host);
        }
        if (allowedHosts.has(originHost)) {
          res.setHeader('Access-Control-Allow-Origin', origin);
          res.setHeader('Vary', 'Origin');
          res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
          res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
        }
      } catch {
        // Ignore malformed Origin header
      }
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '4mb' }));

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 180,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please slow down.' },
  });
  app.use('/api', apiLimiter);

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'SL Global Tasks', timestamp: new Date().toISOString() });
  });

  // Safe file serving for uploaded proofs & receipts
  app.get('/api/uploads/:filename', (req, res) => {
    const raw = path.basename(req.params['filename'] || '');
    if (!/^[a-zA-Z0-9_.\-]+$/.test(raw)) {
      res.status(400).json({ error: 'Invalid filename.' });
      return;
    }
    const resolved = path.resolve(UPLOADS_DIR, raw);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    if (req.query['download']) {
      res.setHeader('Content-Disposition', `attachment; filename="${raw}"`);
    }
    res.sendFile(resolved);
  });

  // Telegram Bot webhook (secret header verified when configured)
  app.post('/telegram/webhook', (req, res) => {
    const secret = webhookSecret();
    if (secret && req.headers['x-telegram-bot-api-secret-token'] !== secret) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    res.status(200).json({ ok: true });
    handleTelegramUpdate(req.body).catch((e) => console.error('Telegram update error:', e));
  });

  app.use('/api', createUserRouter());
  app.use('/api/admin', createAdminRouter());
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (process.env['NODE_ENV'] !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  // Create tables on a fresh database (free Render has no preDeploy step).
  // Never block startup forever if the database is unreachable.
  try {
    await Promise.race([
      ensureTables(),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('ensureTables timed out after 25s')), 25000),
      ),
    ]);
  } catch (e) {
    console.error('ensureTables failed (server will still start):', e);
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`SL Global Tasks server running on http://0.0.0.0:${PORT}`);
    setupTelegramBot().catch((e) => console.error('Telegram setup error:', e));
  });

  const shutdown = () => {
    server.close(() => {
      process.exit(0);
    });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start SL Global Tasks server:', err);
  process.exit(1);
});
