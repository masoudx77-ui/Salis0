import { Router } from 'express';
import {
  EXAM_SPRINT_SESSION_LIMIT,
  FREE_WEEKLY_SESSION_LIMIT,
  PRO_MONTHLY_FAIR_USE_LIMIT,
} from '../../shared/constants.ts';
import { startSessionSchema } from '../../shared/schemas.ts';
import { requireAuth, type AuthedRequest } from '../auth.ts';
import {
  db,
  getMonthlySessionsUsed,
  getSessionLimitForUser,
  getUsageCounter,
} from '../db.ts';
import { maskSessionForViewer } from '../lib/reportMasking.ts';

export const sessionsRouter = Router();

sessionsRouter.use(requireAuth);

sessionsRouter.get('/', (req: AuthedRequest, res) => {
  const isPro = getSessionLimitForUser(req.user!.id).plan !== 'free';
  const sessions = db.listUserSessions(req.user!.id).map((s) => maskSessionForViewer(s, isPro));
  res.json({ sessions });
});

sessionsRouter.get('/:id', (req: AuthedRequest, res) => {
  const session = db.getSessionById(req.params.id);
  if (!session || session.userId !== req.user!.id) {
    res.status(404).json({ error: 'جلسه تمرین مورد نظر یافت نشد.' });
    return;
  }
  const isPro = getSessionLimitForUser(req.user!.id).plan !== 'free';
  res.json({ session: maskSessionForViewer(session, isPro) });
});

sessionsRouter.post('/', (req: AuthedRequest, res) => {
  const parsed = startSessionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'اطلاعات شروع جلسه معتبر نیست.' });
    return;
  }

  const limits = getSessionLimitForUser(req.user!.id);
  const isPro = limits.plan !== 'free';

  // Server-side Freemium enforcement: Free = Part 1 only
  if (!isPro && parsed.data.part !== 1) {
    res.status(403).json({
      error: 'دسترسی به بخش‌های ۲ و ۳ ویژه اشتراک حرفه‌ای است. با طرح رایگان می‌توانید بخش ۱ را تمرین کنید.',
      code: 'PLAN_REQUIRED',
    });
    return;
  }

  // Check quota up front, but DO NOT deduct until the first real answer is recorded in /api/ai/examiner/turn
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
    const monthlyUsed = getMonthlySessionsUsed(req.user!.id);
    const cap = limits.monthlyLimit ?? PRO_MONTHLY_FAIR_USE_LIMIT;
    if (monthlyUsed >= cap) {
      const capLabel =
        limits.plan === 'exam_sprint'
          ? `${EXAM_SPRINT_SESSION_LIMIT} جلسه در ۱۴ روز`
          : `${PRO_MONTHLY_FAIR_USE_LIMIT} جلسه در ماه`;
      res.status(403).json({
        error: `سقف مصرف منصفانه (${capLabel}) تکمیل شده است.`,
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
    cueCard: parsed.data.cueCard ?? null,
  });

  res.status(201).json({ session });
});
