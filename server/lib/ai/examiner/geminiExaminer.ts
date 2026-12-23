import { evaluationSchema } from '../../../../shared/schemas.ts';
import type { EvaluationResult } from '../../../../shared/types.ts';
import { config } from '../../../config.ts';
import { ai, ensureGeminiKey } from '../geminiClient.ts';
import { buildEvaluationSystemPrompt, buildExaminerTurnSystemPrompt } from '../prompts.ts';
import type {
  ExaminerEvaluateInput,
  ExaminerProvider,
  ExaminerTurnInput,
  ExaminerTurnOutput,
} from '../types.ts';

function normalizeMime(mimeType: string): string {
  const base = mimeType.split(';')[0].trim().toLowerCase();
  if (base === 'audio/x-wav') return 'audio/wav';
  if (base === 'audio/x-m4a' || base === 'audio/m4a') return 'audio/mp4';
  return base || 'audio/wav';
}

function roundToHalf(value: number): number {
  const clamped = Math.max(0, Math.min(9, value));
  return Math.round(clamped * 2) / 2;
}

function safeJsonParse(raw: string): unknown {
  const trimmed = raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  return JSON.parse(trimmed);
}

function createEvalError(message: string, status = 502): Error {
  const err = new Error(message) as Error & { status?: number };
  err.status = status;
  return err;
}

const LIVE_TURN_JSON_SCHEMA = {
  type: 'object',
  properties: {
    transcript: {
      type: 'string',
      description:
        'Accurate verbatim English transcript of what the candidate actually said in the audio (or empty string if silent/unintelligible). Never invent words.',
    },
    acknowledgement: {
      type: 'string',
      description: 'Brief polite examiner acknowledgement such as "Thank you." or "I see."',
    },
    nextQuestion: {
      type: 'string',
      description: 'One natural IELTS follow-up question in English.',
    },
    shouldEnd: {
      type: 'boolean',
      description: 'True when enough questions for this part have been completed.',
    },
  },
  required: ['transcript', 'acknowledgement', 'nextQuestion', 'shouldEnd'],
};

const EVALUATION_JSON_SCHEMA = {
  type: 'object',
  properties: {
    mode: { type: 'string', enum: ['evaluate'] },
    audio_available: { type: 'boolean' },
    provisional: { type: 'boolean' },
    confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
    overall_band: { type: ['number', 'null'], description: '0 to 9 in 0.5 increments' },
    criteria: {
      type: 'object',
      properties: {
        fluency_coherence: { type: ['number', 'null'] },
        lexical_resource: { type: ['number', 'null'] },
        grammatical_range_accuracy: { type: ['number', 'null'] },
        pronunciation: { type: ['number', 'null'] },
      },
      required: [
        'fluency_coherence',
        'lexical_resource',
        'grammatical_range_accuracy',
        'pronunciation',
      ],
    },
    summary_fa: { type: 'string' },
    top_errors: {
      type: 'array',
      maxItems: 3,
      items: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['grammar', 'vocabulary', 'fluency', 'pronunciation'] },
          user_said: { type: ['string', 'null'] },
          better: { type: 'string' },
          explanation_fa: { type: 'string' },
        },
        required: ['type', 'user_said', 'better', 'explanation_fa'],
      },
    },
    improved_answers: {
      type: 'array',
      maxItems: 3,
      items: {
        type: 'object',
        properties: {
          question: { type: 'string' },
          sample_band7_answer: { type: 'string' },
        },
        required: ['question', 'sample_band7_answer'],
      },
    },
    next_practice: {
      type: 'object',
      properties: {
        focus_fa: { type: 'string' },
        drills: {
          type: 'array',
          minItems: 3,
          maxItems: 3,
          items: { type: 'string' },
        },
      },
      required: ['focus_fa', 'drills'],
    },
  },
  required: [
    'mode',
    'audio_available',
    'provisional',
    'confidence',
    'overall_band',
    'criteria',
    'top_errors',
    'improved_answers',
    'next_practice',
    'summary_fa',
  ],
};

