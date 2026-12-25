// server.ts
import cookieParser from "cookie-parser";
import express from "express";
import fs4 from "fs";
import path4 from "path";
import { createServer as createViteServer } from "vite";

// server/auth.ts
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

// server/config.ts
import crypto from "crypto";
import dotenv from "dotenv";
dotenv.config();
var runtimeJwtSecret = process.env.JWT_SECRET?.trim() || crypto.randomBytes(32).toString("hex");
var nodeEnv = process.env.NODE_ENV || "development";
var rawStt = process.env.STT_PROVIDER?.trim() || "gemini_audio";
var normalizedStt = rawStt === "groq" || rawStt === "groq_whisper" ? "groq_whisper" : "gemini_audio";
var zarinpalSandbox = nodeEnv === "production" ? process.env.ZARINPAL_SANDBOX === "true" : process.env.ZARINPAL_SANDBOX !== "false";
var config = {
  port: Number(process.env.PORT || 3e3),
  nodeEnv,
  appUrl: process.env.APP_URL?.trim() || "",
  jwtSecret: runtimeJwtSecret,
  cookieName: "spexa_session",
  dataDir: process.env.DATA_DIR?.trim() || "",
  // AI provider selection (cloud-only; no whisper.cpp / on-device STT, no ffmpeg required)
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || "",
  sttProvider: normalizedStt,
  geminiChatModel: process.env.GEMINI_CHAT_MODEL?.trim() || "gemini-helium",
  geminiEvalModel: process.env.GEMINI_EVAL_MODEL?.trim() || "gemini-helium",
  geminiTranscribeModel: process.env.GEMINI_TRANSCRIBE_MODEL?.trim() || "gemini-3.5-transcribe",
  geminiTtsModel: process.env.GEMINI_TTS_MODEL?.trim() || "gemini-3.8-flash-lite-tts",
  // Optional cloud fallback STT adapter (transcript-only -> provisional=true)
  groqApiKey: process.env.GROQ_API_KEY?.trim() || "",
  groqWhisperModel: process.env.GROQ_WHISPER_MODEL?.trim() || "whisper-large-v3-turbo",
  // Payment config (all secrets stay strictly server-side)
  zarinpalMerchantId: process.env.ZARINPAL_MERCHANT_ID?.trim() || "00000000-0000-0000-0000-000000000000",
  zarinpalSandbox,
  // Cafe Bazaar Developer API v2 (OAuth2 refresh token flow)
  bazaarPackageName: process.env.BAZAAR_PACKAGE_NAME?.trim() || "",
  bazaarClientId: process.env.BAZAAR_CLIENT_ID?.trim() || "",
  bazaarClientSecret: process.env.BAZAAR_CLIENT_SECRET?.trim() || "",
  bazaarRefreshToken: process.env.BAZAAR_REFRESH_TOKEN?.trim() || "",
  bazaarAccessToken: process.env.BAZAAR_ACCESS_TOKEN?.trim() || "",
  // Myket Developer In-App Billing REST API
  myketPackageName: process.env.MYKET_PACKAGE_NAME?.trim() || "",
  myketAccessToken: process.env.MYKET_ACCESS_TOKEN?.trim() || ""
};

// server/db.ts
import crypto2 from "crypto";
import fs from "fs";
import path from "path";

// shared/constants.ts
var FREE_WEEKLY_SESSION_LIMIT = 3;
var PRO_MONTHLY_FAIR_USE_LIMIT = 80;
var EXAM_SPRINT_SESSION_LIMIT = 40;
var MAX_AUDIO_SIZE_BYTES = 10 * 1024 * 1024;
var DAILY_AI_CALL_LIMIT_FREE = 25;
var DAILY_AI_CALL_LIMIT_PRO = 200;
var ALLOWED_AUDIO_MIME_TYPES = [
  "audio/webm",
  "audio/webm;codecs=opus",
  "audio/ogg",
  "audio/ogg;codecs=opus",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/mpeg",
  "audio/wav",
  "audio/x-wav",
  "audio/aac"
];
var PRICING_PLANS = [
  {
    id: "free",
    sku: "spexa_free",
    nameFa: "\u0631\u0627\u06CC\u06AF\u0627\u0646",
    priceToman: 0,
    priceLabelFa: "\u06F0 \u062A\u0648\u0645\u0627\u0646",
    billingPeriodFa: "\u0647\u0645\u06CC\u0634\u06AF\u06CC",
    summaryFa: "\u0627\u0648\u0644\u06CC\u0646 \u062C\u0644\u0633\u0647 \u0628\u0627 \u06AF\u0632\u0627\u0631\u0634 \u06A9\u0627\u0645\u0644 (\u0644\u062D\u0638\u0647 \u0622\u0634\u0646\u0627\u06CC\u06CC) \u0648 \u062A\u0645\u0631\u06CC\u0646 \u0628\u062E\u0634 \u06F1.",
    durationDays: 0,
    featuresFa: [
      "\u06F3 \u062C\u0644\u0633\u0647 \u062A\u0645\u0631\u06CC\u0646 \u062F\u0631 \u0647\u0641\u062A\u0647 (\u0641\u0642\u0637 \u0628\u062E\u0634 \u06F1)",
      "\u06AF\u0632\u0627\u0631\u0634 \u06A9\u0627\u0645\u0644 \u062F\u0631 \u0627\u0648\u0644\u06CC\u0646 \u062C\u0644\u0633\u0647 \u0634\u0645\u0627",
      "\u062C\u0644\u0633\u0627\u062A \u0628\u0639\u062F\u06CC: \u0646\u0645\u0631\u0647 \u062A\u062E\u0645\u06CC\u0646\u06CC \u06A9\u0644 + \u06F1 \u062E\u0637\u0627\u06CC \u0645\u0647\u0645",
      "\u0628\u062F\u0648\u0646 \u062A\u0627\u0631\u06CC\u062E\u0686\u0647 \u0648 \u0646\u0645\u0648\u062F\u0627\u0631 \u0631\u0648\u0646\u062F \u067E\u06CC\u0634\u0631\u0641\u062A"
    ]
  },
  {
    id: "exam_sprint",
    sku: "spexa_exam_sprint_14d",
    nameFa: "\u067E\u0627\u0633 \u06F1\u06F4 \u0631\u0648\u0632\u0647 \u0622\u0632\u0645\u0648\u0646",
    priceToman: 149e3,
    priceLabelFa: "\u06F1\u06F4\u06F9,\u06F0\u06F0\u06F0 \u062A\u0648\u0645\u0627\u0646",
    billingPeriodFa: "\u06F1\u06F4 \u0631\u0648\u0632 (\u0645\u0635\u0631\u0641\u06CC)",
    summaryFa: "\u0645\u0646\u0627\u0633\u0628 \u0645\u0631\u0648\u0631 \u0641\u0634\u0631\u062F\u0647 \u062F\u0648 \u0647\u0641\u062A\u0647 \u0622\u062E\u0631 \u067E\u06CC\u0634 \u0627\u0632 \u0631\u0648\u0632 \u0622\u0632\u0645\u0648\u0646.",
    durationDays: 14,
    consumable: true,
    featuresFa: [
      "\u062F\u0633\u062A\u0631\u0633\u06CC \u06A9\u0627\u0645\u0644 \u0628\u0647 \u0628\u062E\u0634\u200C\u0647\u0627\u06CC \u06F1\u060C \u06F2 \u0648 \u06F3",
      "\u06AF\u0632\u0627\u0631\u0634 \u06A9\u0627\u0645\u0644 \u06F4 \u0645\u0639\u06CC\u0627\u0631 \u0634\u0627\u0645\u0644 \u062A\u0644\u0641\u0638 \u0627\u0632 \u0631\u0648\u06CC \u0635\u062F\u0627",
      "\u062A\u0627\u0631\u06CC\u062E\u0686\u0647 \u062E\u0637\u0627\u0647\u0627\u060C \u0646\u0645\u0648\u062F\u0627\u0631 \u0631\u0648\u0646\u062F \u0648 \u0628\u0631\u0646\u0627\u0645\u0647 \u0631\u0648\u0632\u0627\u0646\u0647",
      "\u0633\u0642\u0641 \u0645\u0635\u0631\u0641 \u0645\u0646\u0635\u0641\u0627\u0646\u0647 \u062A\u0627 \u06F4\u06F0 \u062C\u0644\u0633\u0647 \u062F\u0631 \u06F1\u06F4 \u0631\u0648\u0632"
    ]
  },
  {
    id: "pro_monthly",
    sku: "spexa_pro_monthly",
    nameFa: "\u062D\u0631\u0641\u0647\u200C\u0627\u06CC \u0645\u0627\u0647\u0627\u0646\u0647",
    priceToman: 29e4,
    priceLabelFa: "\u06F2\u06F9\u06F0,\u06F0\u06F0\u06F0 \u062A\u0648\u0645\u0627\u0646",
    billingPeriodFa: "\u0645\u0627\u0647\u0627\u0646\u0647",
    summaryFa: "\u0628\u0631\u0627\u06CC \u062F\u0627\u0648\u0637\u0644\u0628\u0627\u0646\u06CC \u06A9\u0647 \u062F\u0631 \u06F1 \u062A\u0627 \u06F3 \u0645\u0627\u0647 \u0622\u06CC\u0646\u062F\u0647 \u0622\u0632\u0645\u0648\u0646 \u062F\u0627\u0631\u0646\u062F.",
    highlighted: true,
    durationDays: 30,
    featuresFa: [
      "\u062F\u0633\u062A\u0631\u0633\u06CC \u06A9\u0627\u0645\u0644 \u0628\u0647 \u0628\u062E\u0634\u200C\u0647\u0627\u06CC \u06F1\u060C \u06F2 \u0648 \u06F3",
      "\u06AF\u0632\u0627\u0631\u0634 \u06A9\u0627\u0645\u0644 \u06F4 \u0645\u0639\u06CC\u0627\u0631 \u0634\u0627\u0645\u0644 \u062A\u0644\u0641\u0638 \u0627\u0632 \u0631\u0648\u06CC \u0635\u062F\u0627",
      "\u062A\u0627\u0631\u06CC\u062E\u0686\u0647 \u062E\u0637\u0627\u0647\u0627\u060C \u0646\u0645\u0648\u062F\u0627\u0631 \u0631\u0648\u0646\u062F \u0648 \u0628\u0631\u0646\u0627\u0645\u0647 \u0645\u0628\u062A\u0646\u06CC \u0628\u0631 \u062A\u0627\u0631\u06CC\u062E \u0622\u0632\u0645\u0648\u0646",
      "\u0633\u0642\u0641 \u0645\u0635\u0631\u0641 \u0645\u0646\u0635\u0641\u0627\u0646\u0647 \u06F8\u06F0 \u062C\u0644\u0633\u0647 \u062F\u0631 \u0645\u0627\u0647"
    ]
  },
  {
    id: "pro_yearly",
    sku: "spexa_pro_yearly",
    nameFa: "\u062D\u0631\u0641\u0647\u200C\u0627\u06CC \u0633\u0627\u0644\u0627\u0646\u0647",
    priceToman: 29e5,
    priceLabelFa: "\u06F2,\u06F9\u06F0\u06F0,\u06F0\u06F0\u06F0 \u062A\u0648\u0645\u0627\u0646",
    billingPeriodFa: "\u0633\u0627\u0644\u0627\u0646\u0647",
    summaryFa: "\u06F2 \u0645\u0627\u0647 \u0635\u0631\u0641\u0647\u200C\u062C\u0648\u06CC\u06CC \u0646\u0633\u0628\u062A \u0628\u0647 \u067E\u0631\u062F\u0627\u062E\u062A \u0645\u0627\u0647\u0627\u0646\u0647 \u0628\u0631\u0627\u06CC \u0622\u0645\u0627\u062F\u06AF\u06CC \u067E\u06CC\u0648\u0633\u062A\u0647.",
    durationDays: 365,
    featuresFa: [
      "\u0647\u0645\u0647 \u0627\u0645\u06A9\u0627\u0646\u0627\u062A \u0637\u0631\u062D \u062D\u0631\u0641\u0647\u200C\u0627\u06CC \u0645\u0627\u0647\u0627\u0646\u0647",
      "\u06F2 \u0645\u0627\u0647 \u0647\u0632\u06CC\u0646\u0647 \u06A9\u0645\u062A\u0631 \u062F\u0631 \u0637\u0648\u0644 \u0633\u0627\u0644",
      "\u0647\u0645\u06AF\u0627\u0645\u200C\u0633\u0627\u0632\u06CC \u0627\u0634\u062A\u0631\u0627\u06A9 \u0628\u06CC\u0646 \u0648\u0628 \u0648 \u0646\u0633\u062E\u0647 \u0627\u0646\u062F\u0631\u0648\u06CC\u062F",
      "\u0633\u0642\u0641 \u0645\u0635\u0631\u0641 \u0645\u0646\u0635\u0641\u0627\u0646\u0647 \u06F8\u06F0 \u062C\u0644\u0633\u0647 \u062F\u0631 \u0645\u0627\u0647"
    ]
  }
];

