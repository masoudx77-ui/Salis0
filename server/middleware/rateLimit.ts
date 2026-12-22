import type { NextFunction, Response } from 'express';
import { DAILY_AI_CALL_LIMIT_FREE, DAILY_AI_CALL_LIMIT_PRO } from '../../shared/constants.ts';
import type { AuthedRequest } from '../auth.ts';
import { db, getActiveSubscription, getUsageCounter } from '../db.ts';

const windowBuckets = new Map<string, number[]>();

export function rateLimitAi(maxPerMinute = 18) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const key = req.user?.id || req.ip || 'anonymous';
    const now = Date.now();
    const windowMs = 60 * 1000;
    const prev = (windowBuckets.get(key) || []).filter((ts) => now - ts < windowMs);

    if (prev.length >= maxPerMinute) {
      res.status(429).json({
        error: 'تعداد درخواست‌های شما در یک دقیقه بیش از حد مجاز است. لطفاً کمی صبر کنید.',
      });
      return;
    }

    prev.push(now);
    windowBuckets.set(key, prev);

    // Check daily AI cap for authenticated users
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
      db.incrementDailyCalls(req.user.id);
    }

    next();
  };
}
