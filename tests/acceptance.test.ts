import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import {
  EXAM_SPRINT_SESSION_LIMIT,
  FREE_WEEKLY_SESSION_LIMIT,
  PRO_MONTHLY_FAIR_USE_LIMIT,
} from '../shared/constants.ts';
import { evaluationSchema } from '../shared/schemas.ts';
import type { EvaluationResult } from '../shared/types.ts';
import { normalizeAudioBuffer } from '../server/lib/audio/normalize.ts';
import { maskSessionForViewer } from '../server/lib/reportMasking.ts';

// Isolate tests inside a temporary directory so real data/spexa-store.json is never mutated
const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spexa-test-'));
process.env.DATA_DIR = tempDataDir;

const { db, getActiveSubscription, getSessionLimitForUser } = await import('../server/db.ts');
db.resetCacheForTests();

after(() => {
  fs.rmSync(tempDataDir, { recursive: true, force: true });
});

function createMinimalWavBuffer(durationSeconds = 1, sampleRate = 16000): Buffer {
  const numChannels = 1;
  const bitsPerSample = 16;
  const numSamples = Math.floor(sampleRate * durationSeconds);
  const dataSize = numSamples * numChannels * (bitsPerSample / 8);
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16); // PCM chunk size
  buffer.writeUInt16LE(1, 20); // AudioFormat = PCM
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * numChannels * (bitsPerSample / 8), 28); // ByteRate
  buffer.writeUInt16LE(numChannels * (bitsPerSample / 8), 32); // BlockAlign
  buffer.writeUInt16LE(bitsPerSample, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  return buffer;
}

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

  it('3. verifies free weekly (3), exam sprint (40), and Pro monthly (80) caps', () => {
    assert.equal(FREE_WEEKLY_SESSION_LIMIT, 3);
    assert.equal(EXAM_SPRINT_SESSION_LIMIT, 40);
    assert.equal(PRO_MONTHLY_FAIR_USE_LIMIT, 80);
  });

  it('4. enforces idempotent payment fulfillment, sprint cap, and refund cancellation', () => {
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
    assert.equal(getSessionLimitForUser(user.id).monthlyLimit, EXAM_SPRINT_SESSION_LIMIT);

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

  it('5. validates audio in pure TS (no ffmpeg): accepts valid WAV, rejects empty, spoofed, and oversized buffers', async () => {
    const sampleWav = createMinimalWavBuffer(1, 16000);
    const normalized = await normalizeAudioBuffer(sampleWav, 'audio/wav');
    assert.equal(normalized.mimeType, 'audio/wav');
    assert.equal(normalized.buffer.length, sampleWav.length);
    assert.ok(normalized.durationSec >= 0.9 && normalized.durationSec <= 1.1);

    await assert.rejects(() => normalizeAudioBuffer(Buffer.alloc(0), 'audio/wav'));
    await assert.rejects(() =>
      normalizeAudioBuffer(Buffer.from('not-real-audio-bytes-1234567890'), 'audio/wav')
    );
    await assert.rejects(() =>
      normalizeAudioBuffer(Buffer.alloc(10 * 1024 * 1024 + 16), 'audio/wav')
    );
  });

  it('6. supports single-use password reset tokens and full self-service account deletion', () => {
    const email = `sec-${crypto.randomUUID().slice(0, 8)}@example.test`;
    const user = db.createUser({ name: 'امنیت', email, passwordHash: 'old-hash' });

    const token = db.createPasswordResetToken(user.id);
    const consumedUser = db.consumePasswordResetToken(token);
    assert.equal(consumedUser?.id, user.id);
    // Token cannot be reused
    assert.equal(db.consumePasswordResetToken(token), null);

    db.updateUserPassword(user.id, 'new-hash');
    assert.equal(db.findUserById(user.id)?.passwordHash, 'new-hash');

    db.createSession({
      userId: user.id,
      part: 1,
      scenarioId: 'p1-1',
      topicLabelFa: 'تست حذف',
      firstQuestion: 'Hello?',
    });
    assert.equal(db.deleteUserAndData(user.id), true);
    assert.equal(db.findUserById(user.id), null);
    assert.equal(db.listUserSessions(user.id).length, 0);
  });

  it('7. verifies Myket purchases server-side, checks purchaseState and developerPayload, and rejects cancelled/unconfigured calls', async () => {
    const { config } = await import('../server/config.ts');
    const { MyketIabAdapter } = await import('../server/lib/payments/myketIabAdapter.ts');
    const adapter = new MyketIabAdapter();

    const prevPkg = config.myketPackageName;
    const prevToken = config.myketAccessToken;
    const prevFetch = globalThis.fetch;

    try {
      // Unconfigured adapter fails closed
      config.myketPackageName = '';
      config.myketAccessToken = '';
      const unconf = await adapter.verifyPayment({
        authority: 'mk-tok-1',
        amountToman: 290000,
        status: 'OK',
        productId: 'spexa_pro_monthly',
      });
      assert.equal(unconf.verified, false);

      // Cancelled status rejected without calling network
      config.myketPackageName = 'ir.spexa.app';
      config.myketAccessToken = 'test-myket-secret';
      const cancelled = await adapter.verifyPayment({
        authority: 'mk-tok-2',
        amountToman: 290000,
        status: 'NOK',
        productId: 'spexa_pro_monthly',
      });
      assert.equal(cancelled.verified, false);

      // Mock valid Myket REST API response
      let capturedUrl = '';
      let capturedHeader = '';
      globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
        capturedUrl = String(url);
        capturedHeader = new Headers(init?.headers).get('X-Access-Token') || '';
        return new Response(
          JSON.stringify({
            purchaseState: 0,
            consumptionState: 0,
            developerPayload: 'spexa:u1:sig123',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof fetch;

      const okRes = await adapter.verifyPayment({
        authority: 'mk-tok-valid-12345',
        amountToman: 290000,
        status: 'OK',
        productId: 'spexa_pro_monthly',
        expectedDeveloperPayload: 'spexa:u1:sig123',
      });
      assert.equal(okRes.verified, true);
      assert.ok(capturedUrl.includes('developer.myket.ir'));
      assert.ok(capturedUrl.includes('spexa_pro_monthly'));
      assert.equal(capturedHeader, 'test-myket-secret');

      // Mismatched developerPayload must be rejected
      const mismatchRes = await adapter.verifyPayment({
        authority: 'mk-tok-valid-12345',
        amountToman: 290000,
        status: 'OK',
        productId: 'spexa_pro_monthly',
        expectedDeveloperPayload: 'spexa:other-user:sig999',
      });
      assert.equal(mismatchRes.verified, false);

      // purchaseState === 1 (cancelled/failed) must be rejected
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ purchaseState: 1 }), { status: 200 })) as typeof fetch;
      const failedState = await adapter.verifyPayment({
        authority: 'mk-tok-refunded',
        amountToman: 290000,
        status: 'OK',
        productId: 'spexa_pro_monthly',
      });
      assert.equal(failedState.verified, false);
    } finally {
      config.myketPackageName = prevPkg;
      config.myketAccessToken = prevToken;
      globalThis.fetch = prevFetch;
    }
  });

  it('8. verifies Cafe Bazaar purchases via OAuth2 refresh_token exchange and rejects refunded items', async () => {
    const { config } = await import('../server/config.ts');
    const { BazaarIabAdapter, resetBazaarTokenCache } = await import(
      '../server/lib/payments/bazaarIabAdapter.ts'
    );
    const adapter = new BazaarIabAdapter();

    const prevPkg = config.bazaarPackageName;
    const prevClient = config.bazaarClientId;
    const prevSecret = config.bazaarClientSecret;
    const prevRefresh = config.bazaarRefreshToken;
    const prevFetch = globalThis.fetch;

    try {
      resetBazaarTokenCache();
      config.bazaarPackageName = 'ir.spexa.app';
      config.bazaarClientId = 'cid';
      config.bazaarClientSecret = 'csecret';
      config.bazaarRefreshToken = 'rtok';

      let tokenCalls = 0;
      let validateAuth = '';
      globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
        const u = String(url);
        if (u.includes('/devapi/v2/auth/token/')) {
          tokenCalls += 1;
          return new Response(
            JSON.stringify({ access_token: 'bz-access-999', expires_in: 3600 }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        validateAuth = new Headers(init?.headers).get('Authorization') || '';
        return new Response(
          JSON.stringify({
            purchaseState: 0,
            consumptionState: 1,
            developerPayload: 'spexa:u2:abc',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof fetch;

      const first = await adapter.verifyPayment({
        authority: 'bz-tok-123456',
        amountToman: 149000,
        status: 'OK',
        productId: 'spexa_exam_sprint_14d',
        expectedDeveloperPayload: 'spexa:u2:abc',
      });
      assert.equal(first.verified, true);
      assert.equal(tokenCalls, 1);
      assert.equal(validateAuth, 'Bearer bz-access-999');

      // Second verification reuses cached access token
      const second = await adapter.verifyPayment({
        authority: 'bz-tok-654321',
        amountToman: 149000,
        status: 'OK',
        productId: 'spexa_exam_sprint_14d',
        expectedDeveloperPayload: 'spexa:u2:abc',
      });
      assert.equal(second.verified, true);
      assert.equal(tokenCalls, 1);

      // Refunded purchaseState === 1 must be rejected
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ purchaseState: 1 }), { status: 200 })) as typeof fetch;
      const refunded = await adapter.verifyPayment({
        authority: 'bz-tok-ref',
        amountToman: 149000,
        status: 'OK',
        productId: 'spexa_exam_sprint_14d',
      });
      assert.equal(refunded.verified, false);
    } finally {
      resetBazaarTokenCache();
      config.bazaarPackageName = prevPkg;
      config.bazaarClientId = prevClient;
      config.bazaarClientSecret = prevSecret;
      config.bazaarRefreshToken = prevRefresh;
      globalThis.fetch = prevFetch;
    }
  });
});
