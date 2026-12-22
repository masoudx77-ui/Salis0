import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  evaluationSchema,
  loginSchema,
  onboardingSchema,
  signupSchema,
} from '../shared/schemas.ts';

describe('Zod evaluationSchema (v2)', () => {
  it('accepts valid audio-aware estimated band evaluation with pronunciation score and 3 drills', () => {
    const sample = {
      mode: 'evaluate' as const,
      audio_available: true,
      provisional: false,
      confidence: 'high' as const,
      overall_band: 6.5,
      criteria: {
        fluency_coherence: 6.5,
        lexical_resource: 6.0,
        grammatical_range_accuracy: 6.5,
        pronunciation: 7.0,
      },
      summary_fa: 'نمره تخمینی بر اساس فایل صوتی محاسبه شده است.',
      top_errors: [
        {
          type: 'grammar' as const,
          user_said: 'I am living here since three years.',
          better: 'I have been living here for three years.',
          explanation_fa: 'برای بازه زمانی از for و زمان حال کامل استمراری استفاده کنید.',
        },
      ],
      improved_answers: [
        {
          question: 'Where do you live?',
          sample_band7_answer: 'I have been living in Tehran for nearly five years.',
        },
      ],
      next_practice: {
        focus_fa: 'تمرین حروف اضافه زمانی و زمان حال کامل',
        drills: [
          'سه جمله درباره سابقه کار یا تحصیل خود با for و since بسازید.',
          'پاسخ‌های روزمره خود را با یک مثال مشخص گسترش دهید.',
          'تلفظ خوشه‌های صامت ابتدای کلمات انگلیسی را تمرین کنید.',
        ],
      },
    };

    const res = evaluationSchema.safeParse(sample);
    assert.equal(res.success, true);
  });

  it('accepts transcript-only evaluation when pronunciation is null and provisional is true', () => {
    const sample = {
      mode: 'evaluate' as const,
      audio_available: false,
      provisional: true,
      confidence: 'low' as const,
      overall_band: 6.0,
      criteria: {
        fluency_coherence: 6.0,
        lexical_resource: 6.0,
        grammatical_range_accuracy: 5.5,
        pronunciation: null,
      },
      summary_fa: 'صوت در دسترس نبود، بنابراین ارزیابی موقتی است.',
      top_errors: [],
      improved_answers: [],
      next_practice: {
        focus_fa: 'تمرین گسترش پاسخ‌ها با مثال مشخص',
        drills: [
          'پاسخ‌های کوتاه خود را به سه جمله پیوسته تبدیل کنید.',
          'از پیونددهنده‌های طبیعی مانند because و for example استفاده کنید.',
          'جلسه بعدی را حتماً با میکروفون ضبط کنید تا تلفظ ارزیابی شود.',
        ],
      },
    };

    const res = evaluationSchema.safeParse(sample);
    assert.equal(res.success, true);
  });

  it('rejects non-0.5 band increments, out-of-range scores, and invalid drill count', () => {
    const invalid = {
      mode: 'evaluate' as const,
      audio_available: true,
      provisional: false,
      confidence: 'medium' as const,
      overall_band: 6.3,
      criteria: {
        fluency_coherence: 9.5,
        lexical_resource: 6.0,
        grammatical_range_accuracy: 6.0,
        pronunciation: 6.0,
      },
      summary_fa: 'خلاصه',
      top_errors: [],
      improved_answers: [],
      next_practice: {
        focus_fa: 'تمرین',
        drills: ['یک تمرین'],
      },
    };

    const res = evaluationSchema.safeParse(invalid);
    assert.equal(res.success, false);
  });
});

describe('Auth & Onboarding schemas', () => {
  it('validates signup and rejects short passwords', () => {
    assert.equal(
      signupSchema.safeParse({
        name: 'سارا',
        email: 'sara@example.com',
        password: 'strongpassword',
      }).success,
      true
    );
    assert.equal(
      signupSchema.safeParse({
        name: 'سارا',
        email: 'sara@example.com',
        password: '123',
      }).success,
      false
    );
  });

  it('validates login and onboarding band steps', () => {
    assert.equal(loginSchema.safeParse({ email: 'bad-email', password: 'pw' }).success, false);
    assert.equal(
      onboardingSchema.safeParse({
        targetBand: 7.0,
        examDate: '2027-02-15',
        selfLevel: 'intermediate',
      }).success,
      true
    );
    assert.equal(
      onboardingSchema.safeParse({
        targetBand: 6.7,
        selfLevel: 'intermediate',
      }).success,
      false
    );
  });
});
