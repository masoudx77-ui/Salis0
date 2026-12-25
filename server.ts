import cookieParser from 'cookie-parser';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { attachUser, verifyCsrfOnMutation } from './server/auth.ts';
import { config } from './server/config.ts';
import { authRouter } from './server/routes/auth.ts';
import { seedsRouter } from './server/routes/seeds.ts';
import { sessionsRouter } from './server/routes/sessions.ts';
import { aiRouter } from './server/routes/ai.ts';
import { dashboardRouter } from './server/routes/dashboard.ts';
import { billingRouter } from './server/routes/billing.ts';

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=()');
    next();
  });

  // Strict origin allowlist CORS for Capacitor Android APK WebView (never wildcard *)
  const allowedOrigins = new Set<string>(['https://localhost', 'capacitor://localhost']);
  if (config.appUrl) {
    try {
      allowedOrigins.add(new URL(config.appUrl).origin);
    } catch {
      // Ignore malformed APP_URL
    }
  }
  if (config.nodeEnv !== 'production') {
    allowedOrigins.add('http://localhost');
    allowedOrigins.add('http://localhost:3000');
  }

  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
    }
    if (req.method === 'OPTIONS') {
      res.status(origin && allowedOrigins.has(origin) ? 204 : 403).end();
      return;
    }
    next();
  });

  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));
  app.use(verifyCsrfOnMutation);
  app.use(attachUser);

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, app: 'Spexa' });
  });

  // API routes
  app.use('/api/auth', authRouter);
  app.use('/api/seeds', seedsRouter);
  app.use('/api/sessions', sessionsRouter);
  app.use('/api/ai', aiRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/billing', billingRouter);

  // Unknown API route handler
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'مسیر درخواستی یافت نشد.' });
  });

  if (config.nodeEnv !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(config.port, '0.0.0.0', () => {
    console.log(`Spexa server running on http://localhost:${config.port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Spexa server:', err);
  process.exit(1);
});