// server/db.ts
function getPaths() {
  const dataDir = path.resolve(process.env.DATA_DIR?.trim() || config.dataDir || path.join(process.cwd(), "data"));
  return { dataDir, dbFile: path.join(dataDir, "spexa-store.json") };
}
function emptyDb() {
  return {
    users: [],
    sessions: [],
    errorLogs: [],
    practicePlans: [],
    subscriptions: [],
    purchases: [],
    usageCounters: [],
    passwordResets: []
  };
}
var cache = null;
var loadedDbFile = "";
function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}
function normalizeLegacyPlan(plan) {
  if (plan === "monthly") return "pro_monthly";
  if (plan === "yearly") return "pro_yearly";
  if (plan === "free" || plan === "pro_monthly" || plan === "pro_yearly" || plan === "exam_sprint") {
    return plan;
  }
  return "free";
}
function loadDb() {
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
    const raw = fs.readFileSync(dbFile, "utf-8");
    const parsed = JSON.parse(raw);
    const users = (Array.isArray(parsed.users) ? parsed.users : []).map((u) => ({
      ...u,
      keepAudioHistory: Boolean(u.keepAudioHistory),
      privacyNoticeAccepted: Boolean(u.privacyNoticeAccepted),
      firstCompletedSessionId: u.firstCompletedSessionId ?? null
    }));
    const subscriptions = (Array.isArray(parsed.subscriptions) ? parsed.subscriptions : []).map(
      (s) => ({
        ...s,
        plan: normalizeLegacyPlan(s.plan)
      })
    );
    const sessions = (Array.isArray(parsed.sessions) ? parsed.sessions : []).map((s) => ({
      ...s,
      cueCard: s.cueCard ?? null,
      quotaCharged: typeof s.quotaCharged === "boolean" ? s.quotaCharged : s.status === "completed" || s.turns?.some((t) => Boolean(t.userTranscript)),
      audioAvailable: Boolean(s.audioAvailable),
      provisional: Boolean(s.provisional),
      confidence: s.confidence ?? null,
      reportTier: s.reportTier === "full" ? "full" : "basic"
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
          monthStart: c.monthStart || c.weekStart?.slice(0, 7) + "-01",
          sessionsMonthUsed: typeof c.sessionsMonthUsed === "number" ? c.sessionsMonthUsed : c.sessionsUsed || 0
        })
      ),
      passwordResets: Array.isArray(parsed.passwordResets) ? parsed.passwordResets : []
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
  const tmpFile = `${dbFile}.${process.pid}.${crypto2.randomUUID()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(cache, null, 2), "utf-8");
  fs.renameSync(tmpFile, dbFile);
}
function getTehranDateKey(date = /* @__PURE__ */ new Date()) {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Tehran",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(date);
  } catch {
    return new Date(date.getTime() + 3.5 * 60 * 60 * 1e3).toISOString().slice(0, 10);
  }
}
function getIsoWeekStart(date = /* @__PURE__ */ new Date()) {
  const key = getTehranDateKey(date);
  const d = /* @__PURE__ */ new Date(`${key}T00:00:00Z`);
  const day = d.getUTCDay();
  const diff = (day + 1) % 7;
  d.setUTCDate(d.getUTCDate() - diff);
  return d.toISOString().slice(0, 10);
}
function getMonthStart(date = /* @__PURE__ */ new Date()) {
  return `${getTehranDateKey(date).slice(0, 7)}-01`;
}
function getTodayKey(date = /* @__PURE__ */ new Date()) {
  return getTehranDateKey(date);
}
function getActiveSubscription(userId) {
  const store = loadDb();
  const now = Date.now();
  const subs = store.subscriptions.filter((s) => s.userId === userId && s.status === "active").sort((a, b) => {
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
function isUserPro(userId) {
  const sub = getActiveSubscription(userId);
  return Boolean(sub && sub.plan !== "free");
}
function getSessionLimitForUser(userId) {
  const sub = getActiveSubscription(userId);
  if (!sub || sub.plan === "free") {
    return { weeklyLimit: FREE_WEEKLY_SESSION_LIMIT, monthlyLimit: null, plan: "free" };
  }
  if (sub.plan === "exam_sprint") {
    return { weeklyLimit: null, monthlyLimit: EXAM_SPRINT_SESSION_LIMIT, plan: sub.plan };
  }
  return { weeklyLimit: null, monthlyLimit: PRO_MONTHLY_FAIR_USE_LIMIT, plan: sub.plan };
}
function getUsageCounter(userId) {
  const store = loadDb();
  const weekStart = getIsoWeekStart();
  const monthStart = getMonthStart();
  const today = getTodayKey();
  let counter = store.usageCounters.find((c) => c.userId === userId && c.weekStart === weekStart);
  if (!counter) {
    const sameMonth = store.usageCounters.filter((c) => c.userId === userId && c.monthStart === monthStart).sort((a, b) => a.weekStart > b.weekStart ? -1 : 1)[0];
    counter = {
      userId,
      weekStart,
      monthStart,
      sessionsUsed: 0,
      sessionsMonthUsed: sameMonth?.sessionsMonthUsed || 0,
      dailyDate: today,
      dailyCalls: 0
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
function getMonthlySessionsUsed(userId) {
  const store = loadDb();
  const monthStart = getMonthStart();
  return store.usageCounters.filter((c) => c.userId === userId && c.monthStart === monthStart).reduce((maxVal, c) => Math.max(maxVal, c.sessionsMonthUsed || 0), 0);
}
function toPublicUser(user) {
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
    keepAudioHistory: false,
    // Permanent audio storage disabled until Object Storage (R2/S3) is attached
    privacyNoticeAccepted: Boolean(user.privacyNoticeAccepted),
    firstCompletedSessionId: user.firstCompletedSessionId,
    activePlan: limits.plan,
    subscriptionExpiresAt: activeSub?.expiresAt ?? null,
    weeklySessionsUsed: usage.sessionsUsed,
    weeklySessionLimit: limits.weeklyLimit,
    monthlySessionsUsed: getMonthlySessionsUsed(user.id),
    monthlySessionLimit: limits.monthlyLimit
  };
}
function hashResetToken(token) {
  return crypto2.createHash("sha256").update(token).digest("hex");
}
var db = {
  /** Reset in-memory cache (used by tests switching DATA_DIR). */
  resetCacheForTests() {
    cache = null;
    loadedDbFile = "";
  },
  findUserByEmail(email) {
    const normalized = email.trim().toLowerCase();
    return loadDb().users.find((u) => u.email === normalized) ?? null;
  },
  findUserById(id) {
    return loadDb().users.find((u) => u.id === id) ?? null;
  },
  createUser(input) {
    const store = loadDb();
    const user = {
      id: crypto2.randomUUID(),
      email: input.email.trim().toLowerCase(),
      name: input.name.trim(),
      passwordHash: input.passwordHash,
      role: "user",
      targetBand: 6.5,
      examDate: null,
      selfLevel: null,
      onboardedAt: null,
      keepAudioHistory: false,
      privacyNoticeAccepted: false,
      firstCompletedSessionId: null,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    store.users.push(user);
    saveDb();
    return user;
  },
  updateUserPassword(userId, passwordHash) {
    const store = loadDb();
    const user = store.users.find((u) => u.id === userId);
    if (!user) return null;
    user.passwordHash = passwordHash;
    saveDb();
    return user;
  },
  deleteUserAndData(userId) {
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
  createPasswordResetToken(userId, ttlMinutes = 30) {
    const store = loadDb();
    const rawToken = crypto2.randomBytes(24).toString("hex");
    const tokenHash = hashResetToken(rawToken);
    const now = Date.now();
    store.passwordResets = store.passwordResets.filter(
      (r) => !r.usedAt && new Date(r.expiresAt).getTime() > now
    );
    store.passwordResets.push({
      tokenHash,
      userId,
      expiresAt: new Date(now + ttlMinutes * 60 * 1e3).toISOString(),
      usedAt: null,
      createdAt: new Date(now).toISOString()
    });
    saveDb();
    return rawToken;
  },
  consumePasswordResetToken(rawToken) {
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
  updateUserOnboarding(userId, input) {
    const store = loadDb();
    const user = store.users.find((u) => u.id === userId);
    if (!user) return null;
    user.targetBand = input.targetBand;
    user.examDate = input.examDate;
    user.selfLevel = input.selfLevel;
    user.onboardedAt = (/* @__PURE__ */ new Date()).toISOString();
    saveDb();
    return user;
  },
  updateUserPrivacySettings(userId, input) {
    const store = loadDb();
    const user = store.users.find((u) => u.id === userId);
    if (!user) return null;
    user.keepAudioHistory = false;
    if (typeof input.privacyNoticeAccepted === "boolean") {
      user.privacyNoticeAccepted = input.privacyNoticeAccepted;
    }
    saveDb();
    return user;
  },
  incrementSessionsCount(userId) {
    const counter = getUsageCounter(userId);
    counter.sessionsUsed += 1;
    counter.sessionsMonthUsed = getMonthlySessionsUsed(userId) + 1;
    saveDb();
    return counter;
  },
  incrementDailyCalls(userId) {
    const counter = getUsageCounter(userId);
    counter.dailyCalls += 1;
    saveDb();
    return counter;
  },
  createSession(input) {
    const store = loadDb();
    const sessionId = crypto2.randomUUID();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const session = {
      id: sessionId,
      userId: input.userId,
      part: input.part,
      scenarioId: input.scenarioId,
      topicLabelFa: input.topicLabelFa,
      cueCard: input.cueCard ?? null,
      quotaCharged: false,
      // Charged only when the first real answer is submitted
      startedAt: now,
      finishedAt: null,
      overallBand: null,
      audioAvailable: false,
      provisional: false,
      confidence: null,
      reportTier: "basic",
      evaluation: null,
      status: "active",
      turns: [
        {
          id: crypto2.randomUUID(),
          sessionId,
          orderIndex: 0,
          question: input.firstQuestion,
          userTranscript: "",
          audioUrl: null,
          audioRetained: false,
          hasAudio: false,
          examinerText: input.firstQuestion,
          sttSource: null,
          createdAt: now
        }
      ]
    };
    store.sessions.push(session);
    saveDb();
    return session;
  },
  markSessionQuotaCharged(sessionId) {
    const store = loadDb();
    const session = store.sessions.find((s) => s.id === sessionId);
    if (!session || session.quotaCharged) return false;
    session.quotaCharged = true;
    saveDb();
    return true;
  },
  getSessionById(sessionId) {
    return loadDb().sessions.find((s) => s.id === sessionId) ?? null;
  },
  listUserSessions(userId) {
    return loadDb().sessions.filter((s) => s.userId === userId).sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime());
  },
  recordTurnAnswer(input) {
    const store = loadDb();
    const session = store.sessions.find((s) => s.id === input.sessionId);
    if (!session) return null;
    const latestTurn = session.turns[session.turns.length - 1];
    if (latestTurn && !latestTurn.userTranscript) {
      latestTurn.userTranscript = input.userTranscript;
      latestTurn.hasAudio = input.hasAudio;
      latestTurn.audioRetained = false;
      latestTurn.audioUrl = null;
      latestTurn.sttSource = input.sttSource;
    }
    if (input.nextExaminerQuestion) {
      const nextTurn = {
        id: crypto2.randomUUID(),
        sessionId: session.id,
        orderIndex: session.turns.length,
        question: input.nextExaminerQuestion,
        userTranscript: "",
        audioUrl: null,
        audioRetained: false,
        hasAudio: false,
        examinerText: input.nextExaminerQuestion,
        sttSource: null,
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      session.turns.push(nextTurn);
    }
    saveDb();
    return session;
  },
  completeSession(sessionId, evaluation) {
    const store = loadDb();
    const session = store.sessions.find((s) => s.id === sessionId);
    if (!session) return null;
    const user = store.users.find((u) => u.id === session.userId);
    const pro = user ? isUserPro(user.id) : false;
    let reportTier = "basic";
    if (pro) {
      reportTier = "full";
    } else if (user && (!user.firstCompletedSessionId || user.firstCompletedSessionId === session.id)) {
      user.firstCompletedSessionId = session.id;
      reportTier = "full";
    }
    session.status = "completed";
    session.finishedAt = (/* @__PURE__ */ new Date()).toISOString();
    session.overallBand = evaluation.overall_band;
    session.audioAvailable = evaluation.audio_available;
    session.provisional = evaluation.provisional;
    session.confidence = evaluation.confidence;
    session.reportTier = reportTier;
    session.evaluation = evaluation;
    for (const err of evaluation.top_errors) {
      store.errorLogs.push({
        id: crypto2.randomUUID(),
        userId: session.userId,
        sessionId: session.id,
        type: err.type,
        userSaid: err.user_said,
        better: err.better,
        explanationFa: err.explanation_fa,
        createdAt: session.finishedAt
      });
    }
    const tomorrow = getTehranDateKey(new Date(Date.now() + 24 * 60 * 60 * 1e3));
    store.practicePlans.push({
      id: crypto2.randomUUID(),
      userId: session.userId,
      date: tomorrow,
      focusFa: evaluation.next_practice.focus_fa,
      drills: evaluation.next_practice.drills,
      completed: false,
      createdAt: session.finishedAt
    });
    saveDb();
    return session;
  },
  listUserErrors(userId) {
    return loadDb().errorLogs.filter((e) => e.userId === userId).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  },
  listUserPlans(userId) {
    return loadDb().practicePlans.filter((p) => p.userId === userId).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  },
  togglePlanCompleted(userId, planId) {
    const store = loadDb();
    const plan = store.practicePlans.find((p) => p.id === planId && p.userId === userId);
    if (!plan) return null;
    plan.completed = !plan.completed;
    saveDb();
    return plan;
  },
  // Purchase & Subscription management (idempotent fulfillment)
  createPendingPurchase(input) {
    const store = loadDb();
    const existing = store.purchases.find((p) => p.token === input.token);
    if (existing) return existing;
    const purchase = {
      id: crypto2.randomUUID(),
      userId: input.userId,
      provider: input.provider,
      productId: input.productId,
      token: input.token,
      refId: null,
      amountToman: input.amountToman,
      status: "pending",
      verifiedAt: null,
      expiresAt: null,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    store.purchases.push(purchase);
    saveDb();
    return purchase;
  },
  findPurchaseByToken(token) {
    return loadDb().purchases.find((p) => p.token === token) ?? null;
  },
  listUserPurchases(userId) {
    return loadDb().purchases.filter((p) => p.userId === userId).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  },
  fulfillPurchaseIdempotent(input) {
    const store = loadDb();
    const purchase = store.purchases.find((p) => p.token === input.token);
    if (!purchase) return null;
    if (purchase.status === "verified") {
      const existingSub = getActiveSubscription(purchase.userId);
      return { purchase, subscription: existingSub, alreadyFulfilled: true };
    }
    const now = Date.now();
    const active = getActiveSubscription(purchase.userId);
    const baseMs = active?.expiresAt && new Date(active.expiresAt).getTime() > now ? new Date(active.expiresAt).getTime() : now;
    const expiresAt = new Date(baseMs + input.durationDays * 24 * 60 * 60 * 1e3).toISOString();
    purchase.status = "verified";
    purchase.refId = input.refId;
    purchase.verifiedAt = new Date(now).toISOString();
    purchase.expiresAt = expiresAt;
    const subscription = {
      id: crypto2.randomUUID(),
      userId: purchase.userId,
      plan: purchase.productId,
      status: "active",
      expiresAt,
      createdAt: new Date(now).toISOString()
    };
    store.subscriptions.push(subscription);
    saveDb();
    return { purchase, subscription, alreadyFulfilled: false };
  },
  markPurchaseStatus(token, status) {
    const store = loadDb();
    const purchase = store.purchases.find((p) => p.token === token);
    if (!purchase) return null;
    purchase.status = status;
    if (status === "refunded") {
      for (const sub of store.subscriptions) {
        if (sub.userId === purchase.userId && sub.plan === purchase.productId && sub.expiresAt === purchase.expiresAt && sub.status === "active") {
          sub.status = "cancelled";
        }
      }
    }
    saveDb();
    return purchase;
  },
  activateManualSubscription(userId, plan, durationDays) {
    const store = loadDb();
    const token = `ADMIN-${crypto2.randomUUID().slice(0, 12).toUpperCase()}`;
    const expiresAt = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1e3).toISOString();
    store.purchases.push({
      id: crypto2.randomUUID(),
      userId,
      provider: "admin_manual",
      productId: plan,
      token,
      refId: token,
      amountToman: 0,
      status: "verified",
      verifiedAt: (/* @__PURE__ */ new Date()).toISOString(),
      expiresAt,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    const sub = {
      id: crypto2.randomUUID(),
      userId,
      plan,
      status: "active",
      expiresAt,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    store.subscriptions.push(sub);
    saveDb();
    return sub;
  }
};

// server/auth.ts
async function hashPassword(password) {
  return bcrypt.hash(password, 10);
}
async function verifyPassword(password, hash) {
  return bcrypt.compare(password, hash);
}
function signAuthToken(user) {
  const payload = { sub: user.id, email: user.email };
  return jwt.sign(payload, config.jwtSecret, { expiresIn: "7d" });
}
function setAuthCookie(res, token) {
  const maxAge = 7 * 24 * 60 * 60;
  res.setHeader(
    "Set-Cookie",
    `${config.cookieName}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}
