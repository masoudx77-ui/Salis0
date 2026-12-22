import { Router } from 'express';
import {
  FREE_WEEKLY_SESSION_LIMIT,
  PRO_MONTHLY_FAIR_USE_LIMIT,
} from '../../shared/constants.ts';
import { startSessionSchema } from '../../shared/schemas.ts';
import { requireAuth, type AuthedRequest } from '../auth.ts';
import {
  db,
  getActiveSubscription,
  getMonthlySessionsUsed,
  getUsageCounter,
} from '../db.ts';
import { maskSessionForViewer } from '../lib/reportMasking.ts';

export const sessionsRouter = Router();

sessionsRouter.use(requireAuth);

sessionsRouter.get('/', (req: AuthedRequest, res) => {
  const isPro = Boolean(getActiveSubscription(req.user!.id));
  const sessions = db.listUserSessions(req.user!.id).map((s) => maskSessionForViewer(s, isPro));
  res.json({ sessions });
});

sessionsRouter.get('/:id', (req: AuthedRequest, res) => {
  const session = db.getSessionById(req.params.id);
  if (!session || session.userId !== req.user!.id) {
    res.status(404).json({ error: 'جلسه تمرین مورد نظر یافت نشد.' });
    return;
  }
  const isPro = Boolean(getActiveSubscription(req.user!.id));
  res.json({ session: maskSessionForViewer(session, isPro) });
});

sessionsRouter.post('/', (req: AuthedRequest, res) => {
  const parsed = startSessionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'اطلاعات شروع جلسه معتبر نیست.' });
    return;
  }

  const activeSub = getActiveSubscription(req.user!.id);
  const isPro = Boolean(activeSub);

  // Server-side Freemium enforcement: Free = 3 sessions/week, Part 1 only
  if (!isPro && parsed.data.part !== 1) {
    res.status(403).json({
      error: 'دسترسی به بخش‌های ۲ و ۳ ویژه اشتراک حرفه‌ای است. با طرح رایگان می‌توانید بخش ۱ را تمرین کنید.',
      code: 'PLAN_REQUIRED',
    });
    return;
  }

  if (!isPro) {
    const usage = getUsageCounter(req.user!.id);
    if (usage.sessionsUsed >= FREE_WEEKLY_SESSION_LIMIT) {
      res.status(403).json({
        error: 'سهمیه ۳ جلسه هفتگی طرح رایگان شما تمام شده است. برای تمرین بیشتر طرح خود را ارتقا دهید.',
        code: 'QUOTA_EXCEEDED',
      });
      return;
    }
  } else {
    // Pro fair-use monthly cap: 80 sessions/month
    const monthlyUsed = getMonthlySessionsUsed(req.user!.id);
    if (monthlyUsed >= PRO_MONTHLY_FAIR_USE_LIMIT) {
      res.status(403).json({
        error: 'سقف مصرف منصفانه ماهانه (۸۰ جلسه در ماه) تکمیل شده است. سهمیه در ابتدای ماه جدید بازنشانی می‌شود.',
        code: 'FAIR_USE_LIMIT',
      });
      return;
    }
  }

  const session = db.createSession({
    userId: req.user!.id,
    part: parsed.data.part,
    scenarioId: parsed.data.scenarioId,
    topicLabelFa: parsed.data.topicLabelFa,
    firstQuestion: parsed.data.firstQuestion,
  });

  db.incrementSessionsCount(req.user!.id);
  res.status(201).json({ session });
});