export class GeminiExaminerProvider implements ExaminerProvider {
  /**
   * LIVE mode: sends normalized candidate audio (when present) + session context
   * to Gemini multimodal model and returns verbatim transcript + next examiner question.
   */
  async generateTurn(input: ExaminerTurnInput): Promise<ExaminerTurnOutput> {
    ensureGeminiKey();

    const historyLines = input.history
      .map(
        (turn, i) =>
          `Turn ${i + 1}\nExaminer: ${turn.question}\nCandidate: ${turn.userTranscript || '[No transcript]'}`
      )
      .join('\n\n');

    const promptText = [
      historyLines ? `Previous dialogue:\n${historyLines}\n` : '',
      `Current question asked: ${input.currentQuestion}`,
      input.userTranscript
        ? `Candidate transcript: ${input.userTranscript}`
        : 'Candidate response is provided in the attached audio. First transcribe it accurately in the transcript field, then ask the next question.',
      'Return JSON matching the LIVE schema: transcript, acknowledgement, nextQuestion, shouldEnd.',
    ]
      .filter(Boolean)
      .join('\n');

    const contentBlocks: Array<
      | { type: 'text'; text: string }
      | { type: 'audio'; mime_type: string; data: string }
    > = [];

    if (input.userAudio?.buffer?.length) {
      contentBlocks.push({
        type: 'audio',
        mime_type: normalizeMime(input.userAudio.mimeType),
        data: input.userAudio.buffer.toString('base64'),
      });
    }
    contentBlocks.push({ type: 'text', text: promptText });

    const baseSystemPrompt = buildExaminerTurnSystemPrompt({
      part: input.part,
      targetBand: input.targetBand,
      topicLabelFa: input.topicLabelFa,
      turnCount: input.history.length + 1,
    });

    // Up to 2 attempts (initial + 1 retry on malformed JSON)
    for (let attempt = 0; attempt < 2; attempt++) {
      const interaction = await ai.interactions.create({
        model: config.geminiChatModel,
        system_instruction:
          attempt === 0
            ? baseSystemPrompt
            : `${baseSystemPrompt}\nIMPORTANT: Return strictly valid JSON with fields transcript, acknowledgement, nextQuestion, and shouldEnd.`,
        input: contentBlocks,
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: LIVE_TURN_JSON_SCHEMA,
        },
        store: false,
      });

      const raw = interaction.output_text || '';
      try {
        const parsed = safeJsonParse(raw) as Partial<ExaminerTurnOutput>;
        if (typeof parsed.nextQuestion === 'string' && parsed.nextQuestion.trim()) {
          return {
            transcript:
              typeof parsed.transcript === 'string' && parsed.transcript.trim()
                ? parsed.transcript.trim()
                : input.userTranscript || '',
            acknowledgement:
              typeof parsed.acknowledgement === 'string' && parsed.acknowledgement.trim()
                ? parsed.acknowledgement.trim()
                : 'Thank you.',
            nextQuestion: parsed.nextQuestion.trim(),
            shouldEnd: Boolean(parsed.shouldEnd),
          };
        }
      } catch {
        // Retry once
      }
    }