function clearAuthCookie(res) {
  res.setHeader(
    "Set-Cookie",
    `${config.cookieName}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}
function extractToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim() || null;
  }
  const cookieToken = req.cookies?.[config.cookieName];
  if (typeof cookieToken === "string" && cookieToken.trim()) {
    return cookieToken.trim();
  }
  return null;
}
function verifyCsrfOnMutation(req, res, next) {
  const method = req.method.toUpperCase();
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    next();
    return;
  }
  if (req.headers.authorization?.startsWith("Bearer ")) {
    next();
    return;
  }
  const hasSessionCookie = Boolean(req.cookies?.[config.cookieName]);
  if (!hasSessionCookie) {
    next();
    return;
  }
  if (req.headers["x-requested-with"] === "SpexaApp") {
    next();
    return;
  }
  const origin = req.headers.origin;
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host.split(",")[0].trim()) {
        next();
        return;
      }
    } catch {
    }
  }
  res.status(403).json({ error: "\u062F\u0631\u062E\u0648\u0627\u0633\u062A \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A. \u0644\u0637\u0641\u0627\u064B \u0635\u0641\u062D\u0647 \u0631\u0627 \u062A\u0627\u0632\u0647 \u06A9\u0646\u06CC\u062F." });
}
function attachUser(req, _res, next) {
  const token = extractToken(req);
  if (!token) {
    next();
    return;
  }
  try {
    const decoded = jwt.verify(token, config.jwtSecret);
    const user = db.findUserById(decoded.sub);
    if (user) {
      req.user = user;
    }
  } catch {
  }
  next();
}
function requireAuth(req, res, next) {
  if (!req.user) {
    res.status(401).json({ error: "\u0628\u0631\u0627\u06CC \u0627\u062F\u0627\u0645\u0647 \u0644\u0637\u0641\u0627\u064B \u0648\u0627\u0631\u062F \u062D\u0633\u0627\u0628 \u06A9\u0627\u0631\u0628\u0631\u06CC \u062E\u0648\u062F \u0634\u0648\u06CC\u062F." });
    return;
  }
  next();
}

// server/routes/auth.ts
import { Router } from "express";

// shared/schemas.ts
import { z } from "zod";
var bandStepSchema = z.number().min(0).max(9).refine((val) => Number.isInteger(val * 2), {
  message: "\u0646\u0645\u0631\u0647 \u0628\u0627\u06CC\u062F \u0628\u06CC\u0646 \u06F0 \u062A\u0627 \u06F9 \u0628\u0627 \u06AF\u0627\u0645 \u0646\u06CC\u0645\u200C\u0646\u0645\u0631\u0647\u200C\u0627\u06CC (\u06F0.\u06F5) \u0628\u0627\u0634\u062F."
});
var signupSchema = z.object({
  name: z.string().trim().min(2, "\u0646\u0627\u0645 \u0628\u0627\u06CC\u062F \u062D\u062F\u0627\u0642\u0644 \u06F2 \u062D\u0631\u0641 \u0628\u0627\u0634\u062F.").max(60, "\u0646\u0627\u0645 \u0628\u06CC\u0634 \u0627\u0632 \u062D\u062F \u0637\u0648\u0644\u0627\u0646\u06CC \u0627\u0633\u062A."),
  email: z.string().trim().email("\u0644\u0637\u0641\u0627\u064B \u06CC\u06A9 \u0627\u06CC\u0645\u06CC\u0644 \u0645\u0639\u062A\u0628\u0631 \u0648\u0627\u0631\u062F \u06A9\u0646\u06CC\u062F.").toLowerCase(),
  password: z.string().min(8, "\u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u0628\u0627\u06CC\u062F \u062D\u062F\u0627\u0642\u0644 \u06F8 \u06A9\u0627\u0631\u0627\u06A9\u062A\u0631 \u0628\u0627\u0634\u062F.").max(100, "\u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u0628\u06CC\u0634 \u0627\u0632 \u062D\u062F \u0637\u0648\u0644\u0627\u0646\u06CC \u0627\u0633\u062A.")
});
var loginSchema = z.object({
  email: z.string().trim().email("\u0627\u06CC\u0645\u06CC\u0644 \u0648\u0627\u0631\u062F\u0634\u062F\u0647 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A.").toLowerCase(),
  password: z.string().min(1, "\u0644\u0637\u0641\u0627\u064B \u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u062E\u0648\u062F \u0631\u0627 \u0648\u0627\u0631\u062F \u06A9\u0646\u06CC\u062F.")
});
var onboardingSchema = z.object({
  targetBand: z.number().min(5, "\u0646\u0645\u0631\u0647 \u0647\u062F\u0641 \u0628\u0627\u06CC\u062F \u062D\u062F\u0627\u0642\u0644 \u06F5 \u0628\u0627\u0634\u062F.").max(9, "\u0646\u0645\u0631\u0647 \u0647\u062F\u0641 \u062D\u062F\u0627\u06A9\u062B\u0631 \u06F9 \u0627\u0633\u062A.").refine((val) => Number.isInteger(val * 2), {
    message: "\u0646\u0645\u0631\u0647 \u0647\u062F\u0641 \u0628\u0627\u06CC\u062F \u0628\u0627 \u06AF\u0627\u0645 \u06F0.\u06F5 \u0627\u0646\u062A\u062E\u0627\u0628 \u0634\u0648\u062F."
  }),
  examDate: z.string().trim().optional().nullable(),
  selfLevel: z.enum(["beginner", "intermediate", "upper_intermediate", "advanced"])
});
var privacySettingsSchema = z.object({
  keepAudioHistory: z.boolean().optional(),
  privacyNoticeAccepted: z.boolean().optional()
});
var evaluationSchema = z.object({
  mode: z.literal("evaluate"),
  audio_available: z.boolean(),
  provisional: z.boolean(),
  confidence: z.enum(["low", "medium", "high"]),
  overall_band: bandStepSchema.nullable(),
  criteria: z.object({
    fluency_coherence: bandStepSchema.nullable(),
    lexical_resource: bandStepSchema.nullable(),
    grammatical_range_accuracy: bandStepSchema.nullable(),
    pronunciation: bandStepSchema.nullable()
  }),
  top_errors: z.array(
    z.object({
      type: z.enum(["grammar", "vocabulary", "fluency", "pronunciation"]),
      user_said: z.string().nullable(),
      better: z.string().min(1),
      explanation_fa: z.string().min(1)
    })
  ).max(3),
  improved_answers: z.array(
    z.object({
      question: z.string().min(1),
      sample_band7_answer: z.string().min(1)
    })
  ).max(3),
  next_practice: z.object({
    focus_fa: z.string().min(1),
    drills: z.array(z.string().min(1)).length(3, "\u062F\u0642\u06CC\u0642\u0627\u064B \u06F3 \u062A\u0645\u0631\u06CC\u0646 \u0631\u0648\u0632\u0627\u0646\u0647 \u0628\u0627\u06CC\u062F \u0648\u062C\u0648\u062F \u062F\u0627\u0634\u062A\u0647 \u0628\u0627\u0634\u062F.")
  }),
  summary_fa: z.string().min(1)
}).superRefine((data, ctx) => {
  if (!data.audio_available) {
    if (data.criteria.pronunciation !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "\u0648\u0642\u062A\u06CC \u0641\u0627\u06CC\u0644 \u0635\u0648\u062A\u06CC \u062F\u0631 \u062F\u0633\u062A\u0631\u0633 \u0646\u06CC\u0633\u062A\u060C \u0646\u0645\u0631\u0647 \u062A\u0644\u0641\u0638 \u0628\u0627\u06CC\u062F null \u0628\u0627\u0634\u062F.",
        path: ["criteria", "pronunciation"]
      });
    }
    if (!data.provisional) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "\u0648\u0642\u062A\u06CC \u0641\u0627\u06CC\u0644 \u0635\u0648\u062A\u06CC \u062F\u0631 \u062F\u0633\u062A\u0631\u0633 \u0646\u06CC\u0633\u062A\u060C provisional \u0628\u0627\u06CC\u062F true \u0628\u0627\u0634\u062F.",
        path: ["provisional"]
      });
    }
  }
});
var startSessionSchema = z.object({
  part: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  scenarioId: z.string().min(1),
  topicLabelFa: z.string().min(1),
  firstQuestion: z.string().min(1),
  cueCard: z.object({
    id: z.string(),
    topicEn: z.string(),
    topicFa: z.string(),
    prompt: z.string(),
    bulletPoints: z.array(z.string()),
    followUp: z.string()
  }).optional().nullable()
});
var forgotPasswordSchema = z.object({
  email: z.string().trim().email("\u0644\u0637\u0641\u0627\u064B \u06CC\u06A9 \u0627\u06CC\u0645\u06CC\u0644 \u0645\u0639\u062A\u0628\u0631 \u0648\u0627\u0631\u062F \u06A9\u0646\u06CC\u062F.").toLowerCase()
});
var resetPasswordSchema = z.object({
  token: z.string().trim().min(10, "\u06A9\u062F \u0628\u0627\u0632\u06CC\u0627\u0628\u06CC \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A."),
  newPassword: z.string().min(8, "\u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u062C\u062F\u06CC\u062F \u0628\u0627\u06CC\u062F \u062D\u062F\u0627\u0642\u0644 \u06F8 \u06A9\u0627\u0631\u0627\u06A9\u062A\u0631 \u0628\u0627\u0634\u062F.").max(100, "\u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u0628\u06CC\u0634 \u0627\u0632 \u062D\u062F \u0637\u0648\u0644\u0627\u0646\u06CC \u0627\u0633\u062A.")
});
var deleteAccountSchema = z.object({
  password: z.string().min(1, "\u0628\u0631\u0627\u06CC \u062D\u0630\u0641 \u062D\u0633\u0627\u0628\u060C \u0648\u0627\u0631\u062F \u06A9\u0631\u062F\u0646 \u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A.")
});
var checkoutSchema = z.object({
  plan: z.enum(["pro_monthly", "pro_yearly", "exam_sprint"]),
  provider: z.enum(["zarinpal", "bazaar_iab", "myket_iab"]).default("zarinpal")
});
var verifyPaymentSchema = z.object({
  token: z.string().trim().min(1).max(512),
  provider: z.enum(["zarinpal", "bazaar_iab", "myket_iab"]).default("zarinpal"),
  status: z.enum(["OK", "NOK"]).default("OK"),
  productId: z.enum(["pro_monthly", "pro_yearly", "exam_sprint"]).optional(),
  developerPayload: z.string().trim().max(128).optional()
});
var restorePurchasesSchema = z.object({
  provider: z.enum(["bazaar_iab", "myket_iab"]).optional(),
  purchases: z.array(
    z.object({
      token: z.string().trim().min(1).max(512),
      sku: z.string().trim().min(1).max(128),
      developerPayload: z.string().trim().max(128).optional()
    })
  ).max(20).optional()
});

// server/middleware/rateLimit.ts
var windowBuckets = /* @__PURE__ */ new Map();
var WINDOW_MS = 60 * 1e3;
var lastPruneAt = Date.now();
function pruneBuckets(now) {
  if (now - lastPruneAt < 5 * 60 * 1e3 && windowBuckets.size < 1e3) return;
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
function checkSlidingWindow(key, maxPerMinute) {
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
function rateLimitAuth(maxPerMinute = 15) {
  return (req, res, next) => {
    const ip = req.ip || "unknown";
    const key = `auth:${req.path}:${ip}`;
    if (!checkSlidingWindow(key, maxPerMinute)) {
      res.status(429).json({
        error: "\u062A\u0639\u062F\u0627\u062F \u062A\u0644\u0627\u0634\u200C\u0647\u0627\u06CC \u0634\u0645\u0627 \u0628\u06CC\u0634 \u0627\u0632 \u062D\u062F \u0645\u062C\u0627\u0632 \u0627\u0633\u062A. \u0644\u0637\u0641\u0627\u064B \u06CC\u06A9 \u062F\u0642\u06CC\u0642\u0647 \u0635\u0628\u0631 \u06A9\u0646\u06CC\u062F \u0648 \u062F\u0648\u0628\u0627\u0631\u0647 \u0627\u0645\u062A\u062D\u0627\u0646 \u06A9\u0646\u06CC\u062F."
      });
      return;
    }
    next();
  };
}
function rateLimitAi(maxPerMinute = 18) {
  return (req, res, next) => {
    const key = `ai:${req.user?.id || req.ip || "anonymous"}`;
    if (!checkSlidingWindow(key, maxPerMinute)) {
      res.status(429).json({
        error: "\u062A\u0639\u062F\u0627\u062F \u062F\u0631\u062E\u0648\u0627\u0633\u062A\u200C\u0647\u0627\u06CC \u0634\u0645\u0627 \u062F\u0631 \u06CC\u06A9 \u062F\u0642\u06CC\u0642\u0647 \u0628\u06CC\u0634 \u0627\u0632 \u062D\u062F \u0645\u062C\u0627\u0632 \u0627\u0633\u062A. \u0644\u0637\u0641\u0627\u064B \u06A9\u0645\u06CC \u0635\u0628\u0631 \u06A9\u0646\u06CC\u062F."
      });
      return;
    }
    if (req.user) {
      const sub = getActiveSubscription(req.user.id);
      const limit = sub ? DAILY_AI_CALL_LIMIT_PRO : DAILY_AI_CALL_LIMIT_FREE;
      const usage = getUsageCounter(req.user.id);
      if (usage.dailyCalls >= limit) {
        res.status(429).json({
          error: "\u0633\u0642\u0641 \u0631\u0648\u0632\u0627\u0646\u0647 \u062F\u0631\u062E\u0648\u0627\u0633\u062A\u200C\u0647\u0627\u06CC \u0647\u0648\u0634\u0645\u0646\u062F \u0634\u0645\u0627 \u062A\u0645\u0627\u0645 \u0634\u062F\u0647 \u0627\u0633\u062A. \u0641\u0631\u062F\u0627 \u062F\u0648\u0628\u0627\u0631\u0647 \u0627\u0645\u062A\u062D\u0627\u0646 \u06A9\u0646\u06CC\u062F \u06CC\u0627 \u0637\u0631\u062D \u062E\u0648\u062F \u0631\u0627 \u0627\u0631\u062A\u0642\u0627 \u062F\u0647\u06CC\u062F."
        });
        return;
      }
      const userId = req.user.id;
      res.on("finish", () => {
        if (res.statusCode !== 400 && res.statusCode !== 401 && res.statusCode !== 403 && res.statusCode !== 404 && res.statusCode !== 413 && res.statusCode !== 429) {
          db.incrementDailyCalls(userId);
        }
      });
    }
    next();
  };
}

// server/routes/auth.ts
var authRouter = Router();
authRouter.post("/signup", rateLimitAuth(10), async (req, res) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message || "\u0627\u0637\u0644\u0627\u0639\u0627\u062A \u0648\u0627\u0631\u062F\u0634\u062F\u0647 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A.";
    res.status(400).json({ error: firstIssue });
    return;
  }
  const existing = db.findUserByEmail(parsed.data.email);
  if (existing) {
    res.status(409).json({ error: "\u0627\u06CC\u0646 \u0627\u06CC\u0645\u06CC\u0644 \u0642\u0628\u0644\u0627\u064B \u062B\u0628\u062A \u0634\u062F\u0647 \u0627\u0633\u062A. \u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u06CC\u062F \u0648\u0627\u0631\u062F \u062D\u0633\u0627\u0628 \u062E\u0648\u062F \u0634\u0648\u06CC\u062F." });
    return;
  }
  const passwordHash = await hashPassword(parsed.data.password);
  const user = db.createUser({
    name: parsed.data.name,
    email: parsed.data.email,
    passwordHash
  });
  const token = signAuthToken(user);
  setAuthCookie(res, token);
  res.status(201).json({ user: toPublicUser(user), token });
});
authRouter.post("/login", rateLimitAuth(12), async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message || "\u0627\u06CC\u0645\u06CC\u0644 \u06CC\u0627 \u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A.";
    res.status(400).json({ error: firstIssue });
    return;
  }
  const user = db.findUserByEmail(parsed.data.email);
  if (!user) {
    res.status(401).json({ error: "\u0627\u06CC\u0645\u06CC\u0644 \u06CC\u0627 \u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u0627\u0634\u062A\u0628\u0627\u0647 \u0627\u0633\u062A." });
    return;
  }
  const valid = await verifyPassword(parsed.data.password, user.passwordHash);
  if (!valid) {
    res.status(401).json({ error: "\u0627\u06CC\u0645\u06CC\u0644 \u06CC\u0627 \u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u0627\u0634\u062A\u0628\u0627\u0647 \u0627\u0633\u062A." });
    return;
  }
  const token = signAuthToken(user);
  setAuthCookie(res, token);
  res.json({ user: toPublicUser(user), token });
});
authRouter.post("/logout", (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});
authRouter.post("/forgot-password", rateLimitAuth(6), (req, res) => {
  const parsed = forgotPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "\u0644\u0637\u0641\u0627\u064B \u06CC\u06A9 \u0627\u06CC\u0645\u06CC\u0644 \u0645\u0639\u062A\u0628\u0631 \u0648\u0627\u0631\u062F \u06A9\u0646\u06CC\u062F." });
    return;
  }
  const user = db.findUserByEmail(parsed.data.email);
  const baseResponse = {
    ok: true,
    messageFa: "\u0627\u06AF\u0631 \u0627\u06CC\u0646 \u0627\u06CC\u0645\u06CC\u0644 \u062F\u0631 \u0633\u0627\u0645\u0627\u0646\u0647 \u062B\u0628\u062A \u0634\u062F\u0647 \u0628\u0627\u0634\u062F\u060C \u06A9\u062F \u0628\u0627\u0632\u06CC\u0627\u0628\u06CC \u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u0622\u0645\u0627\u062F\u0647 \u0634\u062F\u0647 \u0627\u0633\u062A."
  };
  if (user) {
    const resetToken = db.createPasswordResetToken(user.id, 30);
    if (config.nodeEnv !== "production") {
      baseResponse.devResetToken = resetToken;
    }
  }
  res.json(baseResponse);
});
authRouter.post("/reset-password", rateLimitAuth(8), async (req, res) => {
  const parsed = resetPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message || "\u0627\u0637\u0644\u0627\u0639\u0627\u062A \u0628\u0627\u0632\u06CC\u0627\u0628\u06CC \u0631\u0645\u0632 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A.";
    res.status(400).json({ error: firstIssue });
    return;
  }
  const user = db.consumePasswordResetToken(parsed.data.token);
  if (!user) {
    res.status(400).json({ error: "\u06A9\u062F \u0628\u0627\u0632\u06CC\u0627\u0628\u06CC \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u06CC\u0627 \u0645\u0646\u0642\u0636\u06CC \u0634\u062F\u0647 \u0627\u0633\u062A." });
    return;
  }
  const passwordHash = await hashPassword(parsed.data.newPassword);
  db.updateUserPassword(user.id, passwordHash);
  res.json({
    ok: true,
    messageFa: "\u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u0634\u0645\u0627 \u0628\u0627 \u0645\u0648\u0641\u0642\u06CC\u062A \u062A\u063A\u06CC\u06CC\u0631 \u06A9\u0631\u062F. \u0627\u06A9\u0646\u0648\u0646 \u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u06CC\u062F \u0648\u0627\u0631\u062F \u0634\u0648\u06CC\u062F."
  });
});
authRouter.get("/me", (req, res) => {
  if (!req.user) {
    res.json({ user: null });
    return;
  }
  res.json({ user: toPublicUser(req.user) });
});
authRouter.post("/onboarding", requireAuth, (req, res) => {
  const parsed = onboardingSchema.safeParse(req.body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message || "\u0627\u0637\u0644\u0627\u0639\u0627\u062A \u0647\u062F\u0641 \u0622\u0632\u0645\u0648\u0646 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A.";
    res.status(400).json({ error: firstIssue });
    return;
  }
  const updated = db.updateUserOnboarding(req.user.id, {
    targetBand: parsed.data.targetBand,
    examDate: parsed.data.examDate || null,
    selfLevel: parsed.data.selfLevel
  });
  if (!updated) {
    res.status(404).json({ error: "\u06A9\u0627\u0631\u0628\u0631 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
    return;
  }
  res.json({ user: toPublicUser(updated) });
});
authRouter.post("/settings", requireAuth, (req, res) => {
  const parsed = privacySettingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "\u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u062D\u0631\u06CC\u0645 \u062E\u0635\u0648\u0635\u06CC \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
    return;
  }
  const updated = db.updateUserPrivacySettings(req.user.id, parsed.data);
  if (!updated) {
    res.status(404).json({ error: "\u06A9\u0627\u0631\u0628\u0631 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
    return;
  }
  res.json({ user: toPublicUser(updated) });
});
authRouter.delete("/account", requireAuth, rateLimitAuth(6), async (req, res) => {
  const parsed = deleteAccountSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "\u0628\u0631\u0627\u06CC \u062D\u0630\u0641 \u062D\u0633\u0627\u0628\u060C \u0648\u0627\u0631\u062F \u06A9\u0631\u062F\u0646 \u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A." });
    return;
  }
  const valid = await verifyPassword(parsed.data.password, req.user.passwordHash);
  if (!valid) {
    res.status(401).json({ error: "\u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u0648\u0627\u0631\u062F\u0634\u062F\u0647 \u0627\u0634\u062A\u0628\u0627\u0647 \u0627\u0633\u062A." });
    return;
  }
  db.deleteUserAndData(req.user.id);
  clearAuthCookie(res);
  res.json({
    ok: true,
    messageFa: "\u062D\u0633\u0627\u0628 \u06A9\u0627\u0631\u0628\u0631\u06CC \u0648 \u062A\u0645\u0627\u0645 \u0627\u0637\u0644\u0627\u0639\u0627\u062A \u0645\u0631\u062A\u0628\u0637 \u0628\u0627 \u0622\u0646 \u0628\u0627 \u0645\u0648\u0641\u0642\u06CC\u062A \u062D\u0630\u0641 \u0634\u062F\u0646\u062F."
  });
});

// server/routes/seeds.ts
import { Router as Router2 } from "express";
import fs2 from "fs";
import path2 from "path";
var SEEDS_DIR = path2.resolve(process.cwd(), "data", "seeds");
var FALLBACK_PART1 = [
  {
    id: "p1-work-1",
    topicId: "work_study",
    topicEn: "Work & Study",
    topicFa: "\u06A9\u0627\u0631 \u0648 \u062A\u062D\u0635\u06CC\u0644",
    question: "Do you work or are you a student?"
  },
  {
    id: "p1-home-1",
    topicId: "hometown",
    topicEn: "Hometown",
    topicFa: "\u0632\u0627\u062F\u06AF\u0627\u0647 \u0648 \u0645\u062D\u0644 \u0632\u0646\u062F\u06AF\u06CC",
    question: "What do you like most about the city where you live now?"
  },
  {
    id: "p1-free-1",
    topicId: "free_time",
    topicEn: "Free Time",
    topicFa: "\u0627\u0648\u0642\u0627\u062A \u0641\u0631\u0627\u063A\u062A",
    question: "Do you prefer spending your free time indoors or outdoors? Why?"
  }
];
var FALLBACK_PART2 = [
  {
    id: "p2-skill-1",
    topicEn: "A Useful Skill",
    topicFa: "\u06CC\u06A9 \u0645\u0647\u0627\u0631\u062A \u06A9\u0627\u0631\u0628\u0631\u062F\u06CC \u06A9\u0647 \u06CC\u0627\u062F \u06AF\u0631\u0641\u062A\u06CC\u062F",
    prompt: "Describe a useful skill you learned that has helped you in daily life or work.",
    bulletPoints: [
      "What the skill is",
      "How and when you learned it",
      "Whether it was difficult to learn",
      "And explain why this skill is useful to you"
    ],
    followUp: "Would you like to teach this skill to someone else in the future?"
  }
];
var FALLBACK_PART3 = [
  {
    id: "p3-tech-1",
    topicEn: "Technology & Communication",
    topicFa: "\u0641\u0646\u0627\u0648\u0631\u06CC \u0648 \u0627\u0631\u062A\u0628\u0627\u0637\u0627\u062A \u0627\u062C\u062A\u0645\u0627\u0639\u06CC",
    descriptionFa: "\u062A\u062D\u0644\u06CC\u0644 \u062A\u0627\u062B\u06CC\u0631 \u0627\u0628\u0632\u0627\u0631\u0647\u0627\u06CC \u062F\u06CC\u062C\u06CC\u062A\u0627\u0644 \u0628\u0631 \u0631\u0648\u0627\u0628\u0637 \u0627\u0646\u0633\u0627\u0646\u06CC\u060C \u0622\u0645\u0648\u0632\u0634 \u0648 \u0628\u0627\u0632\u0627\u0631 \u06A9\u0627\u0631.",
    questions: [
      "How has technology changed the way people communicate with their families?",
      "Do you think online communication will ever fully replace face-to-face meetings?"
    ]
  }
];
function readSeedFile(filename, fallback) {
  try {
    const filePath = path2.join(SEEDS_DIR, filename);
    if (!fs2.existsSync(filePath)) return fallback;
    const raw = fs2.readFileSync(filePath, "utf-8");
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}
var seedsRouter = Router2();
seedsRouter.get("/", (_req, res) => {
  const part1 = readSeedFile("part1.json", FALLBACK_PART1);
  const part2 = readSeedFile("part2.json", FALLBACK_PART2);
  const part3 = readSeedFile("part3.json", FALLBACK_PART3);
  res.json({ part1, part2, part3 });
});

// server/routes/sessions.ts
import { Router as Router3 } from "express";

// server/lib/reportMasking.ts
function maskSessionForViewer(session, isPro) {
  if (!session.evaluation || session.status !== "completed") {
    return session;
  }
  if (isPro || session.reportTier === "full") {
    return {
      ...session,
      reportTier: "full"
    };
  }
  const ev = session.evaluation;
  return {
    ...session,
    reportTier: "basic",
    evaluation: {
      mode: ev.mode,
      audio_available: ev.audio_available,
      provisional: ev.provisional,
      confidence: ev.confidence,
      overall_band: ev.overall_band,
      criteria: {
        fluency_coherence: null,
        lexical_resource: null,
        grammatical_range_accuracy: null,
        pronunciation: null
      },
      top_errors: ev.top_errors.slice(0, 1),
      improved_answers: [],
      next_practice: {
        focus_fa: "",
        drills: []
      },
      summary_fa: ev.summary_fa
    }
  };
}

// server/routes/sessions.ts
var sessionsRouter = Router3();
sessionsRouter.use(requireAuth);
sessionsRouter.get("/", (req, res) => {
  const isPro = getSessionLimitForUser(req.user.id).plan !== "free";
  const sessions = db.listUserSessions(req.user.id).map((s) => maskSessionForViewer(s, isPro));
  res.json({ sessions });
});
sessionsRouter.get("/:id", (req, res) => {
  const session = db.getSessionById(req.params.id);
  if (!session || session.userId !== req.user.id) {
    res.status(404).json({ error: "\u062C\u0644\u0633\u0647 \u062A\u0645\u0631\u06CC\u0646 \u0645\u0648\u0631\u062F \u0646\u0638\u0631 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
    return;
  }
  const isPro = getSessionLimitForUser(req.user.id).plan !== "free";
  res.json({ session: maskSessionForViewer(session, isPro) });
});
sessionsRouter.post("/", (req, res) => {
  const parsed = startSessionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "\u0627\u0637\u0644\u0627\u0639\u0627\u062A \u0634\u0631\u0648\u0639 \u062C\u0644\u0633\u0647 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
    return;
  }
  const limits = getSessionLimitForUser(req.user.id);
  const isPro = limits.plan !== "free";
  if (!isPro && parsed.data.part !== 1) {
    res.status(403).json({
      error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u0628\u0647 \u0628\u062E\u0634\u200C\u0647\u0627\u06CC \u06F2 \u0648 \u06F3 \u0648\u06CC\u0698\u0647 \u0627\u0634\u062A\u0631\u0627\u06A9 \u062D\u0631\u0641\u0647\u200C\u0627\u06CC \u0627\u0633\u062A. \u0628\u0627 \u0637\u0631\u062D \u0631\u0627\u06CC\u06AF\u0627\u0646 \u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u06CC\u062F \u0628\u062E\u0634 \u06F1 \u0631\u0627 \u062A\u0645\u0631\u06CC\u0646 \u06A9\u0646\u06CC\u062F.",
      code: "PLAN_REQUIRED"
    });
    return;
  }
  if (!isPro) {
    const usage = getUsageCounter(req.user.id);
    if (usage.sessionsUsed >= FREE_WEEKLY_SESSION_LIMIT) {
      res.status(403).json({
        error: "\u0633\u0647\u0645\u06CC\u0647 \u06F3 \u062C\u0644\u0633\u0647 \u0647\u0641\u062A\u06AF\u06CC \u0637\u0631\u062D \u0631\u0627\u06CC\u06AF\u0627\u0646 \u0634\u0645\u0627 \u062A\u0645\u0627\u0645 \u0634\u062F\u0647 \u0627\u0633\u062A. \u0628\u0631\u0627\u06CC \u062A\u0645\u0631\u06CC\u0646 \u0628\u06CC\u0634\u062A\u0631 \u0637\u0631\u062D \u062E\u0648\u062F \u0631\u0627 \u0627\u0631\u062A\u0642\u0627 \u062F\u0647\u06CC\u062F.",
        code: "QUOTA_EXCEEDED"
      });
      return;
    }
  } else {
    const monthlyUsed = getMonthlySessionsUsed(req.user.id);
    const cap = limits.monthlyLimit ?? PRO_MONTHLY_FAIR_USE_LIMIT;
    if (monthlyUsed >= cap) {
      const capLabel = limits.plan === "exam_sprint" ? `${EXAM_SPRINT_SESSION_LIMIT} \u062C\u0644\u0633\u0647 \u062F\u0631 \u06F1\u06F4 \u0631\u0648\u0632` : `${PRO_MONTHLY_FAIR_USE_LIMIT} \u062C\u0644\u0633\u0647 \u062F\u0631 \u0645\u0627\u0647`;
      res.status(403).json({
        error: `\u0633\u0642\u0641 \u0645\u0635\u0631\u0641 \u0645\u0646\u0635\u0641\u0627\u0646\u0647 (${capLabel}) \u062A\u06A9\u0645\u06CC\u0644 \u0634\u062F\u0647 \u0627\u0633\u062A.`,
        code: "FAIR_USE_LIMIT"
      });
      return;
    }
  }
  const session = db.createSession({
    userId: req.user.id,
    part: parsed.data.part,
    scenarioId: parsed.data.scenarioId,
    topicLabelFa: parsed.data.topicLabelFa,
    firstQuestion: parsed.data.firstQuestion,
    cueCard: parsed.data.cueCard ?? null
  });
  res.status(201).json({ session });
});

// server/routes/ai.ts
import { Router as Router4 } from "express";
import { z as z2 } from "zod";

// server/lib/ai/geminiClient.ts
import { GoogleGenAI } from "@google/genai";
var ai = new GoogleGenAI({
  apiKey: config.geminiApiKey,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build"
    }
  }
});
var audioAi = new GoogleGenAI({
  apiKey: config.geminiApiKey,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build"
    }
  }
});
function ensureGeminiKey() {
  if (!config.geminiApiKey) {
    const err = new Error("\u06A9\u0644\u06CC\u062F \u0633\u0631\u0648\u06CC\u0633 \u0647\u0648\u0634 \u0645\u0635\u0646\u0648\u0639\u06CC \u0631\u0648\u06CC \u0633\u0631\u0648\u0631 \u062A\u0646\u0638\u06CC\u0645 \u0646\u0634\u062F\u0647 \u0627\u0633\u062A.");
    err.status = 503;
    throw err;
  }
}

// server/lib/ai/prompts.ts
import fs3 from "node:fs";
import path3 from "node:path";
var PROMPT_PATH = path3.resolve(process.cwd(), "server/lib/ai/prompts/examiner.system.txt");
var cachedSystemPrompt = null;
function loadExaminerSystemPrompt() {
  if (cachedSystemPrompt) return cachedSystemPrompt;
  cachedSystemPrompt = fs3.readFileSync(PROMPT_PATH, "utf-8").trim();
  return cachedSystemPrompt;
}
function buildExaminerTurnSystemPrompt(params) {
  const partRules = params.part === 1 ? "This is IELTS Speaking Part 1 (familiar personal topics). Ask concise, natural questions about everyday life. Keep each question 1 short sentence. After 4-5 answered turns, set shouldEnd to true." : params.part === 2 ? "This is IELTS Speaking Part 2 (individual long turn cue card). The candidate just delivered their main response. Ask 1 brief, realistic rounding-off question directly related to what they said. After 1-2 follow-up turns, set shouldEnd to true." : "This is IELTS Speaking Part 3 (abstract two-way discussion). Ask challenging, analytical follow-up questions that push the candidate to justify opinions, compare perspectives, or speculate. After 4 answered turns, set shouldEnd to true.";
  return [
    loadExaminerSystemPrompt(),
    "",
    "ACTIVE MODE: LIVE",
    partRules,
    `Candidate target band: ${params.targetBand.toFixed(1)}. Adapt vocabulary and follow-up depth appropriately.`,
    `Topic context (Persian): ${params.topicLabelFa}.`,
    `Completed turns so far (including the current answer): ${params.turnCount}.`,
    "In the transcript field, accurately transcribe what the candidate actually said in the audio (or return empty string if audio is silent/unintelligible). Never invent user answers.",
    "Respond with JSON matching the requested LIVE schema."
  ].join("\n");
}
function buildEvaluationSystemPrompt(params) {
  const audioRule = params.hasAudio ? "audio_available=true: Audio recordings from the candidate are attached. Assess pronunciation directly from the audio. Set provisional=false unless the audio is extremely short or noisy." : 'audio_available=false: NO usable audio is available (transcript only). You MUST set criteria.pronunciation=null, provisional=true, confidence="low", and note this clearly in Persian in summary_fa.';
  return [
    loadExaminerSystemPrompt(),
    "",
    "ACTIVE MODE: EVALUATE",
    `Part evaluated: IELTS Speaking Part ${params.part}. Target band: ${params.targetBand.toFixed(1)}.`,
    audioRule,
    "Include EXACTLY 3 drills in next_practice.drills (in Persian).",
    "Return at most 3 items in top_errors and 1 to 3 items in improved_answers.",
    "Respond with strictly valid JSON matching the requested EVALUATE schema."
  ].join("\n");
}

// server/lib/ai/examiner/geminiExaminer.ts
function normalizeMime(mimeType) {
  const base = mimeType.split(";")[0].trim().toLowerCase();
  if (base === "audio/x-wav") return "audio/wav";
  if (base === "audio/x-m4a" || base === "audio/m4a") return "audio/mp4";
  return base || "audio/wav";
}
function roundToHalf(value) {
  const clamped = Math.max(0, Math.min(9, value));
  return Math.round(clamped * 2) / 2;
}
function safeJsonParse(raw) {
  const trimmed = raw.trim().replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```$/i, "").trim();
  return JSON.parse(trimmed);
}
function createEvalError(message, status = 502) {
  const err = new Error(message);
  err.status = status;
  return err;
}
var LIVE_TURN_JSON_SCHEMA = {
  type: "object",
  properties: {
    transcript: {
      type: "string",
      description: "Accurate verbatim English transcript of what the candidate actually said in the audio (or empty string if silent/unintelligible). Never invent words."
    },
    acknowledgement: {
      type: "string",
      description: 'Brief polite examiner acknowledgement such as "Thank you." or "I see."'
    },
    nextQuestion: {
      type: "string",
      description: "One natural IELTS follow-up question in English."
    },
    shouldEnd: {
      type: "boolean",
      description: "True when enough questions for this part have been completed."
    }
  },
  required: ["transcript", "acknowledgement", "nextQuestion", "shouldEnd"]
};
var EVALUATION_JSON_SCHEMA = {
  type: "object",
  properties: {
    mode: { type: "string", enum: ["evaluate"] },
    audio_available: { type: "boolean" },
    provisional: { type: "boolean" },
    confidence: { type: "string", enum: ["low", "medium", "high"] },
    overall_band: { type: ["number", "null"], description: "0 to 9 in 0.5 increments" },
    criteria: {
      type: "object",
      properties: {
        fluency_coherence: { type: ["number", "null"] },
        lexical_resource: { type: ["number", "null"] },
        grammatical_range_accuracy: { type: ["number", "null"] },
        pronunciation: { type: ["number", "null"] }
      },
      required: [
        "fluency_coherence",
        "lexical_resource",
        "grammatical_range_accuracy",
        "pronunciation"
      ]
    },
    summary_fa: { type: "string" },
    top_errors: {
      type: "array",
      maxItems: 3,
      items: {
        type: "object",
        properties: {
          type: { type: "string", enum: ["grammar", "vocabulary", "fluency", "pronunciation"] },
          user_said: { type: ["string", "null"] },
          better: { type: "string" },
          explanation_fa: { type: "string" }
        },
        required: ["type", "user_said", "better", "explanation_fa"]
      }
    },
    improved_answers: {
      type: "array",
      maxItems: 3,
      items: {
        type: "object",
        properties: {
          question: { type: "string" },
          sample_band7_answer: { type: "string" }
        },
        required: ["question", "sample_band7_answer"]
      }
    },
    next_practice: {
      type: "object",
      properties: {
        focus_fa: { type: "string" },
        drills: {
          type: "array",
          minItems: 3,
          maxItems: 3,
          items: { type: "string" }
        }
      },
      required: ["focus_fa", "drills"]
    }
  },
  required: [
    "mode",
    "audio_available",
    "provisional",
    "confidence",
    "overall_band",
    "criteria",
    "top_errors",
    "improved_answers",
    "next_practice",
    "summary_fa"
  ]
};
var GeminiExaminerProvider = class {
  /**
   * LIVE mode: sends normalized candidate audio (when present) + session context
   * to Gemini multimodal model and returns verbatim transcript + next examiner question.
   */
  async generateTurn(input) {
    ensureGeminiKey();
    const historyLines = input.history.map(
      (turn, i) => `Turn ${i + 1}
Examiner: ${turn.question}
Candidate: ${turn.userTranscript || "[No transcript]"}`
    ).join("\n\n");
    const promptText = [
      historyLines ? `Previous dialogue:
${historyLines}
` : "",
      `Current question asked: ${input.currentQuestion}`,
      input.userTranscript ? `Candidate transcript: ${input.userTranscript}` : "Candidate response is provided in the attached audio. First transcribe it accurately in the transcript field, then ask the next question.",
      "Return JSON matching the LIVE schema: transcript, acknowledgement, nextQuestion, shouldEnd."
    ].filter(Boolean).join("\n");
    const contentBlocks = [];
    if (input.userAudio?.buffer?.length) {
      contentBlocks.push({
        type: "audio",
        mime_type: normalizeMime(input.userAudio.mimeType),
        data: input.userAudio.buffer.toString("base64")
      });
    }
    contentBlocks.push({ type: "text", text: promptText });
    const baseSystemPrompt = buildExaminerTurnSystemPrompt({
      part: input.part,
      targetBand: input.targetBand,
      topicLabelFa: input.topicLabelFa,
      turnCount: input.history.length + 1
    });
    for (let attempt = 0; attempt < 2; attempt++) {
      const interaction = await ai.interactions.create({
        model: config.geminiChatModel,
        system_instruction: attempt === 0 ? baseSystemPrompt : `${baseSystemPrompt}
IMPORTANT: Return strictly valid JSON with fields transcript, acknowledgement, nextQuestion, and shouldEnd.`,
        input: contentBlocks,
        generation_config: {
          thinking_level: "low"
        },
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: LIVE_TURN_JSON_SCHEMA
        },
        store: false
      });
      const raw = interaction.output_text || "";
      try {
        const parsed = safeJsonParse(raw);
        if (typeof parsed.nextQuestion === "string" && parsed.nextQuestion.trim()) {
          return {
            transcript: typeof parsed.transcript === "string" && parsed.transcript.trim() ? parsed.transcript.trim() : input.userTranscript || "",
            acknowledgement: typeof parsed.acknowledgement === "string" && parsed.acknowledgement.trim() ? parsed.acknowledgement.trim() : "Thank you.",
            nextQuestion: parsed.nextQuestion.trim(),
            shouldEnd: Boolean(parsed.shouldEnd)
          };
        }
      } catch {
      }
    }
    throw createEvalError(
      "\u067E\u0627\u0633\u062E \u0622\u0632\u0645\u0648\u0646\u200C\u06AF\u06CC\u0631\u0646\u062F\u0647 \u0647\u0648\u0634 \u0645\u0635\u0646\u0648\u0639\u06CC \u0633\u0627\u062E\u062A\u0627\u0631 \u0645\u0639\u062A\u0628\u0631\u06CC \u0646\u062F\u0627\u0634\u062A. \u0644\u0637\u0641\u0627\u064B \u06CC\u06A9 \u0628\u0627\u0631 \u062F\u06CC\u06AF\u0631 \u0627\u0631\u0633\u0627\u0644 \u06A9\u0646\u06CC\u062F.",
      502
    );
  }
  /**
   * EVALUATE mode: assesses session using attached normalized audio clips as source of truth
   * for pronunciation. Retries once on invalid JSON/schema, then throws a clear Persian error.
   */
  async evaluateSession(input) {
    ensureGeminiKey();
    const transcriptBlock = input.history.map(
      (turn, i) => `Q${i + 1}: ${turn.question}
A${i + 1}: ${turn.userTranscript || "[No spoken response recorded]"}`
    ).join("\n\n");
    const baseContent = [];
    const clipsToAttach = input.hasAudio ? input.audioClips && input.audioClips.length > 0 ? input.audioClips : input.latestAudio?.buffer?.length ? [input.latestAudio] : [] : [];
    const effectiveHasAudio = input.hasAudio && clipsToAttach.length > 0;
    if (effectiveHasAudio) {
      clipsToAttach.slice(-8).forEach((clip, idx) => {
        baseContent.push({
          type: "text",
          text: `Audio clip ${idx + 1} (candidate response):`
        });
        baseContent.push({
          type: "audio",
          mime_type: normalizeMime(clip.mimeType),
          data: clip.buffer.toString("base64")
        });
      });
    }
    baseContent.push({
      type: "text",
      text: [
        `Evaluate this IELTS Speaking Part ${input.part} session (Topic: ${input.topicLabelFa}).`,
        effectiveHasAudio ? `Audio clips attached: ${Math.min(clipsToAttach.length, 8)}. Assess pronunciation directly from the audio.` : 'No audio clips available (transcript only). Set pronunciation=null, provisional=true, confidence="low".',
        "Session transcript:",
        transcriptBlock || "[Empty session]"
      ].join("\n\n")
    });
    const systemPrompt = buildEvaluationSystemPrompt({
      part: input.part,
      targetBand: input.targetBand,
      hasAudio: effectiveHasAudio
    });
    for (let attempt = 0; attempt < 2; attempt++) {
      const interaction = await ai.interactions.create({
        model: config.geminiEvalModel,
        system_instruction: attempt === 0 ? systemPrompt : `${systemPrompt}
IMPORTANT: Your previous output failed schema validation. Ensure every numeric band is in 0.5 increments (0..9), next_practice.drills has EXACTLY 3 items, top_errors has at most 3 items, and all required fields are present.`,
        input: baseContent,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: EVALUATION_JSON_SCHEMA
        },
        store: false
      });
      const raw = interaction.output_text || "";
      try {
        const rawParsed = safeJsonParse(raw);
        rawParsed.mode = "evaluate";
        rawParsed.audio_available = effectiveHasAudio;
        if (!effectiveHasAudio) {
          rawParsed.provisional = true;
          rawParsed.confidence = "low";
        } else {
          if (typeof rawParsed.provisional !== "boolean") rawParsed.provisional = false;
          if (rawParsed.confidence !== "low" && rawParsed.confidence !== "medium" && rawParsed.confidence !== "high") {
            rawParsed.confidence = "medium";
          }
        }
        if (typeof rawParsed.summary_fa !== "string" || !rawParsed.summary_fa.trim()) {
          rawParsed.summary_fa = !effectiveHasAudio ? "\u062F\u0631 \u0627\u06CC\u0646 \u062C\u0644\u0633\u0647 \u0641\u0627\u06CC\u0644 \u0635\u0648\u062A\u06CC \u062F\u0631 \u062F\u0633\u062A\u0631\u0633 \u0646\u0628\u0648\u062F\u060C \u0628\u0646\u0627\u0628\u0631\u0627\u06CC\u0646 \u0646\u0645\u0631\u0647 \u062A\u0644\u0641\u0638 \u0627\u0631\u0632\u06CC\u0627\u0628\u06CC \u0646\u0634\u062F \u0648 \u0646\u062A\u06CC\u062C\u0647 \u0645\u0648\u0642\u062A\u06CC \u0627\u0633\u062A (\u0646\u0645\u0631\u0647 \u062A\u062E\u0645\u06CC\u0646\u06CC)." : "\u0627\u0631\u0632\u06CC\u0627\u0628\u06CC \u062A\u062E\u0645\u06CC\u0646\u06CC \u0628\u0631 \u0627\u0633\u0627\u0633 \u0641\u0627\u06CC\u0644 \u0635\u0648\u062A\u06CC \u0648 \u067E\u0627\u0633\u062E\u200C\u0647\u0627\u06CC \u062B\u0628\u062A\u200C\u0634\u062F\u0647 \u0627\u0646\u062C\u0627\u0645 \u0634\u062F.";
        }
        if (typeof rawParsed.overall_band === "number") {
          rawParsed.overall_band = roundToHalf(rawParsed.overall_band);
        }
        if (rawParsed.criteria && typeof rawParsed.criteria === "object") {
          const c = rawParsed.criteria;
          if (typeof c.fluency_coherence === "number") {
            c.fluency_coherence = roundToHalf(c.fluency_coherence);
          }
          if (typeof c.lexical_resource === "number") {
            c.lexical_resource = roundToHalf(c.lexical_resource);
          }
          if (typeof c.grammatical_range_accuracy === "number") {
            c.grammatical_range_accuracy = roundToHalf(c.grammatical_range_accuracy);
          }
          if (!effectiveHasAudio) {
            c.pronunciation = null;
          } else if (typeof c.pronunciation === "number") {
            c.pronunciation = roundToHalf(c.pronunciation);
          }
          const scoredValues = [
            c.fluency_coherence,
            c.lexical_resource,
            c.grammatical_range_accuracy,
            effectiveHasAudio ? c.pronunciation : null
          ].filter((v) => typeof v === "number");
          if (scoredValues.length >= 3) {
            const avg = scoredValues.reduce((sum, v) => sum + v, 0) / scoredValues.length;
            rawParsed.overall_band = roundToHalf(avg);
          }
        }
        if (Array.isArray(rawParsed.top_errors) && rawParsed.top_errors.length > 3) {
          rawParsed.top_errors = rawParsed.top_errors.slice(0, 3);
        }
        if (Array.isArray(rawParsed.improved_answers) && rawParsed.improved_answers.length > 3) {
          rawParsed.improved_answers = rawParsed.improved_answers.slice(0, 3);
        }
        const validated = evaluationSchema.safeParse(rawParsed);
        if (validated.success) {
          return {
            ...validated.data,
            audio_available: effectiveHasAudio,
            provisional: effectiveHasAudio ? validated.data.provisional : true,
            confidence: effectiveHasAudio ? validated.data.confidence : "low",
            criteria: {
              ...validated.data.criteria,
              pronunciation: effectiveHasAudio ? validated.data.criteria.pronunciation : null
            }
          };
        }
      } catch {
      }
    }
    throw createEvalError(
      "\u06AF\u0632\u0627\u0631\u0634 \u0627\u0631\u0632\u06CC\u0627\u0628\u06CC \u062F\u0642\u06CC\u0642 \u062F\u0631 \u062D\u0627\u0644 \u062D\u0627\u0636\u0631 \u0642\u0627\u0628\u0644 \u062A\u0648\u0644\u06CC\u062F \u0646\u0628\u0648\u062F. \u0644\u0637\u0641\u0627\u064B \u0686\u0646\u062F \u0644\u062D\u0638\u0647 \u062F\u06CC\u06AF\u0631 \u062F\u0648\u0628\u0627\u0631\u0647 \u062A\u0644\u0627\u0634 \u06A9\u0646\u06CC\u062F \u062A\u0627 \u0646\u0645\u0631\u0647 \u062A\u062E\u0645\u06CC\u0646\u06CC \u0645\u0639\u062A\u0628\u0631 \u062F\u0631\u06CC\u0627\u0641\u062A \u06A9\u0646\u06CC\u062F.",
      502
    );
  }
};

