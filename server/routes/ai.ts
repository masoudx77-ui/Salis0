import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthedRequest } from '../auth.ts';
import { config } from '../config.ts';
import { db, isUserPro } from '../db.ts';
import { getExaminerProvider, getSTTProvider } from '../lib/ai/index.ts';
import { normalizeAudioBuffer } from '../lib/audio/normalize.ts';
import { maskSessionForViewer } from '../lib/reportMasking.ts';
import { rateLimitAi } from '../middleware/rateLimit.ts';
import { handleSingleAudioUpload } from '../middleware/upload.ts';
import type { SttSource } from '../../shared/types.ts';

export const aiRouter = Router();

// Ephemeral in-memory normalized audio clips held ONLY until evaluation completes,
// ensuring default privacy deletion after scoring.
interface CachedAudioClip {
  buffer: Buffer;
  mimeType: 'audio/wav';
  durationSec: number;
}

interface SessionAudioBucket {
  clips: CachedAudioClip[];
  updatedAt: number;
}

const sessionAudioCache = new Map<string, SessionAudioBucket>();
const CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_CLIPS_PER_SESSION = 5;
const MAX_BYTES_PER_SESSION = 20 * 1024 * 1024;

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
  // Cap count and total memory footprint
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

// Transcribe standalone audio buffer using configured cloud STTProvider (normalized to 16 kHz mono WAV)
aiRouter.post('/transcribe', rateLimitAi(20), handleSingleAudioUpload, async (req: AuthedRequest, res) => {
  if (!req.file?.buffer?.length) {
    res.status(400).json({ error: 'فایل صوتی ارسال نشده است.' });
    return;
  }

  try {
    const normalized = await normalizeAudioBuffer(
      req.file.buffer,
      req.file.mimetype || 'audio/webm'
    );
    const stt = getSTTProvider();
    const result = await stt.transcribe(normalized.buffer, normalized.mimeType, 'en');
    res.json({
      text: result.text,
      segments: result.segments,
      source: result.source,
      durationSec: normalized.durationSec,
    });
  } catch (err) {
    const { status, message } = extractApiError(err, 'تبدیل صدا به متن انجام نشد. لطفاً دوباره تلاش کنید.');
    res.status(status).json({ error: message });
  }
});

// Handle one LIVE practice turn:
// - Normalizes uploaded audio via ffmpeg (16 kHz mono WAV, max 10 MB, max 150s)
// - Default GeminiAudioProvider: sends audio directly in LIVE mode -> verbatim transcript + next question
// - Fallback GroqWhisperProvider / WebSpeechProvider: transcript-only, marks provisional/no-audio for pronunciation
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

  const currentTurn = session.turns[session.turns.length - 1];
  if (!currentTurn) {
    res.status(400).json({ error: 'سوال فعلی در این جلسه یافت نشد.' });
    return;
  }

  const cacheKey = `${req.user!.id}:${session.id}`;
  let userTranscript = (parsed.data.manualTranscript || '').trim();
  let sttSource: SttSource | null = parsed.data.sttSource || null;
  let audioForExaminer: { buffer: Buffer; mimeType: string } | null = null;
  let turnHasAudio = false;

  if (req.file?.buffer?.length) {
    let normalized: CachedAudioClip;
    try {
      normalized = await normalizeAudioBuffer(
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
      // Explicit transcript-only fallback: pronunciation must remain null / provisional
      try {
        const stt = getSTTProvider();
        const sttRes = await stt.transcribe(normalized.buffer, normalized.mimeType, 'en');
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
      // Default cloud audio-aware path (GeminiAudioProvider)
      audioForExaminer = { buffer: normalized.buffer, mimeType: normalized.mimeType };
      sttSource = 'gemini_audio';
      turnHasAudio = true;
      appendSessionClip(cacheKey, normalized);
    }
  } else if (userTranscript) {
    // Manual text or browser WebSpeech demo fallback -> strictly provisional, no audio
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

  try {
    const examiner = getExaminerProvider();
    const output = await examiner.generateTurn({
      part: session.part,
      targetBand: req.user!.targetBand,
      topicLabelFa: session.topicLabelFa,
      history,
      currentQuestion: currentTurn.question,
      userTranscript,
      userAudio: audioForExaminer,
    });

    const finalTranscript = (output.transcript || userTranscript || '').trim();
    if (!finalTranscript && audioForExaminer) {
      // Silent or unintelligible audio — avoid inventing an answer
      res.status(400).json({
        error: 'صدای واضحی در فایل ضبط‌شده شنیده نشد. لطفاً نزدیک‌تر به میکروفون صحبت کنید و دوباره ضبط کنید.',
      });
      return;
    }

    const nextText = output.shouldEnd
      ? ''
      : `${output.acknowledgement} ${output.nextQuestion}`.trim();

    const updated = db.recordTurnAnswer({
      sessionId: session.id,
      userTranscript: finalTranscript,
      hasAudio: turnHasAudio,
      audioRetained: turnHasAudio && Boolean(req.user!.keepAudioHistory),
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

// Run final IELTS evaluation for the session.
// Always deletes ephemeral server audio after evaluation (default privacy guarantee).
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
  // Strict v2 rule: transcript-only fallbacks force audio_available=false, pronunciation=null, provisional=true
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
    // Delete ephemeral audio immediately after evaluation (privacy default)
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