    throw createEvalError(
      'پاسخ آزمون‌گیرنده هوش مصنوعی ساختار معتبری نداشت. لطفاً یک بار دیگر ارسال کنید.',
      502
    );
  }

  /**
   * EVALUATE mode: assesses session using attached normalized audio clips as source of truth
   * for pronunciation. Retries once on invalid JSON/schema, then throws a clear Persian error.
   */
  async evaluateSession(input: ExaminerEvaluateInput): Promise<EvaluationResult> {
    ensureGeminiKey();

    const transcriptBlock = input.history
      .map(
        (turn, i) =>
          `Q${i + 1}: ${turn.question}\nA${i + 1}: ${turn.userTranscript || '[No spoken response recorded]'}`
      )
      .join('\n\n');

    const baseContent: Array<
      | { type: 'text'; text: string }
      | { type: 'audio'; mime_type: string; data: string }
    > = [];

    const clipsToAttach = input.hasAudio
      ? input.audioClips && input.audioClips.length > 0
        ? input.audioClips
        : input.latestAudio?.buffer?.length
          ? [input.latestAudio]
          : []
      : [];

    const effectiveHasAudio = input.hasAudio && clipsToAttach.length > 0;

    if (effectiveHasAudio) {
      clipsToAttach.slice(-8).forEach((clip, idx) => {
        baseContent.push({
          type: 'text',
          text: `Audio clip ${idx + 1} (candidate response):`,
        });
        baseContent.push({
          type: 'audio',
          mime_type: normalizeMime(clip.mimeType),
          data: clip.buffer.toString('base64'),
        });
      });
    }

    baseContent.push({
      type: 'text',
      text: [
        `Evaluate this IELTS Speaking Part ${input.part} session (Topic: ${input.topicLabelFa}).`,
        effectiveHasAudio
          ? `Audio clips attached: ${Math.min(clipsToAttach.length, 8)}. Assess pronunciation directly from the audio.`
          : 'No audio clips available (transcript only). Set pronunciation=null, provisional=true, confidence="low".',
        'Session transcript:',
        transcriptBlock || '[Empty session]',
      ].join('\n\n'),
    });

    const systemPrompt = buildEvaluationSystemPrompt({
      part: input.part,
      targetBand: input.targetBand,
      hasAudio: effectiveHasAudio,
    });

    // Up to 2 attempts (initial + 1 retry on invalid JSON/schema)
    for (let attempt = 0; attempt < 2; attempt++) {
      const interaction = await ai.interactions.create({
        model: config.geminiEvalModel,
        system_instruction:
          attempt === 0
            ? systemPrompt
            : `${systemPrompt}\nIMPORTANT: Your previous output failed schema validation. Ensure every numeric band is in 0.5 increments (0..9), next_practice.drills has EXACTLY 3 items, top_errors has at most 3 items, and all required fields are present.`,
        input: baseContent,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: EVALUATION_JSON_SCHEMA,
        },
        store: false,
      });

      const raw = interaction.output_text || '';
      try {
        const rawParsed = safeJsonParse(raw) as Record<string, unknown>;

        // Enforce strict v2 invariants before Zod validation
        rawParsed.mode = 'evaluate';
        rawParsed.audio_available = effectiveHasAudio;
        if (!effectiveHasAudio) {
          rawParsed.provisional = true;
          rawParsed.confidence = 'low';
        } else {
          if (typeof rawParsed.provisional !== 'boolean') rawParsed.provisional = false;
          if (
            rawParsed.confidence !== 'low' &&
            rawParsed.confidence !== 'medium' &&
            rawParsed.confidence !== 'high'
          ) {
            rawParsed.confidence = 'medium';
          }
        }
        if (typeof rawParsed.summary_fa !== 'string' || !rawParsed.summary_fa.trim()) {
          rawParsed.summary_fa = !effectiveHasAudio
            ? 'در این جلسه فایل صوتی در دسترس نبود، بنابراین نمره تلفظ ارزیابی نشد و نتیجه موقتی است (نمره تخمینی).'
            : 'ارزیابی تخمینی بر اساس فایل صوتی و پاسخ‌های ثبت‌شده انجام شد.';
        }
        if (typeof rawParsed.overall_band === 'number') {
          rawParsed.overall_band = roundToHalf(rawParsed.overall_band);
        }
        if (rawParsed.criteria && typeof rawParsed.criteria === 'object') {
          const c = rawParsed.criteria as Record<string, unknown>;
          if (typeof c.fluency_coherence === 'number') {
            c.fluency_coherence = roundToHalf(c.fluency_coherence);
          }
          if (typeof c.lexical_resource === 'number') {
            c.lexical_resource = roundToHalf(c.lexical_resource);
          }
          if (typeof c.grammatical_range_accuracy === 'number') {
            c.grammatical_range_accuracy = roundToHalf(c.grammatical_range_accuracy);
          }
          if (!effectiveHasAudio) {
            c.pronunciation = null;
          } else if (typeof c.pronunciation === 'number') {
            c.pronunciation = roundToHalf(c.pronunciation);
          }

          // Recompute overall_band from assessed criteria average so LLM arithmetic slips cannot skew scores
          const scoredValues = [
            c.fluency_coherence,
            c.lexical_resource,
            c.grammatical_range_accuracy,
            effectiveHasAudio ? c.pronunciation : null,
          ].filter((v): v is number => typeof v === 'number');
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
            confidence: effectiveHasAudio ? validated.data.confidence : 'low',
            criteria: {
              ...validated.data.criteria,
              pronunciation: effectiveHasAudio ? validated.data.criteria.pronunciation : null,
            },
          };
        }
      } catch {
        // Retry once
      }
    }

    throw createEvalError(
      'گزارش ارزیابی دقیق در حال حاضر قابل تولید نبود. لطفاً چند لحظه دیگر دوباره تلاش کنید تا نمره تخمینی معتبر دریافت کنید.',
      502
    );
  }
}
