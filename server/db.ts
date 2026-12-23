import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { PaidPlanId, PlanId } from '../shared/constants.ts';
import {
  EXAM_SPRINT_SESSION_LIMIT,
  FREE_WEEKLY_SESSION_LIMIT,
  PRO_MONTHLY_FAIR_USE_LIMIT,
} from '../shared/constants.ts';
import type {
  ErrorType,
  EvaluationResult,
  Part2Seed,
  PaymentProviderId,
  PracticePlanRecord,
  PublicUser,
  PurchaseRecord,
  ReportTier,
  SelfLevel,
  SessionRecord,
  SttSource,
  TurnRecord,
  UserRole,
} from '../shared/types.ts';
import { config } from './config.ts';

export interface StoredUser {
  id: string;
  email: string;
  name: string | null;
  passwordHash: string;
  role: UserRole;
  targetBand: number;
  examDate: string | null;
  selfLevel: SelfLevel | null;
  onboardedAt: string | null;
  keepAudioHistory: boolean;
  privacyNoticeAccepted: boolean;
  firstCompletedSessionId: string | null;
  createdAt: string;
}

export interface StoredErrorLog {
  id: string;
  userId: string;
  sessionId: string;
  type: ErrorType;
  userSaid: string | null;
  better: string;
  explanationFa: string;
  createdAt: string;
}

export interface StoredSubscription {
  id: string;
  userId: string;
  plan: PlanId;
  status: 'active' | 'pending' | 'expired' | 'cancelled';
  expiresAt: string | null;
  createdAt: string;
}

export interface StoredUsageCounter {
  userId: string;
  weekStart: string;
  monthStart: string;
  sessionsUsed: number;
  sessionsMonthUsed: number;
  dailyDate: string;
  dailyCalls: number;
}

export interface StoredPasswordReset {
  tokenHash: string;
  userId: string;
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
}

interface DatabaseShape {
  users: StoredUser[];
  sessions: SessionRecord[];
  errorLogs: StoredErrorLog[];
  practicePlans: PracticePlanRecord[];
  subscriptions: StoredSubscription[];
  purchases: PurchaseRecord[];
  usageCounters: StoredUsageCounter[];
  passwordResets: StoredPasswordReset[];
}

function getPaths(): { dataDir: string; dbFile: string } {
  const dataDir = path.resolve(process.env.DATA_DIR?.trim() || config.dataDir || path.join(process.cwd(), 'data'));
  return { dataDir, dbFile: path.join(dataDir, 'spexa-store.json') };
}

function emptyDb(): DatabaseShape {
  return {
    users: [],
    sessions: [],
    errorLogs: [],
    practicePlans: [],
    subscriptions: [],
    purchases: [],
    usageCounters: [],
    passwordResets: [],
  };
}

let cache: DatabaseShape | null = null;
let loadedDbFile = '';

function ensureDir(dir: string) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function normalizeLegacyPlan(plan: string): PlanId {
  if (plan === 'monthly') return 'pro_monthly';
  if (plan === 'yearly') return 'pro_yearly';
  if (
    plan === 'free' ||
    plan === 'pro_monthly' ||
    plan === 'pro_yearly' ||
    plan === 'exam_sprint'
  ) {
    return plan;
  }
  return 'free';
}