// server/lib/ai/stt/geminiAudio.ts
function normalizeMime2(mimeType) {
  const base = mimeType.split(";")[0].trim().toLowerCase();
  if (base === "audio/x-wav") return "audio/wav";
  return base || "audio/webm";
}
var GeminiAudioProvider = class {
  constructor() {
    this.id = "gemini_audio";
  }
  async transcribe(audioBuffer, mimeType, lang = "en") {
    ensureGeminiKey();
    const base64Audio = audioBuffer.toString("base64");
    const cleanMime = normalizeMime2(mimeType);
    const interaction = await audioAi.interactions.create({
      model: config.geminiTranscribeModel,
      input: [
        {
          type: "audio",
          data: base64Audio,
          mime_type: cleanMime
        },
        {
          type: "text",
          text: `Transcribe this spoken ${lang === "en" ? "English" : lang} IELTS answer verbatim, keeping filler words or hesitations if clearly audible. Return ONLY the transcript text with no extra commentary.`
        }
      ],
      store: false
    });
    const text = (interaction.output_text || "").trim();
    return {
      text,
      source: "gemini_audio"
    };
  }
};

// server/lib/ai/stt/groqWhisper.ts
var GroqWhisperProvider = class {
  constructor() {
    this.id = "groq_whisper";
  }
  async transcribe(audioBuffer, mimeType, lang = "en") {
    if (!config.groqApiKey) {
      const err = new Error("\u06A9\u0644\u06CC\u062F \u0633\u0631\u0648\u06CC\u0633 Groq \u0631\u0648\u06CC \u0633\u0631\u0648\u0631 \u062A\u0646\u0638\u06CC\u0645 \u0646\u0634\u062F\u0647 \u0627\u0633\u062A.");
      err.status = 503;
      throw err;
    }
    const lowerMime = (mimeType || "").split(";")[0].trim().toLowerCase();
    const ext = lowerMime.includes("wav") ? "wav" : lowerMime.includes("mpeg") || lowerMime.includes("mp3") ? "mp3" : lowerMime.includes("ogg") ? "ogg" : lowerMime.includes("mp4") || lowerMime.includes("m4a") ? "m4a" : lowerMime.includes("aac") ? "aac" : "webm";
    const formData = new FormData();
    formData.append("file", new Blob([new Uint8Array(audioBuffer)], { type: lowerMime || "audio/webm" }), `answer.${ext}`);
    formData.append("model", config.groqWhisperModel);
    formData.append("language", lang);
    formData.append("response_format", "verbose_json");
    const response = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.groqApiKey}`
      },
      body: formData
    });
    if (!response.ok) {
      const err = new Error("\u062E\u0637\u0627 \u062F\u0631 \u062A\u0628\u062F\u06CC\u0644 \u0635\u062F\u0627 \u0628\u0647 \u0645\u062A\u0646 \u0627\u0632 \u0637\u0631\u06CC\u0642 Groq Whisper.");
      err.status = response.status;
      throw err;
    }
    const data = await response.json();
    return {
      text: (data.text || "").trim(),
      segments: data.segments,
      source: "groq_whisper"
    };
  }
};

// server/lib/ai/index.ts
var sttInstance = null;
var examinerInstance = null;
function createSTTProvider(providerName = config.sttProvider) {
  switch (providerName) {
    case "groq_whisper":
      return new GroqWhisperProvider();
    case "gemini_audio":
    default:
      return new GeminiAudioProvider();
  }
}
function getSTTProvider() {
  if (!sttInstance) {
    sttInstance = createSTTProvider(config.sttProvider);
  }
  return sttInstance;
}
function getExaminerProvider() {
  if (!examinerInstance) {
    examinerInstance = new GeminiExaminerProvider();
  }
  return examinerInstance;
}

// server/lib/audio/normalize.ts
var ALLOWED_BASE_MIMES = /* @__PURE__ */ new Set([
  ...ALLOWED_AUDIO_MIME_TYPES.map((m) => m.split(";")[0].trim().toLowerCase()),
  "audio/mp3",
  "audio/m4a",
  "audio/x-m4a",
  "audio/aac",
  "audio/wav",
  "audio/x-wav"
]);
function createAudioError(message, status) {
  const err = new Error(message);
  err.status = status;
  return err;
}
function normalizeMime3(rawMime) {
  const base = (rawMime || "").split(";")[0].trim().toLowerCase();
  if (base === "audio/x-wav") return "audio/wav";
  if (base === "audio/x-m4a" || base === "audio/m4a") return "audio/mp4";
  if (base === "audio/mp3") return "audio/mpeg";
  return base;
}
function hasValidAudioSignature(buf) {
  if (buf.length < 12) return false;
  const b0 = buf[0];
  const b1 = buf[1];
  const b2 = buf[2];
  const b3 = buf[3];
  if (b0 === 82 && b1 === 73 && b2 === 70 && b3 === 70 && buf[8] === 87 && buf[9] === 65 && buf[10] === 86 && buf[11] === 69) {
    return true;
  }
  if (b0 === 26 && b1 === 69 && b2 === 223 && b3 === 163) {
    return true;
  }
  if (b0 === 79 && b1 === 103 && b2 === 103 && b3 === 83) {
    return true;
  }
  if (buf[4] === 102 && buf[5] === 116 && buf[6] === 121 && buf[7] === 112) {
    return true;
  }
  if (b0 === 73 && b1 === 68 && b2 === 51 || b0 === 255 && (b1 & 224) === 224) {
    return true;
  }
  if (b0 === 102 && b1 === 76 && b2 === 97 && b3 === 67) {
    return true;
  }
  return false;
}
function estimateWavDurationSeconds(buf) {
  if (buf.length >= 44 && buf[0] === 82 && buf[1] === 73 && buf[2] === 70 && buf[3] === 70 && buf[8] === 87 && buf[9] === 65 && buf[10] === 86 && buf[11] === 69) {
    const byteRate = buf.readUInt32LE(28);
    if (byteRate > 0) {
      return Math.round((buf.length - 44) / byteRate * 10) / 10;
    }
  }
  return 0;
}
async function normalizeAudioBuffer(inputBuffer, mimeType) {
  if (!inputBuffer || inputBuffer.length === 0) {
    throw createAudioError("\u0641\u0627\u06CC\u0644 \u0635\u0648\u062A\u06CC \u062E\u0627\u0644\u06CC \u0627\u0633\u062A. \u0644\u0637\u0641\u0627\u064B \u062F\u0648\u0628\u0627\u0631\u0647 \u0636\u0628\u0637 \u06A9\u0646\u06CC\u062F.", 400);
  }
  if (inputBuffer.length > MAX_AUDIO_SIZE_BYTES) {
    throw createAudioError("\u062D\u062C\u0645 \u0641\u0627\u06CC\u0644 \u0635\u0648\u062A\u06CC \u0646\u0628\u0627\u06CC\u062F \u0628\u06CC\u0634\u062A\u0631 \u0627\u0632 \u06F1\u06F0 \u0645\u06AF\u0627\u0628\u0627\u06CC\u062A \u0628\u0627\u0634\u062F.", 413);
  }
  const baseRaw = (mimeType || "").split(";")[0].trim().toLowerCase();
  if (!ALLOWED_BASE_MIMES.has(baseRaw)) {
    throw createAudioError(
      "\u0641\u0631\u0645\u062A \u0641\u0627\u06CC\u0644 \u0635\u0648\u062A\u06CC \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u0646\u0645\u06CC\u200C\u0634\u0648\u062F. \u0644\u0637\u0641\u0627\u064B \u0628\u0627 \u0641\u0631\u0645\u062A MP4\u060C WebM\u060C OGG \u06CC\u0627 WAV \u0636\u0628\u0637 \u06A9\u0646\u06CC\u062F.",
      400
    );
  }
  if (!hasValidAudioSignature(inputBuffer)) {
    throw createAudioError("\u0645\u062D\u062A\u0648\u0627\u06CC \u0641\u0627\u06CC\u0644 \u0635\u0648\u062A\u06CC \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A. \u0644\u0637\u0641\u0627\u064B \u062F\u0648\u0628\u0627\u0631\u0647 \u0636\u0628\u0637 \u06A9\u0646\u06CC\u062F.", 400);
  }
  const cleanMime = normalizeMime3(mimeType);
  return {
    buffer: inputBuffer,
    mimeType: cleanMime,
    durationSec: estimateWavDurationSeconds(inputBuffer)
  };
}

// server/middleware/upload.ts
import multer from "multer";
var upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_AUDIO_SIZE_BYTES
  },
  fileFilter: (_req, file, cb) => {
    const cleanMime = (file.mimetype || "").split(";")[0].trim().toLowerCase();
    const explicitSafeMimes = /* @__PURE__ */ new Set([
      ...ALLOWED_AUDIO_MIME_TYPES.map((m) => m.split(";")[0].trim().toLowerCase()),
      "audio/mp3",
      "audio/m4a",
      "audio/x-m4a",
      "audio/aac",
      "audio/x-wav",
      "audio/wav"
    ]);
    if (!explicitSafeMimes.has(cleanMime)) {
      cb(new Error("\u0641\u0631\u0645\u062A \u0641\u0627\u06CC\u0644 \u0635\u0648\u062A\u06CC \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u0646\u0645\u06CC\u200C\u0634\u0648\u062F. \u0644\u0637\u0641\u0627\u064B \u0628\u0627 \u0641\u0631\u0645\u062A MP4\u060C WebM \u06CC\u0627 OGG \u0636\u0628\u0637 \u06A9\u0646\u06CC\u062F."));
      return;
    }
    cb(null, true);
  }
});
function handleSingleAudioUpload(req, res, next) {
  upload.single("audio")(req, res, (err) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
      res.status(413).json({
        error: "\u062D\u062C\u0645 \u0641\u0627\u06CC\u0644 \u0635\u0648\u062A\u06CC \u0646\u0628\u0627\u06CC\u062F \u0628\u06CC\u0634\u062A\u0631 \u0627\u0632 \u06F1\u06F0 \u0645\u06AF\u0627\u0628\u0627\u06CC\u062A \u0628\u0627\u0634\u062F."
      });
      return;
    }
    const message = err instanceof Error ? err.message : "\u062E\u0637\u0627 \u062F\u0631 \u062F\u0631\u06CC\u0627\u0641\u062A \u0641\u0627\u06CC\u0644 \u0635\u0648\u062A\u06CC.";
    res.status(400).json({ error: message });
  });
}

// server/routes/ai.ts
var aiRouter = Router4();
var sessionAudioCache = /* @__PURE__ */ new Map();
var CACHE_TTL_MS = 30 * 60 * 1e3;
var MAX_CLIPS_PER_SESSION = 8;
var MAX_BYTES_PER_SESSION = 20 * 1024 * 1024;
var ttsCache = /* @__PURE__ */ new Map();
var MAX_TTS_CACHE_ITEMS = 40;
function pruneAudioCache() {
  const now = Date.now();
  for (const [key, item] of sessionAudioCache.entries()) {
    if (now - item.updatedAt > CACHE_TTL_MS) {
      sessionAudioCache.delete(key);
    }
  }
}
function appendSessionClip(key, clip) {
  pruneAudioCache();
  const existing = sessionAudioCache.get(key);
  const clips = existing ? [...existing.clips, clip] : [clip];
  while (clips.length > MAX_CLIPS_PER_SESSION) {
    clips.shift();
  }
  while (clips.length > 1 && clips.reduce((sum, c) => sum + c.buffer.length, 0) > MAX_BYTES_PER_SESSION) {
    clips.shift();
  }
  sessionAudioCache.set(key, { clips, updatedAt: Date.now() });
}
function isTransientUpstreamError(err) {
  const status = err?.status || err?.statusCode || 0;
  return status === 429 || status >= 500;
}
function extractApiError(err, fallbackFa) {
  const statusRaw = err?.status || err?.statusCode || 500;
  const rawMessage = err instanceof Error ? err.message : "";
  if (statusRaw === 401 || statusRaw === 403 || rawMessage.includes("API_KEY_INVALID")) {
    return {
      status: 502,
      message: "\u062F\u0633\u062A\u0631\u0633\u06CC \u0628\u0647 \u0633\u0631\u0648\u06CC\u0633 \u0647\u0648\u0634 \u0645\u0635\u0646\u0648\u0639\u06CC \u0628\u0631\u0642\u0631\u0627\u0631 \u0646\u06CC\u0633\u062A. \u0644\u0637\u0641\u0627\u064B \u06A9\u0644\u06CC\u062F API \u0631\u0627 \u062F\u0631 \u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u0628\u0631\u0631\u0633\u06CC \u06A9\u0646\u06CC\u062F."
    };
  }
  if (statusRaw === 429 || rawMessage.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      message: "\u0633\u0647\u0645\u06CC\u0647 \u062F\u0631\u062E\u0648\u0627\u0633\u062A \u0633\u0631\u0648\u06CC\u0633 \u0647\u0648\u0634 \u0645\u0635\u0646\u0648\u0639\u06CC \u0645\u0648\u0642\u062A\u0627\u064B \u067E\u0631 \u0634\u062F\u0647 \u0627\u0633\u062A. \u06A9\u0645\u06CC \u0628\u0639\u062F \u062F\u0648\u0628\u0627\u0631\u0647 \u062A\u0644\u0627\u0634 \u06A9\u0646\u06CC\u062F."
    };
  }
  if (statusRaw === 503) {
    return { status: 503, message: rawMessage || fallbackFa };
  }
  return {
    status: statusRaw >= 400 && statusRaw < 600 ? statusRaw : 500,
    message: rawMessage && /[\u0600-\u06FF]/.test(rawMessage) ? rawMessage : fallbackFa
  };
}
aiRouter.use(requireAuth);
aiRouter.post("/tts", rateLimitAi(30), async (req, res) => {
  const parsed = z2.object({
    text: z2.string().trim().min(1).max(600),
    lang: z2.enum(["en-GB", "en-US"]).default("en-GB")
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "\u0645\u062A\u0646 \u067E\u062E\u0634 \u0635\u0648\u062A\u06CC \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
    return;
  }
  const cacheKey = `${parsed.data.lang}:${parsed.data.text}`;
  const cached = ttsCache.get(cacheKey);
  if (cached) {
    res.json({ audioBase64: cached, mimeType: "audio/wav" });
    return;
  }
  try {
    ensureGeminiKey();
    const interaction = await audioAi.interactions.create({
      model: config.geminiTtsModel,
      input: [
        {
          type: "text",
          text: parsed.data.text,
          annotations: [
            {
              type: "speech_metadata",
              style: "Calm, clear, polite IELTS speaking examiner voice"
            }
          ]
        }
      ],
      response_format: { type: "audio" },
      generation_config: {
        speech_config: [
          {
            language: parsed.data.lang,
            voice: "Kore"
          }
        ]
      },
      store: false
    });
    const data = interaction.output_audio?.data;
    if (!data) {
      res.status(502).json({ error: "\u062A\u0648\u0644\u06CC\u062F \u0635\u062F\u0627\u06CC \u0622\u0632\u0645\u0648\u0646\u200C\u06AF\u06CC\u0631\u0646\u062F\u0647 \u0646\u0627\u0645\u0648\u0641\u0642 \u0628\u0648\u062F." });
      return;
    }
    if (ttsCache.size >= MAX_TTS_CACHE_ITEMS) {
      const oldestKey = ttsCache.keys().next().value;
      if (oldestKey) ttsCache.delete(oldestKey);
    }
    ttsCache.set(cacheKey, data);
    res.json({ audioBase64: data, mimeType: "audio/wav" });
  } catch (err) {
    const { status, message } = extractApiError(err, "\u067E\u062E\u0634 \u0635\u0648\u062A\u06CC \u0627\u0628\u0631\u06CC \u062F\u0631 \u062F\u0633\u062A\u0631\u0633 \u0646\u06CC\u0633\u062A.");
    res.status(status).json({ error: message });
  }
});
aiRouter.post("/transcribe", rateLimitAi(20), handleSingleAudioUpload, async (req, res) => {
  if (!req.file?.buffer?.length) {
    res.status(400).json({ error: "\u0641\u0627\u06CC\u0644 \u0635\u0648\u062A\u06CC \u0627\u0631\u0633\u0627\u0644 \u0646\u0634\u062F\u0647 \u0627\u0633\u062A." });
    return;
  }
  try {
    const validated = await normalizeAudioBuffer(
      req.file.buffer,
      req.file.mimetype || "audio/webm"
    );
    const stt = getSTTProvider();
    const result = await stt.transcribe(validated.buffer, validated.mimeType, "en");
    res.json({
      text: result.text,
      segments: result.segments,
      source: result.source,
      durationSec: validated.durationSec
    });
  } catch (err) {
    const { status, message } = extractApiError(err, "\u062A\u0628\u062F\u06CC\u0644 \u0635\u062F\u0627 \u0628\u0647 \u0645\u062A\u0646 \u0627\u0646\u062C\u0627\u0645 \u0646\u0634\u062F. \u0644\u0637\u0641\u0627\u064B \u062F\u0648\u0628\u0627\u0631\u0647 \u062A\u0644\u0627\u0634 \u06A9\u0646\u06CC\u062F.");
    res.status(status).json({ error: message });
  }
});
aiRouter.post("/examiner/turn", rateLimitAi(18), handleSingleAudioUpload, async (req, res) => {
  const bodySchema = z2.object({
    sessionId: z2.string().min(1),
    manualTranscript: z2.string().max(4e3).optional(),
    sttSource: z2.enum(["gemini_audio", "groq_whisper", "web_speech_demo"]).optional()
  });
  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "\u0627\u0637\u0644\u0627\u0639\u0627\u062A \u0646\u0648\u0628\u062A \u0645\u06A9\u0627\u0644\u0645\u0647 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
    return;
  }
  const session = db.getSessionById(parsed.data.sessionId);
  if (!session || session.userId !== req.user.id) {
    res.status(404).json({ error: "\u062C\u0644\u0633\u0647 \u062A\u0645\u0631\u06CC\u0646 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
    return;
  }
  if (!session.quotaCharged) {
    const limits = getSessionLimitForUser(req.user.id);
    if (limits.plan === "free") {
      const usage = getUsageCounter(req.user.id);
      if (usage.sessionsUsed >= FREE_WEEKLY_SESSION_LIMIT) {
        res.status(403).json({
          error: "\u0633\u0647\u0645\u06CC\u0647 \u06F3 \u062C\u0644\u0633\u0647 \u0647\u0641\u062A\u06AF\u06CC \u0637\u0631\u062D \u0631\u0627\u06CC\u06AF\u0627\u0646 \u0634\u0645\u0627 \u062A\u0645\u0627\u0645 \u0634\u062F\u0647 \u0627\u0633\u062A. \u0628\u0631\u0627\u06CC \u0627\u062F\u0627\u0645\u0647 \u0637\u0631\u062D \u062E\u0648\u062F \u0631\u0627 \u0627\u0631\u062A\u0642\u0627 \u062F\u0647\u06CC\u062F.",
          code: "QUOTA_EXCEEDED"
        });
        return;
      }
    } else {
      const monthlyUsed = getMonthlySessionsUsed(req.user.id);
      const cap = limits.monthlyLimit ?? PRO_MONTHLY_FAIR_USE_LIMIT;
      if (monthlyUsed >= cap) {
        const capLabel = limits.plan === "exam_sprint" ? `${EXAM_SPRINT_SESSION_LIMIT} \u062C\u0644\u0633\u0647 \u062F\u0631 \u06F1\u06F4 \u0631\u0648\u0632` : `${PRO_MONTHLY_FAIR_USE_LIMIT} \u062C\u0644\u0633\u0647 \u062F\u0631 \u0645\u0627\u0647`;
        res.status(403).json({
          error: `\u0633\u0642\u0641 \u0645\u0635\u0631\u0641 \u0645\u0646\u0635\u0641\u0627\u0646\u0647 (${capLabel}) \u062A\u06A9\u0645\u06CC\u0644 \u0634\u062F\u0647 \u0627\u0633\u062A.`,
          code: "FAIR_USE_LIMIT"
        });
        return;
      }
    }
  }
  const currentTurn = session.turns[session.turns.length - 1];
  if (!currentTurn) {
    res.status(400).json({ error: "\u0633\u0648\u0627\u0644 \u0641\u0639\u0644\u06CC \u062F\u0631 \u0627\u06CC\u0646 \u062C\u0644\u0633\u0647 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
    return;
  }
  const cacheKey = `${req.user.id}:${session.id}`;
  let userTranscript = (parsed.data.manualTranscript || "").trim();
  let sttSource = parsed.data.sttSource || null;
  let audioForExaminer = null;
  let validatedAudio = null;
  let turnHasAudio = false;
  if (req.file?.buffer?.length) {
    try {
      validatedAudio = await normalizeAudioBuffer(
        req.file.buffer,
        req.file.mimetype || "audio/webm"
      );
    } catch (err) {
      const { status, message } = extractApiError(
        err,
        "\u067E\u0631\u062F\u0627\u0632\u0634 \u0641\u0627\u06CC\u0644 \u0635\u0648\u062A\u06CC \u0627\u0646\u062C\u0627\u0645 \u0646\u0634\u062F. \u0644\u0637\u0641\u0627\u064B \u062F\u0648\u0628\u0627\u0631\u0647 \u0636\u0628\u0637 \u06A9\u0646\u06CC\u062F."
      );
      res.status(status).json({ error: message });
      return;
    }
    if (config.sttProvider === "groq_whisper" && !userTranscript) {
      try {
        const stt = getSTTProvider();
        const sttRes = await stt.transcribe(validatedAudio.buffer, validatedAudio.mimeType, "en");
        userTranscript = sttRes.text;
        sttSource = "groq_whisper";
        turnHasAudio = false;
      } catch (err) {
        const { status, message } = extractApiError(
          err,
          "\u062A\u0628\u062F\u06CC\u0644 \u0635\u062F\u0627 \u0628\u0647 \u0645\u062A\u0646 \u0628\u0627 \u0633\u0631\u0648\u06CC\u0633 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646 \u0627\u0646\u062C\u0627\u0645 \u0646\u0634\u062F. \u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u06CC\u062F \u0627\u0632 \u062D\u0627\u0644\u062A \u0645\u062A\u0646\u06CC \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u06A9\u0646\u06CC\u062F."
        );
        res.status(status).json({ error: message });
        return;
      }
    } else {
      audioForExaminer = { buffer: validatedAudio.buffer, mimeType: validatedAudio.mimeType };
      sttSource = "gemini_audio";
      turnHasAudio = true;
    }
  } else if (userTranscript) {
    sttSource = sttSource || "web_speech_demo";
    turnHasAudio = false;
  }
  if (!userTranscript && !audioForExaminer) {
    res.status(400).json({ error: "\u0644\u0637\u0641\u0627\u064B \u067E\u0627\u0633\u062E \u0635\u0648\u062A\u06CC \u062E\u0648\u062F \u0631\u0627 \u0636\u0628\u0637 \u06A9\u0646\u06CC\u062F \u06CC\u0627 \u0645\u062A\u0646 \u067E\u0627\u0633\u062E \u0631\u0627 \u0648\u0627\u0631\u062F \u0646\u0645\u0627\u06CC\u06CC\u062F." });
    return;
  }
  const history = session.turns.slice(0, -1).filter((t) => t.userTranscript).map((t) => ({ question: t.question, userTranscript: t.userTranscript }));
  const examiner = getExaminerProvider();
  try {
    let output;
    try {
      output = await examiner.generateTurn({
        part: session.part,
        targetBand: req.user.targetBand,
        topicLabelFa: session.topicLabelFa,
        history,
        currentQuestion: currentTurn.question,
        userTranscript,
        userAudio: audioForExaminer
      });
      if (turnHasAudio && validatedAudio) {
        appendSessionClip(cacheKey, validatedAudio);
      }
    } catch (primaryErr) {
      if (audioForExaminer && validatedAudio && config.groqApiKey && isTransientUpstreamError(primaryErr)) {
        const groq = new GroqWhisperProvider();
        const sttRes = await groq.transcribe(validatedAudio.buffer, validatedAudio.mimeType, "en");
        userTranscript = sttRes.text;
        sttSource = "groq_whisper";
        turnHasAudio = false;
        audioForExaminer = null;
        output = await examiner.generateTurn({
          part: session.part,
          targetBand: req.user.targetBand,
          topicLabelFa: session.topicLabelFa,
          history,
          currentQuestion: currentTurn.question,
          userTranscript,
          userAudio: null
        });
      } else {
        throw primaryErr;
      }
    }
    const finalTranscript = (output.transcript || userTranscript || "").trim();
    if (!finalTranscript && turnHasAudio) {
      res.status(400).json({
        error: "\u0635\u062F\u0627\u06CC \u0648\u0627\u0636\u062D\u06CC \u062F\u0631 \u0641\u0627\u06CC\u0644 \u0636\u0628\u0637\u200C\u0634\u062F\u0647 \u0634\u0646\u06CC\u062F\u0647 \u0646\u0634\u062F. \u0644\u0637\u0641\u0627\u064B \u0646\u0632\u062F\u06CC\u06A9\u200C\u062A\u0631 \u0628\u0647 \u0645\u06CC\u06A9\u0631\u0648\u0641\u0648\u0646 \u0635\u062D\u0628\u062A \u06A9\u0646\u06CC\u062F \u0648 \u062F\u0648\u0628\u0627\u0631\u0647 \u0636\u0628\u0637 \u06A9\u0646\u06CC\u062F."
      });
      return;
    }
    if (db.markSessionQuotaCharged(session.id)) {
      db.incrementSessionsCount(req.user.id);
    }
    const nextText = output.shouldEnd ? "" : `${output.acknowledgement} ${output.nextQuestion}`.trim();
    const updated = db.recordTurnAnswer({
      sessionId: session.id,
      userTranscript: finalTranscript,
      hasAudio: turnHasAudio,
      audioRetained: false,
      sttSource,
      nextExaminerQuestion: nextText || null
    });
    res.json({
      session: updated,
      transcript: finalTranscript,
      sttSource,
      audioAvailable: turnHasAudio,
      examiner: {
        acknowledgement: output.acknowledgement,
        nextQuestion: output.nextQuestion,
        shouldEnd: output.shouldEnd
      }
    });
  } catch (err) {
    const { status, message } = extractApiError(
      err,
      "\u0627\u0631\u062A\u0628\u0627\u0637 \u0628\u0627 \u0622\u0632\u0645\u0648\u0646\u200C\u06AF\u06CC\u0631\u0646\u062F\u0647 \u0647\u0648\u0634 \u0645\u0635\u0646\u0648\u0639\u06CC \u0628\u0631\u0642\u0631\u0627\u0631 \u0646\u0634\u062F. \u0644\u0637\u0641\u0627\u064B \u062F\u0648\u0628\u0627\u0631\u0647 \u062A\u0644\u0627\u0634 \u06A9\u0646\u06CC\u062F."
    );
    res.status(status).json({ error: message });
  }
});
aiRouter.post("/examiner/evaluate", rateLimitAi(10), async (req, res) => {
  const schema = z2.object({
    sessionId: z2.string().min(1)
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "\u0634\u0646\u0627\u0633\u0647 \u062C\u0644\u0633\u0647 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
    return;
  }
  const session = db.getSessionById(parsed.data.sessionId);
  if (!session || session.userId !== req.user.id) {
    res.status(404).json({ error: "\u062C\u0644\u0633\u0647 \u062A\u0645\u0631\u06CC\u0646 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
    return;
  }
  if (session.status === "completed" && session.evaluation) {
    const masked = maskSessionForViewer(session, isUserPro(req.user.id));
    res.json({ session: masked, evaluation: masked.evaluation });
    return;
  }
  const answeredTurns = session.turns.filter((t) => t.userTranscript.trim().length > 0);
  if (answeredTurns.length === 0) {
    res.status(400).json({ error: "\u0628\u0631\u0627\u06CC \u0627\u0631\u0632\u06CC\u0627\u0628\u06CC \u0628\u0627\u06CC\u062F \u062D\u062F\u0627\u0642\u0644 \u0628\u0647 \u06CC\u06A9 \u0633\u0648\u0627\u0644 \u067E\u0627\u0633\u062E \u062F\u0627\u062F\u0647 \u0628\u0627\u0634\u06CC\u062F." });
    return;
  }
  const cacheKey = `${req.user.id}:${session.id}`;
  const bucket = sessionAudioCache.get(cacheKey);
  const audioClips = bucket?.clips ?? [];
  const hasGeminiAudioTurn = answeredTurns.some(
    (t) => t.hasAudio && t.sttSource === "gemini_audio"
  );
  const audioAvailable = hasGeminiAudioTurn && audioClips.length > 0;
  try {
    const examiner = getExaminerProvider();
    const evaluation = await examiner.evaluateSession({
      part: session.part,
      targetBand: req.user.targetBand,
      topicLabelFa: session.topicLabelFa,
      history: answeredTurns.map((t) => ({
        question: t.question,
        userTranscript: t.userTranscript
      })),
      hasAudio: audioAvailable,
      audioClips: audioAvailable ? audioClips : []
    });
    const updated = db.completeSession(session.id, evaluation);
    sessionAudioCache.delete(cacheKey);
    const masked = updated ? maskSessionForViewer(updated, isUserPro(req.user.id)) : null;
    res.json({ session: masked, evaluation: masked?.evaluation ?? null });
  } catch (err) {
    const { status, message } = extractApiError(
      err,
      "\u062A\u0648\u0644\u06CC\u062F \u06AF\u0632\u0627\u0631\u0634 \u0627\u0631\u0632\u06CC\u0627\u0628\u06CC \u0628\u0627 \u062E\u0637\u0627 \u0645\u0648\u0627\u062C\u0647 \u0634\u062F. \u0644\u0637\u0641\u0627\u064B \u062F\u0648\u0628\u0627\u0631\u0647 \u062A\u0644\u0627\u0634 \u06A9\u0646\u06CC\u062F."
    );
    res.status(status).json({ error: message });
  }
});

// server/routes/dashboard.ts
import { Router as Router5 } from "express";
var dashboardRouter = Router5();
dashboardRouter.use(requireAuth);
function calculateStreakDays(completedDates) {
  if (completedDates.length === 0) return 0;
  const uniqueDays = Array.from(
    new Set(completedDates.map((iso) => getTehranDateKey(new Date(iso))))
  ).sort((a, b) => a > b ? -1 : 1);
  const today = getTehranDateKey(/* @__PURE__ */ new Date());
  const yesterday = getTehranDateKey(new Date(Date.now() - 24 * 60 * 60 * 1e3));
  if (uniqueDays[0] !== today && uniqueDays[0] !== yesterday) {
    return 0;
  }
  let streak = 1;
  for (let i = 1; i < uniqueDays.length; i++) {
    const prev = (/* @__PURE__ */ new Date(`${uniqueDays[i - 1]}T00:00:00Z`)).getTime();
    const curr = (/* @__PURE__ */ new Date(`${uniqueDays[i]}T00:00:00Z`)).getTime();
    const diffDays = Math.round((prev - curr) / (24 * 60 * 60 * 1e3));
    if (diffDays === 1) {
      streak += 1;
    } else {
      break;
    }
  }
  return streak;
}
dashboardRouter.get("/", (req, res) => {
  const userId = req.user.id;
  const limits = getSessionLimitForUser(userId);
  const pro = limits.plan !== "free";
  const sessions = db.listUserSessions(userId);
  const completed = sessions.filter((s) => s.status === "completed" && s.overallBand !== null);
  const monthlySessionsUsed = getMonthlySessionsUsed(userId);
  const avgBand = completed.length > 0 ? Math.round(
    completed.reduce((sum, s) => sum + (s.overallBand || 0), 0) / completed.length * 2
  ) / 2 : null;
  const streakDays = calculateStreakDays(completed.map((s) => s.finishedAt || s.startedAt));
  if (!pro) {
    res.json({
      isPro: false,
      historyLocked: true,
      firstCompletedSessionId: req.user.firstCompletedSessionId ?? null,
      activeSessions: sessions.filter((s) => s.status === "active").slice(0, 3).map((s) => ({
        id: s.id,
        part: s.part,
        topicLabelFa: s.topicLabelFa,
        startedAt: s.startedAt
      })),
      monthlySessionsUsed,
      monthlyFairUseLimit: null,
      summary: {
        streakDays,
        totalCompleted: completed.length,
        averageEstimatedBand: avgBand,
        targetBand: req.user.targetBand
      },
      bandTrend: [],
      errorCounts: {
        grammar: 0,
        vocabulary: 0,
        fluency: 0,
        pronunciation: 0
      },
      recentErrors: [],
      practicePlans: [],
      history: []
    });
    return;
  }
  const errors = db.listUserErrors(userId);
  const plans = db.listUserPlans(userId);
  const bandTrend = [...completed].reverse().slice(-12).map((s) => ({
    sessionId: s.id,
    date: s.finishedAt || s.startedAt,
    band: s.overallBand,
    part: s.part,
    topicLabelFa: s.topicLabelFa
  }));
  const errorCounts = {
    grammar: 0,
    vocabulary: 0,
    fluency: 0,
    pronunciation: 0
  };
  for (const err of errors) {
    errorCounts[err.type] = (errorCounts[err.type] || 0) + 1;
  }
  res.json({
    isPro: true,
    historyLocked: false,
    firstCompletedSessionId: req.user.firstCompletedSessionId ?? null,
    activeSessions: sessions.filter((s) => s.status === "active").slice(0, 5).map((s) => ({
      id: s.id,
      part: s.part,
      topicLabelFa: s.topicLabelFa,
      startedAt: s.startedAt
    })),
    monthlySessionsUsed,
    monthlyFairUseLimit: limits.monthlyLimit,
    summary: {
      streakDays,
      totalCompleted: completed.length,
      averageEstimatedBand: avgBand,
      targetBand: req.user.targetBand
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
      reportTier: s.reportTier
    }))
  });
});
dashboardRouter.post("/plans/:id/toggle", (req, res) => {
  const updated = db.togglePlanCompleted(req.user.id, req.params.id);
  if (!updated) {
    res.status(404).json({ error: "\u0628\u0631\u0646\u0627\u0645\u0647 \u062A\u0645\u0631\u06CC\u0646 \u0645\u0648\u0631\u062F \u0646\u0638\u0631 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
    return;
  }
  res.json({ plan: updated });
});

// server/routes/billing.ts
import crypto6 from "node:crypto";
import { Router as Router6 } from "express";
import { z as z3 } from "zod";

// server/lib/payments/adminManualAdapter.ts
var AdminManualAdapter = class {
  constructor() {
    this.id = "admin_manual";
  }
  canActivate(userRole) {
    return config.nodeEnv !== "production" || userRole === "admin";
  }
  activate(userId, planId) {
    const plan = PRICING_PLANS.find((p) => p.id === planId);
    if (!plan || plan.id === "free") {
      throw new Error("\u0637\u0631\u062D \u0627\u0646\u062A\u062E\u0627\u0628\u06CC \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A.");
    }
    const subscription = db.activateManualSubscription(userId, planId, plan.durationDays);
    return { plan, subscription };
  }
};

// server/lib/payments/bazaarIabAdapter.ts
import crypto3 from "node:crypto";
var BAZAAR_TOKEN_URL = "https://pardakht.cafebazaar.ir/devapi/v2/auth/token/";
var BAZAAR_VALIDATE_BASE = "https://pardakht.cafebazaar.ir/devapi/v2/api/validate";
var REQUEST_TIMEOUT_MS = 1e4;
var cachedAccessToken = null;
var cachedAccessTokenExpiresAt = 0;
function resetBazaarTokenCache() {
  cachedAccessToken = null;
  cachedAccessTokenExpiresAt = 0;
}
var BazaarIabAdapter = class {
  constructor() {
    this.id = "bazaar_iab";
  }
  get hasOAuthRefresh() {
    return Boolean(
      config.bazaarClientId && config.bazaarClientSecret && config.bazaarRefreshToken
    );
  }
  get isConfigured() {
    return Boolean(config.bazaarPackageName && (this.hasOAuthRefresh || config.bazaarAccessToken));
  }
  async getAccessToken() {
    if (cachedAccessToken && Date.now() < cachedAccessTokenExpiresAt - 6e4) {
      return cachedAccessToken;
    }
    if (this.hasOAuthRefresh) {
      const body = new URLSearchParams({
        grant_type: "refresh_token",
        client_id: config.bazaarClientId,
        client_secret: config.bazaarClientSecret,
        refresh_token: config.bazaarRefreshToken
      });
      const res = await fetch(BAZAAR_TOKEN_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: body.toString(),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (!data.access_token) return null;
      cachedAccessToken = data.access_token;
      const ttlMs = typeof data.expires_in === "number" && data.expires_in > 0 ? data.expires_in * 1e3 : 36e5;
      cachedAccessTokenExpiresAt = Date.now() + ttlMs;
      return cachedAccessToken;
    }
    return config.bazaarAccessToken || null;
  }
  async requestPayment(input) {
    const token = `BZ-PENDING-${crypto3.randomBytes(6).toString("hex").toUpperCase()}`;
    return {
      authority: token,
      paymentUrl: "",
      mode: "bazaar_iab_stub",
      messageFa: this.isConfigured ? `\u0634\u0646\u0627\u0633\u0647 \u0645\u062D\u0635\u0648\u0644 ${input.plan} \u0628\u0631\u0627\u06CC \u062E\u0631\u06CC\u062F \u062F\u0631\u0648\u0646\u200C\u0628\u0631\u0646\u0627\u0645\u0647\u200C\u0627\u06CC \u06A9\u0627\u0641\u0647\u200C\u0628\u0627\u0632\u0627\u0631 \u0622\u0645\u0627\u062F\u0647 \u0627\u0633\u062A. \u067E\u0631\u062F\u0627\u062E\u062A \u0627\u0632 \u0637\u0631\u06CC\u0642 \u0627\u067E\u0644\u06CC\u06A9\u06CC\u0634\u0646 \u0627\u0646\u062F\u0631\u0648\u06CC\u062F \u06A9\u0627\u0641\u0647\u200C\u0628\u0627\u0632\u0627\u0631 \u0627\u0646\u062C\u0627\u0645 \u0645\u06CC\u200C\u0634\u0648\u062F.` : "\u067E\u0631\u062F\u0627\u062E\u062A \u062F\u0631\u0648\u0646\u200C\u0628\u0631\u0646\u0627\u0645\u0647\u200C\u0627\u06CC \u06A9\u0627\u0641\u0647\u200C\u0628\u0627\u0632\u0627\u0631 \u0648\u06CC\u0698\u0647 \u0646\u0633\u062E\u0647 \u0627\u0646\u062F\u0631\u0648\u06CC\u062F (APK) \u0627\u0633\u062A. \u067E\u0633 \u0627\u0632 \u062A\u0646\u0638\u06CC\u0645 \u0645\u062A\u063A\u06CC\u0631\u0647\u0627\u06CC OAuth2 \u06A9\u0627\u0641\u0647\u200C\u0628\u0627\u0632\u0627\u0631 \u0631\u0648\u06CC \u0633\u0631\u0648\u0631 \u0641\u0639\u0627\u0644 \u062E\u0648\u0627\u0647\u062F \u0634\u062F."
    };
  }
  async verifyPayment(input) {
    if (input.status !== "OK") {
      return {
        verified: false,
        refId: null,
        messageFa: "\u062E\u0631\u06CC\u062F \u062F\u0631\u0648\u0646\u200C\u0628\u0631\u0646\u0627\u0645\u0647\u200C\u0627\u06CC \u06A9\u0627\u0641\u0647\u200C\u0628\u0627\u0632\u0627\u0631 \u0644\u063A\u0648 \u0634\u062F."
      };
    }
    if (!this.isConfigured || !input.productId) {
      return {
        verified: false,
        refId: null,
        messageFa: "\u062A\u0627\u06CC\u06CC\u062F \u062E\u0631\u06CC\u062F \u06A9\u0627\u0641\u0647\u200C\u0628\u0627\u0632\u0627\u0631 \u0646\u06CC\u0627\u0632\u0645\u0646\u062F \u062A\u0646\u0638\u06CC\u0645 BAZAAR_PACKAGE_NAME \u0648 \u0627\u0637\u0644\u0627\u0639\u0627\u062A OAuth2 \u06A9\u0627\u0641\u0647\u200C\u0628\u0627\u0632\u0627\u0631 \u0631\u0648\u06CC \u0633\u0631\u0648\u0631 \u0627\u0633\u062A."
      };
    }
    try {
      const accessToken = await this.getAccessToken();
      if (!accessToken) {
        return {
          verified: false,
          refId: null,
          messageFa: "\u062F\u0631\u06CC\u0627\u0641\u062A \u062A\u0648\u06A9\u0646 \u062A\u0627\u06CC\u06CC\u062F \u0627\u0632 \u0633\u0631\u0648\u0631 \u06A9\u0627\u0641\u0647\u200C\u0628\u0627\u0632\u0627\u0631 \u0646\u0627\u0645\u0648\u0641\u0642 \u0628\u0648\u062F."
        };
      }
      const url = `${BAZAAR_VALIDATE_BASE}/${encodeURIComponent(
        config.bazaarPackageName
      )}/inapp/${encodeURIComponent(input.productId)}/purchases/${encodeURIComponent(
        input.authority
      )}/`;
      const res = await fetch(url, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      });
      if (res.status === 401 && this.hasOAuthRefresh) {
        resetBazaarTokenCache();
      }
      if (!res.ok) {
        return {
          verified: false,
          refId: null,
          messageFa: "\u062A\u0648\u06A9\u0646 \u062E\u0631\u06CC\u062F \u062F\u0631 \u0633\u0631\u0648\u0631 \u06A9\u0627\u0641\u0647\u200C\u0628\u0627\u0632\u0627\u0631 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A \u06CC\u0627 \u0645\u0646\u0642\u0636\u06CC \u0634\u062F\u0647 \u0627\u0633\u062A."
        };
      }
      const data = await res.json();
      if (data.purchaseState !== 0) {
        return {
          verified: false,
          refId: null,
          messageFa: "\u0627\u06CC\u0646 \u062E\u0631\u06CC\u062F \u062F\u0631 \u06A9\u0627\u0641\u0647\u200C\u0628\u0627\u0632\u0627\u0631 \u0644\u063A\u0648 \u06CC\u0627 \u0628\u0627\u0632\u067E\u0631\u062F\u0627\u062E\u062A \u0634\u062F\u0647 \u0627\u0633\u062A."
        };
      }
      if (input.expectedDeveloperPayload && data.developerPayload && data.developerPayload !== input.expectedDeveloperPayload) {
        return {
          verified: false,
          refId: null,
          messageFa: "\u0627\u0637\u0644\u0627\u0639\u0627\u062A \u062A\u0627\u06CC\u06CC\u062F\u06CC\u0647 \u062E\u0631\u06CC\u062F \u0628\u0627 \u062D\u0633\u0627\u0628 \u06A9\u0627\u0631\u0628\u0631\u06CC \u0634\u0645\u0627 \u0645\u0637\u0627\u0628\u0642\u062A \u0646\u062F\u0627\u0631\u062F."
        };
      }
      return {
        verified: true,
        refId: `BZ-${input.authority.slice(0, 12)}`,
        consumptionState: data.consumptionState,
        developerPayload: data.developerPayload ?? null,
        messageFa: "\u062E\u0631\u06CC\u062F \u062F\u0631\u0648\u0646\u200C\u0628\u0631\u0646\u0627\u0645\u0647\u200C\u0627\u06CC \u06A9\u0627\u0641\u0647\u200C\u0628\u0627\u0632\u0627\u0631 \u0628\u0627 \u0645\u0648\u0641\u0642\u06CC\u062A \u062A\u0627\u06CC\u06CC\u062F \u0634\u062F."
      };
    } catch {
      return {
        verified: false,
        refId: null,
        messageFa: "\u0627\u0631\u062A\u0628\u0627\u0637 \u0628\u0627 \u0633\u0631\u0648\u0631 \u062A\u0627\u06CC\u06CC\u062F \u06A9\u0627\u0641\u0647\u200C\u0628\u0627\u0632\u0627\u0631 \u0628\u0631\u0642\u0631\u0627\u0631 \u0646\u0634\u062F."
      };
    }
  }
};

// server/lib/payments/myketIabAdapter.ts
import crypto4 from "node:crypto";
var MYKET_API_BASE = "https://developer.myket.ir/api/partners/applications";
var REQUEST_TIMEOUT_MS2 = 1e4;
var MyketIabAdapter = class {
  constructor() {
    this.id = "myket_iab";
  }
  get isConfigured() {
    return Boolean(config.myketPackageName && config.myketAccessToken);
  }
  async requestPayment(input) {
    const token = `MK-PENDING-${crypto4.randomBytes(6).toString("hex").toUpperCase()}`;
    return {
      authority: token,
      paymentUrl: "",
      mode: "myket_iab_stub",
      messageFa: this.isConfigured ? `\u0634\u0646\u0627\u0633\u0647 \u0645\u062D\u0635\u0648\u0644 ${input.plan} \u0628\u0631\u0627\u06CC \u062E\u0631\u06CC\u062F \u062F\u0631\u0648\u0646\u200C\u0628\u0631\u0646\u0627\u0645\u0647\u200C\u0627\u06CC \u0645\u0627\u06CC\u06A9\u062A \u0622\u0645\u0627\u062F\u0647 \u0627\u0633\u062A. \u067E\u0631\u062F\u0627\u062E\u062A \u0627\u0632 \u0637\u0631\u06CC\u0642 \u0627\u067E\u0644\u06CC\u06A9\u06CC\u0634\u0646 \u0627\u0646\u062F\u0631\u0648\u06CC\u062F \u0645\u0627\u06CC\u06A9\u062A \u0627\u0646\u062C\u0627\u0645 \u0645\u06CC\u200C\u0634\u0648\u062F.` : "\u067E\u0631\u062F\u0627\u062E\u062A \u062F\u0631\u0648\u0646\u200C\u0628\u0631\u0646\u0627\u0645\u0647\u200C\u0627\u06CC \u0645\u0627\u06CC\u06A9\u062A \u0648\u06CC\u0698\u0647 \u0646\u0633\u062E\u0647 \u0627\u0646\u062F\u0631\u0648\u06CC\u062F (APK) \u0627\u0633\u062A. \u067E\u0633 \u0627\u0632 \u062A\u0646\u0638\u06CC\u0645 MYKET_PACKAGE_NAME \u0648 MYKET_ACCESS_TOKEN \u0631\u0648\u06CC \u0633\u0631\u0648\u0631 \u0641\u0639\u0627\u0644 \u062E\u0648\u0627\u0647\u062F \u0634\u062F."
    };
  }
  async verifyPayment(input) {
    if (input.status !== "OK") {
      return {
        verified: false,
        refId: null,
        messageFa: "\u062E\u0631\u06CC\u062F \u062F\u0631\u0648\u0646\u200C\u0628\u0631\u0646\u0627\u0645\u0647\u200C\u0627\u06CC \u0645\u0627\u06CC\u06A9\u062A \u0644\u063A\u0648 \u0634\u062F."
      };
    }
    if (!this.isConfigured || !input.productId) {
      return {
        verified: false,
        refId: null,
        messageFa: "\u062A\u0627\u06CC\u06CC\u062F \u062E\u0631\u06CC\u062F \u0645\u0627\u06CC\u06A9\u062A \u0646\u06CC\u0627\u0632\u0645\u0646\u062F \u062A\u0646\u0638\u06CC\u0645 MYKET_PACKAGE_NAME \u0648 MYKET_ACCESS_TOKEN \u0631\u0648\u06CC \u0633\u0631\u0648\u0631 \u0627\u0633\u062A."
      };
    }
    try {
      const url = `${MYKET_API_BASE}/${encodeURIComponent(
        config.myketPackageName
      )}/purchases/products/${encodeURIComponent(input.productId)}/verify`;
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "X-Access-Token": config.myketAccessToken,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          tokenId: input.authority
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS2)
      });
      if (!res.ok) {
        return {
          verified: false,
          refId: null,
          messageFa: "\u062A\u0648\u06A9\u0646 \u062E\u0631\u06CC\u062F \u062F\u0631 \u0633\u0631\u0648\u0631 \u0645\u0627\u06CC\u06A9\u062A \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A \u06CC\u0627 \u0645\u0646\u0642\u0636\u06CC \u0634\u062F\u0647 \u0627\u0633\u062A."
        };
      }
      const data = await res.json();
      if (data.purchaseState !== 0) {
        return {
          verified: false,
          refId: null,
          messageFa: "\u0627\u06CC\u0646 \u062E\u0631\u06CC\u062F \u062F\u0631 \u0645\u0627\u06CC\u06A9\u062A \u0644\u063A\u0648 \u06CC\u0627 \u0646\u0627\u0645\u0648\u0641\u0642 \u0628\u0648\u062F\u0647 \u0627\u0633\u062A."
        };
      }
      if (input.expectedDeveloperPayload && data.developerPayload && data.developerPayload !== input.expectedDeveloperPayload) {
        return {
          verified: false,
          refId: null,
          messageFa: "\u0627\u0637\u0644\u0627\u0639\u0627\u062A \u062A\u0627\u06CC\u06CC\u062F\u06CC\u0647 \u062E\u0631\u06CC\u062F \u0628\u0627 \u062D\u0633\u0627\u0628 \u06A9\u0627\u0631\u0628\u0631\u06CC \u0634\u0645\u0627 \u0645\u0637\u0627\u0628\u0642\u062A \u0646\u062F\u0627\u0631\u062F."
        };
      }
      return {
        verified: true,
        refId: `MK-${input.authority.slice(0, 12)}`,
        consumptionState: data.consumptionState,
        developerPayload: data.developerPayload ?? null,
        messageFa: "\u062E\u0631\u06CC\u062F \u062F\u0631\u0648\u0646\u200C\u0628\u0631\u0646\u0627\u0645\u0647\u200C\u0627\u06CC \u0645\u0627\u06CC\u06A9\u062A \u0628\u0627 \u0645\u0648\u0641\u0642\u06CC\u062A \u062A\u0627\u06CC\u06CC\u062F \u0634\u062F."
      };
    } catch {
      return {
        verified: false,
        refId: null,
        messageFa: "\u0627\u0631\u062A\u0628\u0627\u0637 \u0628\u0627 \u0633\u0631\u0648\u0631 \u062A\u0627\u06CC\u06CC\u062F \u0645\u0627\u06CC\u06A9\u062A \u0628\u0631\u0642\u0631\u0627\u0631 \u0646\u0634\u062F."
      };
    }
  }
};

// server/lib/payments/zarinpalAdapter.ts
import crypto5 from "node:crypto";
function getZarinPalBaseUrl() {
  return config.zarinpalSandbox ? "https://sandbox.zarinpal.com/pg" : "https://payment.zarinpal.com/pg";
}
function hasRealMerchantId() {
  return Boolean(
    config.zarinpalMerchantId && config.zarinpalMerchantId !== "00000000-0000-0000-0000-000000000000"
  );
}
var ZarinPalAdapter = class {
  constructor() {
    this.id = "zarinpal_sandbox";
  }
  async requestPayment(input) {
    const amountRial = input.amountToman * 10;
    const base = getZarinPalBaseUrl();
    if (hasRealMerchantId()) {
      try {
        const res = await fetch(`${base}/v4/payment/request.json`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            merchant_id: config.zarinpalMerchantId,
            amount: amountRial,
            description: input.description,
            callback_url: input.callbackUrl,
            metadata: { email: input.email }
          })
        });
        const data = await res.json();
        if (res.ok && data?.data?.code === 100 && data.data.authority) {
          return {
            authority: data.data.authority,
            paymentUrl: `${base}/StartPay/${data.data.authority}`,
            mode: "zarinpal_sandbox_live"
          };
        }
      } catch {
      }
    }
    if (!config.zarinpalSandbox && config.nodeEnv === "production") {
      throw new Error("\u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u062F\u0631\u06AF\u0627\u0647 \u067E\u0631\u062F\u0627\u062E\u062A \u0632\u0631\u06CC\u0646\u200C\u067E\u0627\u0644 \u0631\u0648\u06CC \u0633\u0631\u0648\u0631 \u062A\u06A9\u0645\u06CC\u0644 \u0646\u0634\u062F\u0647 \u0627\u0633\u062A.");
    }
    const localAuthority = `ZP-SBX-${crypto5.randomBytes(8).toString("hex").toUpperCase()}`;
    return {
      authority: localAuthority,
      paymentUrl: `/pricing?sandboxAuthority=${encodeURIComponent(localAuthority)}`,
      mode: "zarinpal_sandbox_local",
      messageFa: "\u062D\u0627\u0644\u062A \u0622\u0632\u0645\u0627\u06CC\u0634\u06CC \u062F\u0627\u062E\u0644\u06CC \u0632\u0631\u06CC\u0646\u200C\u067E\u0627\u0644 \u0641\u0639\u0627\u0644 \u0627\u0633\u062A. \u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u06CC\u062F \u062A\u0627\u06CC\u06CC\u062F \u06CC\u0627 \u0644\u063A\u0648 \u067E\u0631\u062F\u0627\u062E\u062A \u0631\u0627 \u0634\u0628\u06CC\u0647\u200C\u0633\u0627\u0632\u06CC \u06A9\u0646\u06CC\u062F."
    };
  }
  async verifyPayment(input) {
    if (input.status !== "OK") {
      return {
        verified: false,
        refId: null,
        messageFa: "\u067E\u0631\u062F\u0627\u062E\u062A \u062A\u0648\u0633\u0637 \u06A9\u0627\u0631\u0628\u0631 \u0644\u063A\u0648 \u0634\u062F."
      };
    }
    const base = getZarinPalBaseUrl();
    if (!input.authority.startsWith("ZP-SBX-") && hasRealMerchantId()) {
      try {
        const res = await fetch(`${base}/v4/payment/verify.json`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            merchant_id: config.zarinpalMerchantId,
            amount: input.amountToman * 10,
            authority: input.authority
          })
        });
        const data = await res.json();
        if (res.ok && (data?.data?.code === 100 || data?.data?.code === 101)) {
          return {
            verified: true,
            refId: String(data.data.ref_id || Date.now()),
            messageFa: "\u067E\u0631\u062F\u0627\u062E\u062A \u0628\u0627 \u0645\u0648\u0641\u0642\u06CC\u062A \u062F\u0631 \u062F\u0631\u06AF\u0627\u0647 \u0632\u0631\u06CC\u0646\u200C\u067E\u0627\u0644 \u062A\u0627\u06CC\u06CC\u062F \u0634\u062F."
          };
        }
        return {
          verified: false,
          refId: null,
          messageFa: "\u062A\u0627\u06CC\u06CC\u062F \u062A\u0631\u0627\u06A9\u0646\u0634 \u062F\u0631 \u062F\u0631\u06AF\u0627\u0647 \u0632\u0631\u06CC\u0646\u200C\u067E\u0627\u0644 \u0646\u0627\u0645\u0648\u0641\u0642 \u0628\u0648\u062F."
        };
      } catch {
        return {
          verified: false,
          refId: null,
          messageFa: "\u0627\u0631\u062A\u0628\u0627\u0637 \u0628\u0627 \u062F\u0631\u06AF\u0627\u0647 \u0632\u0631\u06CC\u0646\u200C\u067E\u0627\u0644 \u0628\u0631\u0642\u0631\u0627\u0631 \u0646\u0634\u062F."
        };
      }
    }
    if (!config.zarinpalSandbox && config.nodeEnv === "production") {
      return {
        verified: false,
        refId: null,
        messageFa: "\u062F\u0631\u06AF\u0627\u0647 \u067E\u0631\u062F\u0627\u062E\u062A \u062F\u0631 \u0645\u062D\u06CC\u0637 \u0639\u0645\u0644\u06CC\u0627\u062A\u06CC \u067E\u06CC\u06A9\u0631\u0628\u0646\u062F\u06CC \u0646\u0634\u062F\u0647 \u0627\u0633\u062A."
      };
    }
    return {
      verified: true,
      refId: `SBX-${crypto5.randomInt(1e5, 999999)}`,
      messageFa: "\u062A\u0631\u0627\u06A9\u0646\u0634 \u0622\u0632\u0645\u0627\u06CC\u0634\u06CC \u0628\u0627 \u0645\u0648\u0641\u0642\u06CC\u062A \u062A\u0627\u06CC\u06CC\u062F \u0648 \u0627\u0634\u062A\u0631\u0627\u06A9 \u0641\u0639\u0627\u0644 \u0634\u062F."
    };
  }
};

// server/routes/billing.ts
var billingRouter = Router6();
var zarinpalAdapter = new ZarinPalAdapter();
var bazaarAdapter = new BazaarIabAdapter();
var myketAdapter = new MyketIabAdapter();
var adminManualAdapter = new AdminManualAdapter();
function createDeveloperPayload(userId, sku) {
  const sig = crypto6.createHmac("sha256", config.jwtSecret).update(`${userId}:${sku}`).digest("hex").slice(0, 24);
  return `spexa:${userId}:${sig}`;
}
function getStoreAdapter(provider) {
  return provider === "myket_iab" ? myketAdapter : bazaarAdapter;
}
function getStorePrefix(provider) {
  return provider === "myket_iab" ? "MK" : "BZ";
}
billingRouter.use(requireAuth);
billingRouter.post("/checkout", async (req, res) => {
  const parsed = checkoutSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "\u0637\u0631\u062D \u0627\u0646\u062A\u062E\u0627\u0628\u06CC \u06CC\u0627 \u0631\u0648\u0634 \u067E\u0631\u062F\u0627\u062E\u062A \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
    return;
  }
  const plan = PRICING_PLANS.find((p) => p.id === parsed.data.plan);
  if (!plan || plan.id === "free") {
    res.status(400).json({ error: "\u0637\u0631\u062D \u0627\u0646\u062A\u062E\u0627\u0628\u06CC \u0642\u0627\u0628\u0644 \u062E\u0631\u06CC\u062F \u0646\u06CC\u0633\u062A." });
    return;
  }
  const provider = parsed.data.provider === "myket_iab" ? myketAdapter : parsed.data.provider === "bazaar_iab" ? bazaarAdapter : zarinpalAdapter;
  const baseUrl = config.appUrl || `${req.protocol}://${req.get("host")}`;
  try {
    const result = await provider.requestPayment({
      userId: req.user.id,
      email: req.user.email,
      plan: plan.id,
      amountToman: plan.priceToman,
      description: `\u0627\u0634\u062A\u0631\u0627\u06A9 ${plan.nameFa} \u2014 Spexa`,
      callbackUrl: `${baseUrl}/pricing`
    });
    if (result.mode === "bazaar_iab_stub" || result.mode === "myket_iab_stub") {
      const storeProvider = provider.id === "myket_iab" ? "myket_iab" : "bazaar_iab";
      res.json({
        provider: storeProvider,
        mode: result.mode,
        configured: getStoreAdapter(storeProvider).isConfigured,
        authority: result.authority,
        sku: plan.sku,
        plan: plan.id,
        consumable: Boolean(plan.consumable),
        developerPayload: createDeveloperPayload(req.user.id, plan.sku),
        paymentUrl: "",
        messageFa: result.messageFa
      });
      return;
    }
    db.createPendingPurchase({
      userId: req.user.id,
      provider: "zarinpal",
      productId: plan.id,
      token: result.authority,
      amountToman: plan.priceToman
    });
    res.json({
      provider: provider.id,
      mode: result.mode,
      authority: result.authority,
      amountToman: plan.priceToman,
      plan: plan.id,
      paymentUrl: result.paymentUrl,
      messageFa: result.messageFa
    });
  } catch (err) {
    res.status(503).json({
      error: err instanceof Error ? err.message : "\u0627\u062A\u0635\u0627\u0644 \u0628\u0647 \u062F\u0631\u06AF\u0627\u0647 \u067E\u0631\u062F\u0627\u062E\u062A \u0628\u0631\u0642\u0631\u0627\u0631 \u0646\u0634\u062F."
    });
  }
});
billingRouter.post("/verify", async (req, res) => {
  const normalizedBody = {
    ...req.body,
    token: req.body?.token || req.body?.authority
  };
  const parsed = verifyPaymentSchema.safeParse(normalizedBody);
  if (!parsed.success) {
    res.status(400).json({ error: "\u0627\u0637\u0644\u0627\u0639\u0627\u062A \u062A\u0627\u06CC\u06CC\u062F \u067E\u0631\u062F\u0627\u062E\u062A \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
    return;
  }
  if (parsed.data.provider === "bazaar_iab" || parsed.data.provider === "myket_iab") {
    const storeProvider = parsed.data.provider;
    const plan2 = PRICING_PLANS.find((p) => p.id === parsed.data.productId);
    if (!plan2 || plan2.id === "free") {
      res.status(400).json({ error: "\u0634\u0646\u0627\u0633\u0647 \u0645\u062D\u0635\u0648\u0644 \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
      return;
    }
    const existing = db.findPurchaseByToken(parsed.data.token);
    if (existing && existing.userId !== req.user.id) {
      res.status(403).json({ error: "\u0627\u06CC\u0646 \u062A\u0648\u06A9\u0646 \u062E\u0631\u06CC\u062F \u0645\u062A\u0639\u0644\u0642 \u0628\u0647 \u062D\u0633\u0627\u0628 \u0634\u0645\u0627 \u0646\u06CC\u0633\u062A." });
      return;
    }
    if (existing?.status === "verified") {
      res.json({
        verified: true,
        alreadyFulfilled: true,
        shouldConsume: Boolean(plan2.consumable),
        sku: plan2.sku,
        refId: existing.refId,
        messageFa: "\u0627\u06CC\u0646 \u062E\u0631\u06CC\u062F \u0642\u0628\u0644\u0627\u064B \u062A\u0627\u06CC\u06CC\u062F \u0648 \u0627\u0634\u062A\u0631\u0627\u06A9 \u0641\u0639\u0627\u0644 \u0634\u062F\u0647 \u0627\u0633\u062A.",
        user: toPublicUser(req.user)
      });
      return;
    }
    const adapter = getStoreAdapter(storeProvider);
    const verify2 = await adapter.verifyPayment({
      authority: parsed.data.token,
      amountToman: plan2.priceToman,
      status: parsed.data.status,
      productId: plan2.sku,
      expectedDeveloperPayload: createDeveloperPayload(req.user.id, plan2.sku)
    });
    if (!verify2.verified) {
      res.status(400).json({
        verified: false,
        shouldConsume: false,
        refId: null,
        messageFa: verify2.messageFa,
        user: toPublicUser(req.user)
      });
      return;
    }
    db.createPendingPurchase({
      userId: req.user.id,
      provider: storeProvider,
      productId: plan2.id,
      token: parsed.data.token,
      amountToman: plan2.priceToman
    });
    const prefix = getStorePrefix(storeProvider);
    db.fulfillPurchaseIdempotent({
      token: parsed.data.token,
      refId: verify2.refId || `${prefix}-${Date.now()}`,
      durationDays: plan2.durationDays
    });
    const freshUser2 = db.findUserById(req.user.id);
    res.json({
      verified: true,
      alreadyFulfilled: false,
      shouldConsume: Boolean(plan2.consumable),
      sku: plan2.sku,
      refId: verify2.refId,
      messageFa: verify2.messageFa,
      user: toPublicUser(freshUser2)
    });
    return;
  }
  const pending = db.findPurchaseByToken(parsed.data.token);
  if (!pending || pending.userId !== req.user.id) {
    res.status(404).json({ error: "\u062A\u0631\u0627\u06A9\u0646\u0634 \u0645\u0648\u0631\u062F \u0646\u0638\u0631 \u0628\u0631\u0627\u06CC \u0627\u06CC\u0646 \u062D\u0633\u0627\u0628 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
    return;
  }
  if (pending.status === "verified") {
    res.json({
      verified: true,
      alreadyFulfilled: true,
      refId: pending.refId,
      messageFa: "\u0627\u06CC\u0646 \u062A\u0631\u0627\u06A9\u0646\u0634 \u0642\u0628\u0644\u0627\u064B \u062A\u0627\u06CC\u06CC\u062F \u0648 \u0627\u0634\u062A\u0631\u0627\u06A9 \u0641\u0639\u0627\u0644 \u0634\u062F\u0647 \u0627\u0633\u062A.",
      user: toPublicUser(req.user)
    });
    return;
  }
  const verify = await zarinpalAdapter.verifyPayment({
    authority: parsed.data.token,
    amountToman: pending.amountToman,
    status: parsed.data.status
  });
  if (!verify.verified) {
    db.markPurchaseStatus(pending.token, "cancelled");
    res.json({
      verified: false,
      refId: null,
      messageFa: verify.messageFa,
      user: toPublicUser(req.user)
    });
    return;
  }
  const plan = PRICING_PLANS.find((p) => p.id === pending.productId);
  const fulfilled = db.fulfillPurchaseIdempotent({
    token: pending.token,
    refId: verify.refId || `REF-${Date.now()}`,
    durationDays: plan?.durationDays || 30
  });
  const freshUser = db.findUserById(req.user.id);
  res.json({
    verified: true,
    alreadyFulfilled: Boolean(fulfilled?.alreadyFulfilled),
    refId: verify.refId,
    messageFa: verify.messageFa,
    user: toPublicUser(freshUser)
  });
});
billingRouter.post("/restore", async (req, res) => {
  const parsed = restorePurchasesSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: "\u0627\u0637\u0644\u0627\u0639\u0627\u062A \u0628\u0627\u0632\u06CC\u0627\u0628\u06CC \u062E\u0631\u06CC\u062F \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
    return;
  }
  let newlyVerifiedCount = 0;
  const consumeTargets = [];
  if (parsed.data.provider && parsed.data.purchases?.length) {
    const storeProvider = parsed.data.provider;
    const adapter = getStoreAdapter(storeProvider);
    const prefix = getStorePrefix(storeProvider);
    for (const item of parsed.data.purchases) {
      const plan = PRICING_PLANS.find((p) => p.sku === item.sku && p.id !== "free");
      if (!plan) continue;
      const existing = db.findPurchaseByToken(item.token);
      if (existing) {
        if (existing.userId === req.user.id && existing.status === "verified" && plan.consumable) {
          consumeTargets.push({ sku: plan.sku, token: item.token });
        }
        continue;
      }
      const verify = await adapter.verifyPayment({
        authority: item.token,
        amountToman: plan.priceToman,
        status: "OK",
        productId: plan.sku,
        expectedDeveloperPayload: createDeveloperPayload(req.user.id, plan.sku)
      });
      if (!verify.verified) continue;
      db.createPendingPurchase({
        userId: req.user.id,
        provider: storeProvider,
        productId: plan.id,
        token: item.token,
        amountToman: plan.priceToman
      });
      db.fulfillPurchaseIdempotent({
        token: item.token,
        refId: verify.refId || `${prefix}-${Date.now()}`,
        durationDays: plan.durationDays
      });
      newlyVerifiedCount += 1;
      if (plan.consumable) {
        consumeTargets.push({ sku: plan.sku, token: item.token });
      }
    }
  }
  const purchases = db.listUserPurchases(req.user.id).filter((p) => p.status === "verified");
  const freshUser = db.findUserById(req.user.id);
  res.json({
    purchases,
    newlyVerifiedCount,
    consumeTargets,
    messageFa: newlyVerifiedCount > 0 ? `${newlyVerifiedCount} \u062E\u0631\u06CC\u062F \u062A\u0627\u06CC\u06CC\u062F\u0646\u0634\u062F\u0647 \u0628\u0627\u0632\u06CC\u0627\u0628\u06CC \u0648 \u0631\u0648\u06CC \u062D\u0633\u0627\u0628 \u0634\u0645\u0627 \u0641\u0639\u0627\u0644 \u0634\u062F.` : purchases.length > 0 ? "\u062E\u0631\u06CC\u062F\u0647\u0627\u06CC \u062A\u0627\u06CC\u06CC\u062F\u0634\u062F\u0647 \u062D\u0633\u0627\u0628 \u0634\u0645\u0627 \u0628\u0627\u0632\u06CC\u0627\u0628\u06CC \u0648 \u0647\u0645\u06AF\u0627\u0645\u200C\u0633\u0627\u0632\u06CC \u0634\u062F\u0646\u062F." : "\u062E\u0631\u06CC\u062F \u0641\u0639\u0627\u0644\u06CC \u0628\u0631\u0627\u06CC \u0628\u0627\u0632\u06CC\u0627\u0628\u06CC \u06CC\u0627\u0641\u062A \u0646\u0634\u062F.",
    user: toPublicUser(freshUser)
  });
});
billingRouter.post("/refund", (req, res) => {
  if (!adminManualAdapter.canActivate(req.user.role)) {
    res.status(403).json({ error: "\u0639\u0645\u0644\u06CC\u0627\u062A \u0628\u0627\u0632\u067E\u0631\u062F\u0627\u062E\u062A \u0641\u0642\u0637 \u062A\u0648\u0633\u0637 \u0645\u062F\u06CC\u0631 \u0633\u06CC\u0633\u062A\u0645 \u0645\u062C\u0627\u0632 \u0627\u0633\u062A." });
    return;
  }
  const parsed = z3.object({ token: z3.string().min(1) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "\u06A9\u062F \u062A\u0631\u0627\u06A9\u0646\u0634 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
    return;
  }
  const purchase = db.findPurchaseByToken(parsed.data.token);
  if (!purchase || purchase.userId !== req.user.id && req.user.role !== "admin") {
    res.status(404).json({ error: "\u062A\u0631\u0627\u06A9\u0646\u0634 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
    return;
  }
  const updated = db.markPurchaseStatus(purchase.token, "refunded");
  const freshUser = db.findUserById(purchase.userId);
  res.json({
    ok: true,
    purchase: updated,
    messageFa: "\u062A\u0631\u0627\u06A9\u0646\u0634 \u0628\u0627\u0632\u067E\u0631\u062F\u0627\u062E\u062A \u0634\u062F \u0648 \u0627\u0634\u062A\u0631\u0627\u06A9 \u0645\u0631\u062A\u0628\u0637 \u0644\u063A\u0648 \u06AF\u0631\u062F\u06CC\u062F.",
    user: toPublicUser(freshUser)
  });
});
billingRouter.post("/admin/activate", (req, res) => {
  if (!adminManualAdapter.canActivate(req.user.role)) {
    res.status(403).json({ error: "\u0641\u0639\u0627\u0644\u200C\u0633\u0627\u0632\u06CC \u062F\u0633\u062A\u06CC \u0641\u0642\u0637 \u062F\u0631 \u0645\u062D\u06CC\u0637 \u062A\u0648\u0633\u0639\u0647 \u0645\u062C\u0627\u0632 \u0627\u0633\u062A." });
    return;
  }
  const requestedPlan = req.body?.plan === "pro_yearly" ? "pro_yearly" : req.body?.plan === "exam_sprint" ? "exam_sprint" : "pro_monthly";
  const { plan } = adminManualAdapter.activate(req.user.id, requestedPlan);
  const freshUser = db.findUserById(req.user.id);
  res.json({
    ok: true,
    messageFa: `\u0627\u0634\u062A\u0631\u0627\u06A9 ${plan.nameFa} \u0628\u0647\u200C\u0635\u0648\u0631\u062A \u0622\u0632\u0645\u0627\u06CC\u0634\u06CC (\u062A\u0648\u0633\u0639\u0647) \u0641\u0639\u0627\u0644 \u0634\u062F.`,
    user: toPublicUser(freshUser)
  });
});

// server.ts
async function startServer() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "microphone=(self), camera=(), geolocation=()");
    next();
  });
  const allowedOrigins = /* @__PURE__ */ new Set(["https://localhost", "capacitor://localhost"]);
  if (config.appUrl) {
    try {
      allowedOrigins.add(new URL(config.appUrl).origin);
    } catch {
    }
  }
  if (config.nodeEnv !== "production") {
    allowedOrigins.add("http://localhost");
    allowedOrigins.add("http://localhost:3000");
  }
  app.use("/api", (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Requested-With");
    }
    if (req.method === "OPTIONS") {
      res.status(origin && allowedOrigins.has(origin) ? 204 : 403).end();
      return;
    }
    next();
  });
  app.use(cookieParser());
  app.use(express.json({ limit: "2mb" }));
  app.use(verifyCsrfOnMutation);
  app.use(attachUser);
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, app: "Spexa" });
  });
  app.use("/api/auth", authRouter);
  app.use("/api/seeds", seedsRouter);
  app.use("/api/sessions", sessionsRouter);
  app.use("/api/ai", aiRouter);
  app.use("/api/dashboard", dashboardRouter);
  app.use("/api/billing", billingRouter);
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "\u0645\u0633\u06CC\u0631 \u062F\u0631\u062E\u0648\u0627\u0633\u062A\u06CC \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
  });
  if (config.nodeEnv !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path4.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      const indexHtml = path4.join(distDir, "index.html");
      if (fs4.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send("Build output not found.");
      }
    });
  }
  app.listen(config.port, "0.0.0.0", () => {
    console.log(`Spexa server running on http://localhost:${config.port}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start Spexa server:", err);
  process.exit(1);
});
