// Cloudflare Workers entry point for Spexa (free Workers + Static Assets + D1).
// Serves /api/health and /api/seeds natively at the edge with zero Node fs dependency,
// applies strict HTTP security headers, and delegates SPA assets to env.ASSETS.
// Full auth/session/AI/billing handlers can run against env.DB using the schema in
// migrations/0001_init.sql (see CLOUDFLARE_DEPLOY.md for the step-by-step setup).

import part1Seeds from '../data/seeds/part1.json';
import part2Seeds from '../data/seeds/part2.json';
import part3Seeds from '../data/seeds/part3.json';

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ success: boolean }>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

export interface Env {
  ASSETS: AssetsBinding;
  DB?: D1Database;
  GEMINI_API_KEY?: string;
  GROQ_API_KEY?: string;
  SESSION_SECRET?: string;
  ADMIN_EMAIL?: string;
  APP_URL?: string;
  ZARINPAL_MERCHANT_ID?: string;
  ZARINPAL_SANDBOX?: string;
  GEMINI_LIVE_MODEL?: string;
  GEMINI_EVAL_MODEL?: string;
  GEMINI_TTS_MODEL?: string;
}

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'microphone=(self), camera=(), geolocation=()',
  'X-Frame-Options': 'DENY',
};

function withSecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(key)) headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function jsonResponse(payload: unknown, status = 200): Response {
  return withSecurityHeaders(
    new Response(JSON.stringify(payload), {
      status,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    })
  );
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // Health check with D1 connectivity probe
    if (url.pathname === '/api/health') {
      let dbReady = false;
      if (env.DB) {
        try {
          await env.DB.prepare('SELECT 1 AS ok').first();
          dbReady = true;
        } catch {
          dbReady = false;
        }
      }
      return jsonResponse({
        ok: true,
        runtime: 'cloudflare-worker',
        dbReady,
        audioValidation: 'pure-ts',
      });
    }

    // Public question banks for Part 1, Part 2, and Part 3
    if (url.pathname === '/api/seeds' && request.method === 'GET') {
      return jsonResponse({
        part1: part1Seeds,
        part2: part2Seeds,
        part3: part3Seeds,
      });
    }

    // Unported API routes return an explicit 501 JSON error rather than falling back to index.html
    if (url.pathname.startsWith('/api/')) {
      return jsonResponse(
        {
          error:
            'این مسیر API هنوز به آداپتور Cloudflare D1 منتقل نشده است. برای اجرای کامل از سرور Node یا تکمیل آداپتور D1 مطابق CLOUDFLARE_DEPLOY.md استفاده کنید.',
        },
        501
      );
    }

    // Serve SPA static assets from dist/
    const assetResponse = await env.ASSETS.fetch(request);
    return withSecurityHeaders(assetResponse);
  },
};
