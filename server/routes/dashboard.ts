import { Router } from 'express';
import { requireAuth, type AuthedRequest } from '../auth.ts';
import {
  db,
  getMonthlySessionsUsed,
  getSessionLimitForUser,
  getTehranDateKey,
} from '../db.ts';

export const dashboardRouter = Router();

dashboardRouter.use(requireAuth);

function calculateStreakDays(completedDates: string[]): number {
  if (completedDates.length === 0) return 0;
  const uniqueDays = Array.from(
    new Set(completedDates.map((iso) => getTehranDateKey(new Date(iso))))
  ).sort((a, b) => (a > b ? -1 : 1));
  const today = getTehranDateKey(new Date());
  const yesterday = getTehranDateKey(new Date(Date.now() - 24 * 60 * 60 * 1000));
  if (uniqueDays[0] !== today && uniqueDays[0] !== yesterday) {
    return 0;
  }

  let streak = 1;
  for (let i = 1; i < uniqueDays.length; i++) {
    const prev = new Date(`${uniqueDays[i - 1]}T00:00:00Z`).getTime();
    const curr = new Date(`${uniqueDays[i]}T00:00:00Z`).getTime();
    const diffDays = Math.round((prev - curr) / (24 * 60 * 60 * 1000));
    if (diffDays === 1) {
      streak += 1;
    } else {
      break;
    }
  }
  return streak;
}

dashboardRouter.get('/', (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const limits = getSessionLimitForUser(userId);
  const pro = limits.plan !== 'free';
  const sessions = db.listUserSessions(userId);
  const completed = sessions.filter((s) => s.status === 'completed' && s.overallBand !== null);
  const monthlySessionsUsed = getMonthlySessionsUsed(userId);

  const avgBand =
    completed.length > 0
      ? Math.round(
          (completed.reduce((sum, s) => sum + (s.overallBand || 0), 0) / completed.length) * 2
        ) / 2
      : null;

  const streakDays = calculateStreakDays(completed.map((s) => s.finishedAt || s.startedAt));

  if (!pro) {
    res.json({
      isPro: false,
      historyLocked: true,
      firstCompletedSessionId: req.user!.firstCompletedSessionId ?? null,
      activeSessions: sessions
        .filter((s) => s.status === 'active')
        .slice(0, 3)
        .map((s) => ({
          id: s.id,
          part: s.part,
          topicLabelFa: s.topicLabelFa,
          startedAt: s.startedAt,
        })),
      monthlySessionsUsed,
      monthlyFairUseLimit: null,
      summary: {
        streakDays,
        totalCompleted: completed.length,
        averageEstimatedBand: avgBand,
        targetBand: req.user!.targetBand,
      },
      bandTrend: [],
      errorCounts: {
        grammar: 0,
        vocabulary: 0,
        fluency: 0,
        pronunciation: 0,
      },
      recentErrors: [],
      practicePlans: [],
      history: [],
    });
    return;
  }

  const errors = db.listUserErrors(userId);
  const plans = db.listUserPlans(userId);

  const bandTrend = [...completed]
    .reverse()
    .slice(-12)
    .map((s) => ({
      sessionId: s.id,
      date: s.finishedAt || s.startedAt,
      band: s.overallBand as number,
      part: s.part,
      topicLabelFa: s.topicLabelFa,
    }));

  const errorCounts: Record<string, number> = {
    grammar: 0,
    vocabulary: 0,
    fluency: 0,
    pronunciation: 0,
  };
  for (const err of errors) {
    errorCounts[err.type] = (errorCounts[err.type] || 0) + 1;
  }

  res.json({
    isPro: true,
    historyLocked: false,
    firstCompletedSessionId: req.user!.firstCompletedSessionId ?? null,
    activeSessions: sessions
      .filter((s) => s.status === 'active')
      .slice(0, 5)
      .map((s) => ({
        id: s.id,
        part: s.part,
        topicLabelFa: s.topicLabelFa,
        startedAt: s.startedAt,
      })),
    monthlySessionsUsed,
    monthlyFairUseLimit: limits.monthlyLimit,
    summary: {
      streakDays,
      totalCompleted: completed.length,
      averageEstimatedBand: avgBand,
      targetBand: req.user!.targetBand,
    },
    bandTrend,
    errorCounts,
    recentErrors: errors.slice(0, 6),
    practicePlans: plans.slice(0, 5),
    history: sessions.slice(0, 15).map((s) => ({
      id: s.id,
      part: s.part,
      topicLabelFa: s.topicLabelFa,
      startedAt: s.startedAt,
      finishedAt: s.finishedAt,
      status: s.status,
      overallBand: s.overallBand,
      audioAvailable: s.audioAvailable,
      provisional: s.provisional,
      reportTier: s.reportTier,
    })),
  });
});

dashboardRouter.post('/plans/:id/toggle', (req: AuthedRequest, res) => {
  const updated = db.togglePlanCompleted(req.user!.id, req.params.id);
  if (!updated) {
    res.status(404).json({ error: 'برنامه تمرین مورد نظر یافت نشد.' });
    return;
  }
  res.json({ plan: updated });
});
