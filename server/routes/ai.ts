import { Router } from 'express';
import { z } from 'zod';
import {
  EXAM_SPRINT_SESSION_LIMIT,
  FREE_WEEKLY_SESSION_LIMIT,
  PRO_MONTHLY_FAIR_USE_LIMIT,
} from '../../shared/constants.ts';
import type { SttSource } from '../../shared/types.ts';
import { requireAuth, type AuthedRequest } from '../auth.ts';
import { config } from '../config.ts';
import {
  db,
  getMonthlySessionsUsed,
  getSessionLimitForUser,
  getUsageCounter,
  isUserPro,
} from '../db.ts';
import { audioAi, ensureGeminiKey } from '../lib/ai/geminiClient.ts';
import { getExaminerProvider, getSTTProvider } from '../lib/ai/index.ts';
import { GroqWhisperProvider } from '../lib/ai/stt/groqWhisper.ts';
import { normalizeAudioBuffer } from '../lib/audio/normalize.ts';
import { maskSessionForViewer } from '../lib/reportMasking.ts';
import { rateLimitAi } from '../middleware/rateLimit.ts';
import { handleSingleAudioUpload } from '../middleware/upload.ts';

export const aiRouter = Router();

interface CachedAudioClip {
  buffer: Buffer;
  mimeType: string;
  durationSec: number;
}

interface SessionAudioBucket {
  clips: CachedAudioClip[];
  updatedAt: number;
}

const sessionAudioCache = new Map<string, SessionAudioBucket>();
const CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_CLIPS_PER_SESSION = 8;
const MAX_BYTES_PER_SESSION = 20 * 1024 * 1024;

// Bounded cache for cloud TTS examiner prompts
const ttsCache = new Map<string, string>();
const MAX_TTS_CACHE_ITEMS = 40;

function pruneAudioCache() {
  const now = Date.now();
  for (const [key, item] of sessionAudioCache.entries()) {
    if (now - item.updatedAt > CACHE_TTL_MS) {
      sessionAudioCache.delete(key);
    }
  }
}

function appendSessionClip(key: string, clip: CachedAudioClip) {
  pruneAudioCache();
  const existing = sessionAudioCache.get(key);
  const clips = existing ? [...existing.clips, clip] : [clip];
  while (clips.length > MAX_CLIPS_PER_SESSION) {
    clips.shift();
  }
  while (
    clips.length > 1 &&
    clips.reduce((sum, c) => sum + c.buffer.length, 0) > MAX_BYTES_PER_SESSION
  ) {
    clips.shift();
  }
  sessionAudioCache.set(key, { clips, updatedAt: Date.now() });
}

function isTransientUpstreamError(err: unknown): boolean {
  const status =
    (err as { status?: number; statusCode?: number })?.status ||
    (err as { statusCode?: number })?.statusCode ||
    0;
  return status === 429 || status >= 500;
}

function extractApiError(err: unknown, fallbackFa: string): { status: number; message: string } {
  const statusRaw =
    (err as { status?: number; statusCode?: number })?.status ||
    (err as { statusCode?: number })?.statusCode ||
    500;
  const rawMessage = err instanceof Error ? err.message : '';

  if (statusRaw === 401 || statusRaw === 403 || rawMessage.includes('API_KEY_INVALID')) {
    return {
      status: 502,
      message: 'دسترسی به سرویس هوش مصنوعی برقرار نیست. لطفاً کلید API را در تنظیمات بررسی کنید.',
    };
  }
  if (statusRaw === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'سهمیه درخواست سرویس هوش مصنوعی موقتاً پر شده است. کمی بعد دوباره تلاش کنید.',
    };
  }
  if (statusRaw === 503) {
    return { status: 503, message: rawMessage || fallbackFa };
  }
  return {
    status: statusRaw >= 400 && statusRaw < 600 ? statusRaw : 500,
    message: rawMessage && /[\u0600-\u06FF]/.test(rawMessage) ? rawMessage : fallbackFa,
  };
}

