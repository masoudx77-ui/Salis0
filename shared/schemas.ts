import { z } from 'zod';

const bandStepSchema = z
  .number()
  .min(0)
  .max(9)
  .refine((val) => Number.isInteger(val * 2), {
    message: 'نمره باید بین ۰ تا ۹ با گام نیم‌نمره‌ای (۰.۵) باشد.',
  });

export const signupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'نام باید حداقل ۲ حرف باشد.')
    .max(60, 'نام بیش از حد طولانی است.'),
  email: z.string().trim().email('لطفاً یک ایمیل معتبر وارد کنید.').toLowerCase(),
  password: z
    .string()
    .min(8, 'رمز عبور باید حداقل ۸ کاراکتر باشد.')
    .max(100, 'رمز عبور بیش از حد طولانی است.'),
});

export const loginSchema = z.object({
  email: z.string().trim().email('ایمیل واردشده معتبر نیست.').toLowerCase(),
  password: z.string().min(1, 'لطفاً رمز عبور خود را وارد کنید.'),
});

export const onboardingSchema = z.object({
  targetBand: z
    .number()
    .min(5, 'نمره هدف باید حداقل ۵ باشد.')
    .max(9, 'نمره هدف حداکثر ۹ است.')
    .refine((val) => Number.isInteger(val * 2), {
      message: 'نمره هدف باید با گام ۰.۵ انتخاب شود.',
    }),
  examDate: z.string().trim().optional().nullable(),
  selfLevel: z.enum(['beginner', 'intermediate', 'upper_intermediate', 'advanced']),
});

export const privacySettingsSchema = z.object({
  keepAudioHistory: z.boolean().optional(),
  privacyNoticeAccepted: z.boolean().optional(),
});

export const evaluationSchema = z
  .object({
    mode: z.literal('evaluate'),
    audio_available: z.boolean(),
    provisional: z.boolean(),
    confidence: z.enum(['low', 'medium', 'high']),
    overall_band: bandStepSchema.nullable(),
    criteria: z.object({
      fluency_coherence: bandStepSchema.nullable(),
      lexical_resource: bandStepSchema.nullable(),
      grammatical_range_accuracy: bandStepSchema.nullable(),
      pronunciation: bandStepSchema.nullable(),
    }),
    top_errors: z
      .array(
        z.object({
          type: z.enum(['grammar', 'vocabulary', 'fluency', 'pronunciation']),
          user_said: z.string().nullable(),
          better: z.string().min(1),
          explanation_fa: z.string().min(1),
        })
      )
      .max(3),
    improved_answers: z
      .array(
        z.object({
          question: z.string().min(1),
          sample_band7_answer: z.string().min(1),
        })
      )
      .max(3),
    next_practice: z.object({
      focus_fa: z.string().min(1),
      drills: z.array(z.string().min(1)).length(3, 'دقیقاً ۳ تمرین روزانه باید وجود داشته باشد.'),
    }),
    summary_fa: z.string().min(1),
  })
  .superRefine((data, ctx) => {
    if (!data.audio_available) {
      if (data.criteria.pronunciation !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'وقتی فایل صوتی در دسترس نیست، نمره تلفظ باید null باشد.',
          path: ['criteria', 'pronunciation'],
        });
      }
      if (!data.provisional) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'وقتی فایل صوتی در دسترس نیست، provisional باید true باشد.',
          path: ['provisional'],
        });
      }
    }
  });

export const startSessionSchema = z.object({
  part: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  scenarioId: z.string().min(1),
  topicLabelFa: z.string().min(1),
  firstQuestion: z.string().min(1),
  cueCard: z
    .object({
      id: z.string(),
      topicEn: z.string(),
      topicFa: z.string(),
      prompt: z.string(),
      bulletPoints: z.array(z.string()),
      followUp: z.string(),
    })
    .optional()
    .nullable(),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('لطفاً یک ایمیل معتبر وارد کنید.').toLowerCase(),
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(10, 'کد بازیابی معتبر نیست.'),
  newPassword: z
    .string()
    .min(8, 'رمز عبور جدید باید حداقل ۸ کاراکتر باشد.')
    .max(100, 'رمز عبور بیش از حد طولانی است.'),
});

export const deleteAccountSchema = z.object({
  password: z.string().min(1, 'برای حذف حساب، وارد کردن رمز عبور الزامی است.'),
});

export const checkoutSchema = z.object({
  plan: z.enum(['pro_monthly', 'pro_yearly', 'exam_sprint']),
  provider: z.enum(['zarinpal', 'bazaar_iab', 'myket_iab']).default('zarinpal'),
});

export const verifyPaymentSchema = z.object({
  token: z.string().trim().min(1).max(512),
  provider: z.enum(['zarinpal', 'bazaar_iab', 'myket_iab']).default('zarinpal'),
  status: z.enum(['OK', 'NOK']).default('OK'),
  productId: z.enum(['pro_monthly', 'pro_yearly', 'exam_sprint']).optional(),
  developerPayload: z.string().trim().max(128).optional(),
});

export const restorePurchasesSchema = z.object({
  provider: z.enum(['bazaar_iab', 'myket_iab']).optional(),
  purchases: z
    .array(
      z.object({
        token: z.string().trim().min(1).max(512),
        sku: z.string().trim().min(1).max(128),
        developerPayload: z.string().trim().max(128).optional(),
      })
    )
    .max(20)
    .optional(),
});

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type OnboardingInput = z.infer<typeof onboardingSchema>;
export type EvaluationOutput = z.infer<typeof evaluationSchema>;
