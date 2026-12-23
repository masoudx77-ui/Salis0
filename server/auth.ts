import bcrypt from 'bcryptjs';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from './config.ts';
import { db, type StoredUser } from './db.ts';

export interface AuthJwtPayload {
  sub: string;
  email: string;
}

export interface AuthedRequest extends Request {
  user?: StoredUser;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function signAuthToken(user: StoredUser): string {
  const payload: AuthJwtPayload = { sub: user.id, email: user.email };
  return jwt.sign(payload, config.jwtSecret, { expiresIn: '7d' });
}

export function setAuthCookie(res: Response, token: string): void {
  // Emit HttpOnly; Secure; SameSite=None; Partitioned for cross-origin iframe compatibility.
  const maxAge = 7 * 24 * 60 * 60;
  res.setHeader(
    'Set-Cookie',
    `${config.cookieName}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

export function clearAuthCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    `${config.cookieName}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

export function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim() || null;
  }
  const cookieToken = req.cookies?.[config.cookieName];
  if (typeof cookieToken === 'string' && cookieToken.trim()) {
    return cookieToken.trim();
  }
  return null;
}

export function verifyCsrfOnMutation(req: Request, res: Response, next: NextFunction): void {
  const method = req.method.toUpperCase();
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    next();
    return;
  }
  // Bearer header requests are immune to ambient-cookie CSRF (extractToken ignores cookie when Bearer is sent).
  if (req.headers.authorization?.startsWith('Bearer ')) {
    next();
    return;
  }
  // No session cookie present -> nothing to hijack via CSRF (login/signup still protected by rate limits).
  const hasSessionCookie = Boolean(req.cookies?.[config.cookieName]);
  if (!hasSessionCookie) {
    next();
    return;
  }
  // Explicit custom header used by our SPA fetch wrapper.
  if (req.headers['x-requested-with'] === 'SpexaApp') {
    next();
    return;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host.split(',')[0].trim()) {
        next();
        return;
      }
    } catch {
      // Fall through to reject
    }
  }
  // Fail closed when both custom header and verified matching Origin are missing/invalid.
  res.status(403).json({ error: 'درخواست نامعتبر است. لطفاً صفحه را تازه کنید.' });
}

export function attachUser(req: AuthedRequest, _res: Response, next: NextFunction): void {
  const token = extractToken(req);
  if (!token) {
    next();
    return;
  }
  try {
    const decoded = jwt.verify(token, config.jwtSecret) as AuthJwtPayload;
    const user = db.findUserById(decoded.sub);
    if (user) {
      req.user = user;
    }
  } catch {
    // Invalid or expired token: leave req.user undefined
  }
  next();
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'برای ادامه لطفاً وارد حساب کاربری خود شوید.' });
    return;
  }
  next();
}