aiRouter.use(requireAuth);

// Cached cloud TTS endpoint (fallback for Android WebViews lacking good en-GB voices)
aiRouter.post('/tts', rateLimitAi(30), async (req: AuthedRequest, res) => {
  const parsed = z
    .object({
      text: z.string().trim().min(1).max(600),
      lang: z.enum(['en-GB', 'en-US']).default('en-GB'),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'متن پخش صوتی معتبر نیست.' });
    return;
  }

  const cacheKey = `${parsed.data.lang}:${parsed.data.text}`;
  const cached = ttsCache.get(cacheKey);
  if (cached) {
    res.json({ audioBase64: cached, mimeType: 'audio/wav' });
    return;
  }

  try {
    ensureGeminiKey();
    const interaction = await audioAi.interactions.create({
      model: config.geminiTtsModel,
      input: [
        {
          type: 'text',
          text: parsed.data.text,
          annotations: [
            {
              type: 'speech_metadata',
              style: 'Calm, clear, polite IELTS speaking examiner voice',
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: parsed.data.lang,
            voice: 'Kore',
          },
        ],
      },
      store: false,
    });

    const data = interaction.output_audio?.data;
    if (!data) {
      res.status(502).json({ error: 'تولید صدای آزمون‌گیرنده ناموفق بود.' });
      return;
    }

    if (ttsCache.size >= MAX_TTS_CACHE_ITEMS) {
      const oldestKey = ttsCache.keys().next().value;
      if (oldestKey) ttsCache.delete(oldestKey);
    }
    ttsCache.set(cacheKey, data);

    res.json({ audioBase64: data, mimeType: 'audio/wav' });
  } catch (err) {
    const { status, message } = extractApiError(err, 'پخش صوتی ابری در دسترس نیست.');
    res.status(status).json({ error: message });
  }
});

// Transcribe standalone audio buffer using configured cloud STTProvider (pure TS validation, no ffmpeg)
aiRouter.post('/transcribe', rateLimitAi(20), handleSingleAudioUpload, async (req: AuthedRequest, res) => {
  if (!req.file?.buffer?.length) {
    res.status(400).json({ error: 'فایل صوتی ارسال نشده است.' });
    return;
  }

  try {
    const validated = await normalizeAudioBuffer(
      req.file.buffer,
      req.file.mimetype || 'audio/webm'
    );
    const stt = getSTTProvider();
    const result = await stt.transcribe(validated.buffer, validated.mimeType, 'en');
    res.json({
      text: result.text,
      segments: result.segments,
      source: result.source,
      durationSec: validated.durationSec,
    });
  } catch (err) {
    const { status, message } = extractApiError(err, 'تبدیل صدا به متن انجام نشد. لطفاً دوباره تلاش کنید.');
    res.status(status).json({ error: message });
  }
});

