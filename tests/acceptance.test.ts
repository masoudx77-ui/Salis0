import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import {
  FREE_WEEKLY_SESSION_LIMIT,
  PRO_MONTHLY_FAIR_USE_LIMIT,
} from '../shared/constants.ts';
import { evaluationSchema } from '../shared/schemas.ts';
import type { EvaluationResult } from '../shared/types.ts';
import { db, getActiveSubscription } from '../server/db.ts';
import { normalizeAudioBuffer } from '../server/lib/audio/normalize.ts';
import { maskSessionForViewer } from '../server/lib/reportMasking.ts';

function makeSampleEvaluation(overrides: Partial<EvaluationResult> = {}): EvaluationResult {
  return {
    mode: 'evaluate',
    audio_available: true,
    provisional: false,
    confidence: 'high',
    overall_band: 6.5,
    criteria: {
      fluency_coherence: 6.5,
      lexical_resource: 6.5,
      grammatical_range_accuracy: 6.0,
      pronunciation: 6.5,
    },
    top_errors: [
      {
        type: 'grammar',
        user_said: 'I go there yesterday.',
        better: 'I went there yesterday.',
        explanation_fa: 'برای زمان گذشته ساده از شکل گذشته فعل استفاده کنید.',
      },
      {
        type: 'vocabulary',
        user_said: 'very big city',
        better: 'a sprawling metropolis',
        explanation_fa: 'برای تنوع واژگانی از ترکیب‌های دقیق‌تر استفاده کنید.',
      },
      {
        type: 'pronunciation',
        user_said: null,
        better: 'Focus on /w/ vs /v/ distinction.',
        explanation_fa: 'تفکیک صدای w و v در وضوح تلفظ موثر است.',
      },
    ],
    improved_answers: [
      {
        question: 'Tell me about your hometown.',
        sample_band7_answer: 'I grew up in a lively city that blends historic architecture with modern cafes.',
      },
    ],
    next_practice: {
      focus_fa: 'تقویت زمان گذشته ساده و تنوع واژگان',
      drills: [
        'سه خاطره کوتاه را با افعال گذشته ساده ضبط کنید.',
        'پنج صفت جایگزین برای big و good یادداشت و در جمله استفاده کنید.',
        'جملات حاوی صدای w و v را آهسته و سپس با سرعت طبیعی تکرار کنید.',
      ],
    },
    summary_fa: 'عملکرد کلی خوب است (نمره تخمینی).',
    ...overrides,
  };
}