function loadDb(): DatabaseShape {
  const { dataDir, dbFile } = getPaths();
  if (cache && loadedDbFile === dbFile) return cache;
  ensureDir(dataDir);
  loadedDbFile = dbFile;

  if (!fs.existsSync(dbFile)) {
    cache = emptyDb();
    saveDb();
    return cache;
  }
  try {
    const raw = fs.readFileSync(dbFile, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<DatabaseShape>;
    const users = (Array.isArray(parsed.users) ? parsed.users : []).map((u) => ({
      ...u,
      keepAudioHistory: Boolean(u.keepAudioHistory),
      privacyNoticeAccepted: Boolean(u.privacyNoticeAccepted),
      firstCompletedSessionId: u.firstCompletedSessionId ?? null,
    }));
    const subscriptions = (Array.isArray(parsed.subscriptions) ? parsed.subscriptions : []).map(
      (s) => ({
        ...s,
        plan: normalizeLegacyPlan(s.plan),
      })
    );
    const sessions = (Array.isArray(parsed.sessions) ? parsed.sessions : []).map((s) => ({
      ...s,
      cueCard: s.cueCard ?? null,
      quotaCharged:
        typeof s.quotaCharged === 'boolean'
          ? s.quotaCharged
          : s.status === 'completed' || s.turns?.some((t) => Boolean(t.userTranscript)),
      audioAvailable: Boolean(s.audioAvailable),
      provisional: Boolean(s.provisional),
      confidence: s.confidence ?? null,
      reportTier: (s.reportTier === 'full' ? 'full' : 'basic') as ReportTier,
    }));
    cache = {
      users,
      sessions,
      errorLogs: Array.isArray(parsed.errorLogs) ? parsed.errorLogs : [],
      practicePlans: Array.isArray(parsed.practicePlans) ? parsed.practicePlans : [],
      subscriptions,
      purchases: Array.isArray(parsed.purchases) ? parsed.purchases : [],
      usageCounters: (Array.isArray(parsed.usageCounters) ? parsed.usageCounters : []).map(
        (c) => ({
          ...c,
          monthStart: c.monthStart || c.weekStart?.slice(0, 7) + '-01',
          sessionsMonthUsed:
            typeof c.sessionsMonthUsed === 'number' ? c.sessionsMonthUsed : c.sessionsUsed || 0,
        })
      ),
      passwordResets: Array.isArray(parsed.passwordResets) ? parsed.passwordResets : [],
    };
  } catch {
    cache = emptyDb();
  }
  return cache;
}

function saveDb() {
  if (!cache) return;
  const { dataDir, dbFile } = getPaths();
  ensureDir(dataDir);
  // Unique temp filename prevents concurrent writes from clobbering the same .tmp file
  const tmpFile = `${dbFile}.${process.pid}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(cache, null, 2), 'utf-8');
  fs.renameSync(tmpFile, dbFile);
}

/**
 * Format a Date into YYYY-MM-DD in Asia/Tehran timezone so Iranian users'
 * daily limits, weekly quotas, and practice streaks reset at Tehran midnight.
 */
export function getTehranDateKey(date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Tehran',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    // Fallback UTC+03:30 offset if Intl timezone data is unavailable
    return new Date(date.getTime() + 3.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
  }
}

export function getIsoWeekStart(date = new Date()): string {
  const key = getTehranDateKey(date);
  const d = new Date(`${key}T00:00:00Z`);
  const day = d.getUTCDay(); // 0 = Sun, 6 = Sat
  const diff = (day + 1) % 7; // Iranian week starts Saturday
  d.setUTCDate(d.getUTCDate() - diff);
  return d.toISOString().slice(0, 10);
}

export function getMonthStart(date = new Date()): string {
  return `${getTehranDateKey(date).slice(0, 7)}-01`;
}

export function getTodayKey(date = new Date()): string {
  return getTehranDateKey(date);
}

export function getActiveSubscription(userId: string): StoredSubscription | null {
  const store = loadDb();
  const now = Date.now();
  const subs = store.subscriptions
    .filter((s) => s.userId === userId && s.status === 'active')
    .sort((a, b) => {
      const expA = a.expiresAt ? new Date(a.expiresAt).getTime() : 0;
      const expB = b.expiresAt ? new Date(b.expiresAt).getTime() : 0;
      return expB - expA;
    });

  for (const sub of subs) {
    if (!sub.expiresAt || new Date(sub.expiresAt).getTime() > now) {
      return sub;
    }
  }
  return null;
}

export function isUserPro(userId: string): boolean {
  const sub = getActiveSubscription(userId);
  return Boolean(sub && sub.plan !== 'free');
}

export function getSessionLimitForUser(userId: string): {
  weeklyLimit: number | null;
  monthlyLimit: number | null;
  plan: PlanId;
} {
  const sub = getActiveSubscription(userId);
  if (!sub || sub.plan === 'free') {
    return { weeklyLimit: FREE_WEEKLY_SESSION_LIMIT, monthlyLimit: null, plan: 'free' };
  }
  if (sub.plan === 'exam_sprint') {
    return { weeklyLimit: null, monthlyLimit: EXAM_SPRINT_SESSION_LIMIT, plan: sub.plan };
  }
  return { weeklyLimit: null, monthlyLimit: PRO_MONTHLY_FAIR_USE_LIMIT, plan: sub.plan };
}

export function getUsageCounter(userId: string): StoredUsageCounter {
  const store = loadDb();
  const weekStart = getIsoWeekStart();
  const monthStart = getMonthStart();
  const today = getTodayKey();

  let counter = store.usageCounters.find((c) => c.userId === userId && c.weekStart === weekStart);
  if (!counter) {
    const sameMonth = store.usageCounters
      .filter((c) => c.userId === userId && c.monthStart === monthStart)
      .sort((a, b) => (a.weekStart > b.weekStart ? -1 : 1))[0];

    counter = {
      userId,
      weekStart,
      monthStart,
      sessionsUsed: 0,
      sessionsMonthUsed: sameMonth?.sessionsMonthUsed || 0,
      dailyDate: today,
      dailyCalls: 0,
    };
    store.usageCounters.push(counter);
    saveDb();
  } else {
    let dirty = false;
    if (counter.monthStart !== monthStart) {
      counter.monthStart = monthStart;
      counter.sessionsMonthUsed = 0;
      dirty = true;
    }
    if (counter.dailyDate !== today) {
      counter.dailyDate = today;
      counter.dailyCalls = 0;
      dirty = true;
    }
    if (dirty) saveDb();
  }
  return counter;
}

export function getMonthlySessionsUsed(userId: string): number {
  const store = loadDb();
  const monthStart = getMonthStart();
  return store.usageCounters
    .filter((c) => c.userId === userId && c.monthStart === monthStart)
    .reduce((maxVal, c) => Math.max(maxVal, c.sessionsMonthUsed || 0), 0);
}

export function toPublicUser(user: StoredUser): PublicUser {
  const activeSub = getActiveSubscription(user.id);
  const usage = getUsageCounter(user.id);
  const limits = getSessionLimitForUser(user.id);

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    targetBand: user.targetBand,
    examDate: user.examDate,
    selfLevel: user.selfLevel,
    onboardedAt: user.onboardedAt,
    createdAt: user.createdAt,
    keepAudioHistory: false, // Permanent audio storage disabled until Object Storage (R2/S3) is attached
    privacyNoticeAccepted: Boolean(user.privacyNoticeAccepted),
    firstCompletedSessionId: user.firstCompletedSessionId,
    activePlan: limits.plan,
    subscriptionExpiresAt: activeSub?.expiresAt ?? null,
    weeklySessionsUsed: usage.sessionsUsed,
    weeklySessionLimit: limits.weeklyLimit,
    monthlySessionsUsed: getMonthlySessionsUsed(user.id),
    monthlySessionLimit: limits.monthlyLimit,
  };
}

function hashResetToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export const db = {
  /** Reset in-memory cache (used by tests switching DATA_DIR). */
  resetCacheForTests(): void {
    cache = null;
    loadedDbFile = '';
  },

  findUserByEmail(email: string): StoredUser | null {
    const normalized = email.trim().toLowerCase();
    return loadDb().users.find((u) => u.email === normalized) ?? null;
  },

  findUserById(id: string): StoredUser | null {
    return loadDb().users.find((u) => u.id === id) ?? null;
  },

  createUser(input: { email: string; name: string; passwordHash: string }): StoredUser {
    const store = loadDb();
    const user: StoredUser = {
      id: crypto.randomUUID(),
      email: input.email.trim().toLowerCase(),
      name: input.name.trim(),
      passwordHash: input.passwordHash,
      role: 'user',
      targetBand: 6.5,
      examDate: null,
      selfLevel: null,
      onboardedAt: null,
      keepAudioHistory: false,
      privacyNoticeAccepted: false,
      firstCompletedSessionId: null,
      createdAt: new Date().toISOString(),
    };
    store.users.push(user);
    saveDb();
    return user;
  },

  updateUserPassword(userId: string, passwordHash: string): StoredUser | null {
    const store = loadDb();
    const user = store.users.find((u) => u.id === userId);
    if (!user) return null;
    user.passwordHash = passwordHash;
    saveDb();
    return user;
  },

  deleteUserAndData(userId: string): boolean {
    const store = loadDb();
    const before = store.users.length;
    store.users = store.users.filter((u) => u.id !== userId);
    if (store.users.length === before) return false;
    store.sessions = store.sessions.filter((s) => s.userId !== userId);
    store.errorLogs = store.errorLogs.filter((e) => e.userId !== userId);
    store.practicePlans = store.practicePlans.filter((p) => p.userId !== userId);
    store.subscriptions = store.subscriptions.filter((s) => s.userId !== userId);
    store.purchases = store.purchases.filter((p) => p.userId !== userId);
    store.usageCounters = store.usageCounters.filter((c) => c.userId !== userId);
    store.passwordResets = store.passwordResets.filter((r) => r.userId !== userId);
    saveDb();
    return true;
  },

  createPasswordResetToken(userId: string, ttlMinutes = 30): string {
    const store = loadDb();
    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = hashResetToken(rawToken);
    const now = Date.now();
    // Prune expired reset records
    store.passwordResets = store.passwordResets.filter(
      (r) => !r.usedAt && new Date(r.expiresAt).getTime() > now
    );
    store.passwordResets.push({
      tokenHash,
      userId,
      expiresAt: new Date(now + ttlMinutes * 60 * 1000).toISOString(),
      usedAt: null,
      createdAt: new Date(now).toISOString(),
    });
    saveDb();
    return rawToken;
  },

  consumePasswordResetToken(rawToken: string): StoredUser | null {
    const store = loadDb();
    const tokenHash = hashResetToken(rawToken.trim());
    const now = Date.now();
    const record = store.passwordResets.find(
      (r) => r.tokenHash === tokenHash && !r.usedAt && new Date(r.expiresAt).getTime() > now
    );
    if (!record) return null;
    record.usedAt = new Date(now).toISOString();
    saveDb();
    return store.users.find((u) => u.id === record.userId) ?? null;
  },

  updateUserOnboarding(
    userId: string,
    input: { targetBand: number; examDate: string | null; selfLevel: SelfLevel }
  ): StoredUser | null {
    const store = loadDb();
    const user = store.users.find((u) => u.id === userId);
    if (!user) return null;
    user.targetBand = input.targetBand;
    user.examDate = input.examDate;
    user.selfLevel = input.selfLevel;
    user.onboardedAt = new Date().toISOString();
    saveDb();
    return user;
  },

  updateUserPrivacySettings(
    userId: string,
    input: { keepAudioHistory?: boolean; privacyNoticeAccepted?: boolean }
  ): StoredUser | null {
    const store = loadDb();
    const user = store.users.find((u) => u.id === userId);
    if (!user) return null;
    // Until Object Storage (R2/S3) is attached, audio is always deleted after evaluation.
    user.keepAudioHistory = false;
    if (typeof input.privacyNoticeAccepted === 'boolean') {
      user.privacyNoticeAccepted = input.privacyNoticeAccepted;
    }
    saveDb();
    return user;
  },

  incrementSessionsCount(userId: string): StoredUsageCounter {
    const counter = getUsageCounter(userId);
    counter.sessionsUsed += 1;
    counter.sessionsMonthUsed = getMonthlySessionsUsed(userId) + 1;
    saveDb();
    return counter;
  },

  incrementDailyCalls(userId: string): StoredUsageCounter {
    const counter = getUsageCounter(userId);
    counter.dailyCalls += 1;
    saveDb();
    return counter;
  },

  createSession(input: {
    userId: string;
    part: 1 | 2 | 3;
    scenarioId: string;
    topicLabelFa: string;
    firstQuestion: string;
    cueCard?: Part2Seed | null;
  }): SessionRecord {
    const store = loadDb();
    const sessionId = crypto.randomUUID();
    const now = new Date().toISOString();
    const session: SessionRecord = {
      id: sessionId,
      userId: input.userId,
      part: input.part,
      scenarioId: input.scenarioId,
      topicLabelFa: input.topicLabelFa,
      cueCard: input.cueCard ?? null,
      quotaCharged: false, // Charged only when the first real answer is submitted
      startedAt: now,
      finishedAt: null,
      overallBand: null,
      audioAvailable: false,
      provisional: false,
      confidence: null,
      reportTier: 'basic',
      evaluation: null,
      status: 'active',
      turns: [
        {
          id: crypto.randomUUID(),
          sessionId,
          orderIndex: 0,
          question: input.firstQuestion,
          userTranscript: '',
          audioUrl: null,
          audioRetained: false,
          hasAudio: false,
          examinerText: input.firstQuestion,
          sttSource: null,
          createdAt: now,
        },
      ],
    };
    store.sessions.push(session);
    saveDb();
    return session;
  },

  markSessionQuotaCharged(sessionId: string): boolean {
    const store = loadDb();
    const session = store.sessions.find((s) => s.id === sessionId);
    if (!session || session.quotaCharged) return false;
    session.quotaCharged = true;
    saveDb();
    return true;
  },

  getSessionById(sessionId: string): SessionRecord | null {
    return loadDb().sessions.find((s) => s.id === sessionId) ?? null;
  },

  listUserSessions(userId: string): SessionRecord[] {
    return loadDb()
      .sessions.filter((s) => s.userId === userId)
      .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime());
  },

  recordTurnAnswer(input: {
    sessionId: string;
    userTranscript: string;
    hasAudio: boolean;
    audioRetained?: boolean;
    audioUrl?: string | null;
    sttSource: SttSource | null;
    nextExaminerQuestion: string | null;
  }): SessionRecord | null {
    const store = loadDb();
    const session = store.sessions.find((s) => s.id === input.sessionId);
    if (!session) return null;
    const latestTurn = session.turns[session.turns.length - 1];
    if (latestTurn && !latestTurn.userTranscript) {
      latestTurn.userTranscript = input.userTranscript;
      latestTurn.hasAudio = input.hasAudio;
      latestTurn.audioRetained = false; // Audio is deleted immediately after evaluation
      latestTurn.audioUrl = null;
      latestTurn.sttSource = input.sttSource;
    }
    if (input.nextExaminerQuestion) {
      const nextTurn: TurnRecord = {
        id: crypto.randomUUID(),
        sessionId: session.id,
        orderIndex: session.turns.length,
        question: input.nextExaminerQuestion,
        userTranscript: '',
        audioUrl: null,
        audioRetained: false,
        hasAudio: false,
        examinerText: input.nextExaminerQuestion,
        sttSource: null,
        createdAt: new Date().toISOString(),
      };
      session.turns.push(nextTurn);
    }
    saveDb();
    return session;
  },

  completeSession(sessionId: string, evaluation: EvaluationResult): SessionRecord | null {
    const store = loadDb();
    const session = store.sessions.find((s) => s.id === sessionId);
    if (!session) return null;

    const user = store.users.find((u) => u.id === session.userId);
    const pro = user ? isUserPro(user.id) : false;

    // Aha moment rule: Free users receive a FULL report on their very first completed session
    let reportTier: ReportTier = 'basic';
    if (pro) {
      reportTier = 'full';
    } else if (user && (!user.firstCompletedSessionId || user.firstCompletedSessionId === session.id)) {
      user.firstCompletedSessionId = session.id;
      reportTier = 'full';
    }

    session.status = 'completed';
    session.finishedAt = new Date().toISOString();
    session.overallBand = evaluation.overall_band;
    session.audioAvailable = evaluation.audio_available;
    session.provisional = evaluation.provisional;
    session.confidence = evaluation.confidence;
    session.reportTier = reportTier;
    session.evaluation = evaluation;

    // Persist ErrorLog entries
    for (const err of evaluation.top_errors) {
      store.errorLogs.push({
        id: crypto.randomUUID(),
        userId: session.userId,
        sessionId: session.id,
        type: err.type,
        userSaid: err.user_said,
        better: err.better,
        explanationFa: err.explanation_fa,
        createdAt: session.finishedAt,
      });
    }

    // Persist tomorrow's PracticePlan (Tehran timezone date)
    const tomorrow = getTehranDateKey(new Date(Date.now() + 24 * 60 * 60 * 1000));
    store.practicePlans.push({
      id: crypto.randomUUID(),
      userId: session.userId,
      date: tomorrow,
      focusFa: evaluation.next_practice.focus_fa,
      drills: evaluation.next_practice.drills,
      completed: false,
      createdAt: session.finishedAt,
    });

    saveDb();
    return session;
  },

  listUserErrors(userId: string): StoredErrorLog[] {
    return loadDb()
      .errorLogs.filter((e) => e.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  },

  listUserPlans(userId: string): PracticePlanRecord[] {
    return loadDb()
      .practicePlans.filter((p) => p.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  },

  togglePlanCompleted(userId: string, planId: string): PracticePlanRecord | null {
    const store = loadDb();
    const plan = store.practicePlans.find((p) => p.id === planId && p.userId === userId);
    if (!plan) return null;
    plan.completed = !plan.completed;
    saveDb();
    return plan;
  },

  // Purchase & Subscription management (idempotent fulfillment)
  createPendingPurchase(input: {
    userId: string;
    provider: PaymentProviderId;
    productId: PaidPlanId;
    token: string;
    amountToman: number;
  }): PurchaseRecord {
    const store = loadDb();
    const existing = store.purchases.find((p) => p.token === input.token);
    if (existing) return existing;

    const purchase: PurchaseRecord = {
      id: crypto.randomUUID(),
      userId: input.userId,
      provider: input.provider,
      productId: input.productId,
      token: input.token,
      refId: null,
      amountToman: input.amountToman,
      status: 'pending',
      verifiedAt: null,
      expiresAt: null,
      createdAt: new Date().toISOString(),
    };
    store.purchases.push(purchase);
    saveDb();
    return purchase;
  },

  findPurchaseByToken(token: string): PurchaseRecord | null {
    return loadDb().purchases.find((p) => p.token === token) ?? null;
  },

  listUserPurchases(userId: string): PurchaseRecord[] {
    return loadDb()
      .purchases.filter((p) => p.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  },

  fulfillPurchaseIdempotent(input: {
    token: string;
    refId: string;
    durationDays: number;
  }): { purchase: PurchaseRecord; subscription: StoredSubscription | null; alreadyFulfilled: boolean } | null {
    const store = loadDb();
    const purchase = store.purchases.find((p) => p.token === input.token);
    if (!purchase) return null;

    if (purchase.status === 'verified') {
      const existingSub = getActiveSubscription(purchase.userId);
      return { purchase, subscription: existingSub, alreadyFulfilled: true };
    }

    const now = Date.now();
    const active = getActiveSubscription(purchase.userId);
    const baseMs =
      active?.expiresAt && new Date(active.expiresAt).getTime() > now
        ? new Date(active.expiresAt).getTime()
        : now;
    const expiresAt = new Date(baseMs + input.durationDays * 24 * 60 * 60 * 1000).toISOString();

    purchase.status = 'verified';
    purchase.refId = input.refId;
    purchase.verifiedAt = new Date(now).toISOString();
    purchase.expiresAt = expiresAt;

    const subscription: StoredSubscription = {
      id: crypto.randomUUID(),
      userId: purchase.userId,
      plan: purchase.productId,
      status: 'active',
      expiresAt,
      createdAt: new Date(now).toISOString(),
    };
    store.subscriptions.push(subscription);
    saveDb();

    return { purchase, subscription, alreadyFulfilled: false };
  },

  markPurchaseStatus(
    token: string,
    status: 'cancelled' | 'refunded'
  ): PurchaseRecord | null {
    const store = loadDb();
    const purchase = store.purchases.find((p) => p.token === token);
    if (!purchase) return null;
    purchase.status = status;

    if (status === 'refunded') {
      for (const sub of store.subscriptions) {
        if (
          sub.userId === purchase.userId &&
          sub.plan === purchase.productId &&
          sub.expiresAt === purchase.expiresAt &&
          sub.status === 'active'
        ) {
          sub.status = 'cancelled';
        }
      }
    }
    saveDb();
    return purchase;
  },

  activateManualSubscription(
    userId: string,
    plan: PaidPlanId,
    durationDays: number
  ): StoredSubscription {
    const store = loadDb();
    const token = `ADMIN-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
    const expiresAt = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000).toISOString();

    store.purchases.push({
      id: crypto.randomUUID(),
      userId,
      provider: 'admin_manual',
      productId: plan,
      token,
      refId: token,
      amountToman: 0,
      status: 'verified',
      verifiedAt: new Date().toISOString(),
      expiresAt,
      createdAt: new Date().toISOString(),
    });

    const sub: StoredSubscription = {
      id: crypto.randomUUID(),
      userId,
      plan,
      status: 'active',
      expiresAt,
      createdAt: new Date().toISOString(),
    };
    store.subscriptions.push(sub);
    saveDb();
    return sub;
  },
};
