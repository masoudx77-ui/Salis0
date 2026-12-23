import type { NextFunction, Request, Response } from 'express';
import { DAILY_AI_CALL_LIMIT_FREE, DAILY_AI_CALL_LIMIT_PRO } from '../../shared/constants.ts';
import type { AuthedRequest } from '../auth.ts';
import { db, getActiveSubscription, getUsageCounter } from '../db.ts';

const windowBuckets = new Map<string, number[]>();
const WINDOW_MS = 60 * 1000;
let lastPruneAt = Date.now();

function pruneBuckets(now: number): void {
  if (now - lastPruneAt < 5 * 60 * 1000 && windowBuckets.size < 1000) return;
  lastPruneAt = now;
  for (const [key, timestamps] of windowBuckets.entries()) {
    const active = timestamps.filter((ts) => now - ts < WINDOW_MS);
    if (active.length === 0) {
      windowBuckets.delete(key);
    } else {
      windowBuckets.set(key, active);
    }
  }
}

function checkSlidingWindow(key: string, maxPerMinute: number): boolean {
  const now = Date.now();
  pruneBuckets(now);
  const prev = (windowBuckets.get(key) || []).filter((ts) => now - ts < WINDOW_MS);
  if (prev.length >= maxPerMinute) {
    return false;
  }
  prev.push(now);
  windowBuckets.set(key, prev);
  return true;
}

export function rateLimitAuth(maxPerMinute = 15) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || 'unknown';
    const key = `auth:${req.path}:${ip}`;
    if (!checkSlidingWindow(key, maxPerMinute)) {
      res.status(429).json({
        error: 'تعداد تلاش‌های شما بیش از حد مجاز است. لطفاً یک دقیقه صبر کنید و دوباره امتحان کنید.',
      });
      return;
    }
    next();
  };
}

export function rateLimitAi(maxPerMinute = 18) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const key = `ai:${req.user?.id || req.ip || 'anonymous'}`;
    if (!checkSlidingWindow(key, maxPerMinute)) {
      res.status(429).json({
        error: 'تعداد درخواست‌های شما در یک دقیقه بیش از حد مجاز است. لطفاً کمی صبر کنید.',
      });
      return;
    }

    // Check daily AI cap before running handler, but ONLY deduct once the request is valid/handled
    if (req.user) {
      const sub = getActiveSubscription(req.user.id);
      const limit = sub ? DAILY_AI_CALL_LIMIT_PRO : DAILY_AI_CALL_LIMIT_FREE;
      const usage = getUsageCounter(req.user.id);
      if (usage.dailyCalls >= limit) {
        res.status(429).json({
          error: 'سقف روزانه درخواست‌های هوشمند شما تمام شده است. فردا دوباره امتحان کنید یا طرح خود را ارتقا دهید.',
        });
        return;
      }

      const userId = req.user.id;
      res.on('finish', () => {
        // Do not penalize users for client validation errors (400/404/413/429) or auth errors (401/403)
        if (
          res.statusCode !== 400 &&
          res.statusCode !== 401 &&
          res.statusCode !== 403 &&
          res.statusCode !== 404 &&
          res.statusCode !== 413 &&
          res.statusCode !== 429
        ) {
          db.incrementDailyCalls(userId);
        }
      });
    }

    next();
  };
}