describe('Spexa v2 acceptance tests', () => {
  it('1. enforces transcript-only invariant: !audio_available requires pronunciation=null and provisional=true', () => {
    const invalidNumericPron = makeSampleEvaluation({
      audio_available: false,
      provisional: true,
      criteria: {
        fluency_coherence: 6.0,
        lexical_resource: 6.0,
        grammatical_range_accuracy: 6.0,
        pronunciation: 6.0,
      },
    });
    assert.equal(evaluationSchema.safeParse(invalidNumericPron).success, false);

    const invalidNonProvisional = makeSampleEvaluation({
      audio_available: false,
      provisional: false,
      criteria: {
        fluency_coherence: 6.0,
        lexical_resource: 6.0,
        grammatical_range_accuracy: 6.0,
        pronunciation: null,
      },
    });
    assert.equal(evaluationSchema.safeParse(invalidNonProvisional).success, false);

    const validTranscriptOnly = makeSampleEvaluation({
      audio_available: false,
      provisional: true,
      confidence: 'low',
      criteria: {
        fluency_coherence: 6.0,
        lexical_resource: 6.0,
        grammatical_range_accuracy: 6.0,
        pronunciation: null,
      },
    });
    assert.equal(evaluationSchema.safeParse(validTranscriptOnly).success, true);
  });

  it('2. enforces free aha-moment rule: 1st completed session full, 2nd completed session basic masked', () => {
    const email = `aha-${crypto.randomUUID().slice(0, 8)}@example.test`;
    const user = db.createUser({ name: 'آزمایش', email, passwordHash: 'hashed' });

    const s1 = db.createSession({
      userId: user.id,
      part: 1,
      scenarioId: 'p1-1',
      topicLabelFa: 'شهر محل زندگی',
      firstQuestion: 'Where do you live?',
    });
    const completed1 = db.completeSession(s1.id, makeSampleEvaluation())!;
    assert.equal(completed1.reportTier, 'full');
    const viewed1 = maskSessionForViewer(completed1, false);
    assert.equal(viewed1.reportTier, 'full');
    assert.equal(viewed1.evaluation?.criteria.pronunciation, 6.5);
    assert.equal(viewed1.evaluation?.top_errors.length, 3);
    assert.equal(viewed1.evaluation?.next_practice.drills.length, 3);

    const s2 = db.createSession({
      userId: user.id,
      part: 1,
      scenarioId: 'p1-2',
      topicLabelFa: 'کار',
      firstQuestion: 'What do you do?',
    });
    const completed2 = db.completeSession(s2.id, makeSampleEvaluation())!;
    assert.equal(completed2.reportTier, 'basic');
    const viewed2 = maskSessionForViewer(completed2, false);
    assert.equal(viewed2.reportTier, 'basic');
    assert.equal(viewed2.evaluation?.overall_band, 6.5);
    assert.equal(viewed2.evaluation?.criteria.pronunciation, null);
    assert.equal(viewed2.evaluation?.criteria.fluency_coherence, null);
    assert.equal(viewed2.evaluation?.top_errors.length, 1);
    assert.equal(viewed2.evaluation?.improved_answers.length, 0);
    assert.equal(viewed2.evaluation?.next_practice.drills.length, 0);

    // Once upgraded to Pro, the previously basic session unlocks completely
    const viewed2AsPro = maskSessionForViewer(completed2, true);
    assert.equal(viewed2AsPro.reportTier, 'full');
    assert.equal(viewed2AsPro.evaluation?.criteria.pronunciation, 6.5);
    assert.equal(viewed2AsPro.evaluation?.top_errors.length, 3);
  });

  it('3. verifies free weekly limit (3) and Pro monthly fair-use cap (80) constants', () => {
    assert.equal(FREE_WEEKLY_SESSION_LIMIT, 3);
    assert.equal(PRO_MONTHLY_FAIR_USE_LIMIT, 80);
  });

  it('4. enforces idempotent payment fulfillment and refund cancellation', () => {
    const email = `pay-${crypto.randomUUID().slice(0, 8)}@example.test`;
    const user = db.createUser({ name: 'کاربر پرداخت', email, passwordHash: 'hashed' });
    const token = `ZP-TEST-${crypto.randomUUID().slice(0, 10).toUpperCase()}`;

    db.createPendingPurchase({
      userId: user.id,
      provider: 'zarinpal',
      productId: 'exam_sprint',
      token,
      amountToman: 149000,
    });

    const first = db.fulfillPurchaseIdempotent({
      token,
      refId: 'REF-1001',
      durationDays: 14,
    });
    assert.ok(first);
    assert.equal(first.alreadyFulfilled, false);
    const firstExpiry = first.purchase.expiresAt;

    // Duplicate callback with same token must NOT extend expiration again
    const second = db.fulfillPurchaseIdempotent({
      token,
      refId: 'REF-1001',
      durationDays: 14,
    });
    assert.ok(second);
    assert.equal(second.alreadyFulfilled, true);
    assert.equal(second.purchase.expiresAt, firstExpiry);
    assert.ok(getActiveSubscription(user.id));

    // Refunding must cancel the matching active subscription
    const refunded = db.markPurchaseStatus(token, 'refunded');
    assert.equal(refunded?.status, 'refunded');
    assert.equal(getActiveSubscription(user.id), null);
  });

  it('5. normalizes uploaded audio to 16 kHz mono WAV via ffmpeg and rejects empty buffers', async () => {
    const sampleWav = execFileSync(
      '/usr/bin/ffmpeg',
      ['-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-f', 'wav', 'pipe:1'],
      { stdio: ['ignore', 'pipe', 'ignore'] }
    );
    const normalized = await normalizeAudioBuffer(sampleWav, 'audio/wav');
    assert.equal(normalized.mimeType, 'audio/wav');
    assert.ok(normalized.buffer.length > 1000);
    assert.ok(normalized.durationSec >= 0.8 && normalized.durationSec <= 1.2);

    await assert.rejects(() => normalizeAudioBuffer(Buffer.alloc(0), 'audio/wav'));
  });
});