// Handle one LIVE practice turn with automatic Gemini -> Groq transcript-only fallback on transient failures.
// Weekly/monthly quota is charged ONLY once per session on its first answered turn.
aiRouter.post('/examiner/turn', rateLimitAi(18), handleSingleAudioUpload, async (req: AuthedRequest, res) => {
  const bodySchema = z.object({
    sessionId: z.string().min(1),
    manualTranscript: z.string().max(4000).optional(),
    sttSource: z.enum(['gemini_audio', 'groq_whisper', 'web_speech_demo']).optional(),
  });

  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'اطلاعات نوبت مکالمه معتبر نیست.' });
    return;
  }

  const session = db.getSessionById(parsed.data.sessionId);
  if (!session || session.userId !== req.user!.id) {
    res.status(404).json({ error: 'جلسه تمرین یافت نشد.' });
    return;
  }

  // Enforce quota right before charging the first answered turn
  if (!session.quotaCharged) {
    const limits = getSessionLimitForUser(req.user!.id);
    if (limits.plan === 'free') {
      const usage = getUsageCounter(req.user!.id);
      if (usage.sessionsUsed >= FREE_WEEKLY_SESSION_LIMIT) {
        res.status(403).json({
          error: 'سهمیه ۳ جلسه هفتگی طرح رایگان شما تمام شده است. برای ادامه طرح خود را ارتقا دهید.',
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
  }

  const currentTurn = session.turns[session.turns.length - 1];
  if (!currentTurn) {
    res.status(400).json({ error: 'سوال فعلی در این جلسه یافت نشد.' });
    return;
  }

  const cacheKey = `${req.user!.id}:${session.id}`;
  let userTranscript = (parsed.data.manualTranscript || '').trim();
  let sttSource: SttSource | null = parsed.data.sttSource || null;
  let audioForExaminer: { buffer: Buffer; mimeType: string } | null = null;
  let validatedAudio: CachedAudioClip | null = null;
  let turnHasAudio = false;

  if (req.file?.buffer?.length) {
    try {
      validatedAudio = await normalizeAudioBuffer(
        req.file.buffer,
        req.file.mimetype || 'audio/webm'
      );
    } catch (err) {
      const { status, message } = extractApiError(
        err,
        'پردازش فایل صوتی انجام نشد. لطفاً دوباره ضبط کنید.'
      );
      res.status(status).json({ error: message });
      return;
    }

    if (config.sttProvider === 'groq_whisper' && !userTranscript) {
      try {
        const stt = getSTTProvider();
        const sttRes = await stt.transcribe(validatedAudio.buffer, validatedAudio.mimeType, 'en');
        userTranscript = sttRes.text;
        sttSource = 'groq_whisper';
        turnHasAudio = false;
      } catch (err) {
        const { status, message } = extractApiError(
          err,
          'تبدیل صدا به متن با سرویس پشتیبان انجام نشد. می‌توانید از حالت متنی استفاده کنید.'
        );
        res.status(status).json({ error: message });
        return;
      }
    } else {
      audioForExaminer = { buffer: validatedAudio.buffer, mimeType: validatedAudio.mimeType };
      sttSource = 'gemini_audio';
      turnHasAudio = true;
    }
  } else if (userTranscript) {
    sttSource = sttSource || 'web_speech_demo';
    turnHasAudio = false;
  }

  if (!userTranscript && !audioForExaminer) {
    res.status(400).json({ error: 'لطفاً پاسخ صوتی خود را ضبط کنید یا متن پاسخ را وارد نمایید.' });
    return;
  }

  const history = session.turns
    .slice(0, -1)
    .filter((t) => t.userTranscript)
    .map((t) => ({ question: t.question, userTranscript: t.userTranscript }));

  const examiner = getExaminerProvider();
  try {
    let output;
    try {
      output = await examiner.generateTurn({
        part: session.part,
        targetBand: req.user!.targetBand,
        topicLabelFa: session.topicLabelFa,
        history,
        currentQuestion: currentTurn.question,
        userTranscript,
        userAudio: audioForExaminer,
      });
      if (turnHasAudio && validatedAudio) {
        appendSessionClip(cacheKey, validatedAudio);
      }
    } catch (primaryErr) {
      // Automatic fallback to Groq Whisper (transcript-only -> provisional!) on transient Gemini failure
      if (audioForExaminer && validatedAudio && config.groqApiKey && isTransientUpstreamError(primaryErr)) {
        const groq = new GroqWhisperProvider();
        const sttRes = await groq.transcribe(validatedAudio.buffer, validatedAudio.mimeType, 'en');
        userTranscript = sttRes.text;
        sttSource = 'groq_whisper';
        turnHasAudio = false;
        audioForExaminer = null;
        output = await examiner.generateTurn({
          part: session.part,
          targetBand: req.user!.targetBand,
          topicLabelFa: session.topicLabelFa,
          history,
          currentQuestion: currentTurn.question,
          userTranscript,
          userAudio: null,
        });
      } else {
        throw primaryErr;
      }
    }

    const finalTranscript = (output.transcript || userTranscript || '').trim();
    if (!finalTranscript && turnHasAudio) {
      res.status(400).json({
        error: 'صدای واضحی در فایل ضبط‌شده شنیده نشد. لطفاً نزدیک‌تر به میکروفون صحبت کنید و دوباره ضبط کنید.',
      });
      return;
    }

    // Charge session quota ONLY on the first real answered turn
    if (db.markSessionQuotaCharged(session.id)) {
      db.incrementSessionsCount(req.user!.id);
    }

    const nextText = output.shouldEnd
      ? ''
      : `${output.acknowledgement} ${output.nextQuestion}`.trim();

    const updated = db.recordTurnAnswer({
      sessionId: session.id,
      userTranscript: finalTranscript,
      hasAudio: turnHasAudio,
      audioRetained: false,
      sttSource,
      nextExaminerQuestion: nextText || null,
    });

    res.json({
      session: updated,
      transcript: finalTranscript,
      sttSource,
      audioAvailable: turnHasAudio,
      examiner: {
        acknowledgement: output.acknowledgement,
        nextQuestion: output.nextQuestion,
        shouldEnd: output.shouldEnd,
      },
    });
  } catch (err) {
    const { status, message } = extractApiError(
      err,
      'ارتباط با آزمون‌گیرنده هوش مصنوعی برقرار نشد. لطفاً دوباره تلاش کنید.'
    );
    res.status(status).json({ error: message });
  }
});

// Run final IELTS evaluation and immediately delete ephemeral audio from server memory
aiRouter.post('/examiner/evaluate', rateLimitAi(10), async (req: AuthedRequest, res) => {
  const schema = z.object({
    sessionId: z.string().min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'شناسه جلسه معتبر نیست.' });
    return;
  }

  const session = db.getSessionById(parsed.data.sessionId);
  if (!session || session.userId !== req.user!.id) {
    res.status(404).json({ error: 'جلسه تمرین یافت نشد.' });
    return;
  }

  if (session.status === 'completed' && session.evaluation) {
    const masked = maskSessionForViewer(session, isUserPro(req.user!.id));
    res.json({ session: masked, evaluation: masked.evaluation });
    return;
  }

  const answeredTurns = session.turns.filter((t) => t.userTranscript.trim().length > 0);
  if (answeredTurns.length === 0) {
    res.status(400).json({ error: 'برای ارزیابی باید حداقل به یک سوال پاسخ داده باشید.' });
    return;
  }

  const cacheKey = `${req.user!.id}:${session.id}`;
  const bucket = sessionAudioCache.get(cacheKey);
  const audioClips = bucket?.clips ?? [];
  const hasGeminiAudioTurn = answeredTurns.some(
    (t) => t.hasAudio && t.sttSource === 'gemini_audio'
  );
  const audioAvailable = hasGeminiAudioTurn && audioClips.length > 0;

  try {
    const examiner = getExaminerProvider();
    const evaluation = await examiner.evaluateSession({
      part: session.part,
      targetBand: req.user!.targetBand,
      topicLabelFa: session.topicLabelFa,
      history: answeredTurns.map((t) => ({
        question: t.question,
        userTranscript: t.userTranscript,
      })),
      hasAudio: audioAvailable,
      audioClips: audioAvailable ? audioClips : [],
    });

    const updated = db.completeSession(session.id, evaluation);
    sessionAudioCache.delete(cacheKey);

    const masked = updated ? maskSessionForViewer(updated, isUserPro(req.user!.id)) : null;
    res.json({ session: masked, evaluation: masked?.evaluation ?? null });
  } catch (err) {
    const { status, message } = extractApiError(
      err,
      'تولید گزارش ارزیابی با خطا مواجه شد. لطفاً دوباره تلاش کنید.'
    );
    res.status(status).json({ error: message });
  }
});
