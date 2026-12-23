import { Router } from 'express';
import {
  deleteAccountSchema,
  forgotPasswordSchema,
  loginSchema,
  onboardingSchema,
  privacySettingsSchema,
  resetPasswordSchema,
  signupSchema,
} from '../../shared/schemas.ts';
import {
  clearAuthCookie,
  hashPassword,
  requireAuth,
  setAuthCookie,
  signAuthToken,
  verifyPassword,
  type AuthedRequest,
} from '../auth.ts';
import { config } from '../config.ts';
import { db, toPublicUser } from '../db.ts';
import { rateLimitAuth } from '../middleware/rateLimit.ts';

export const authRouter = Router();

authRouter.post('/signup', rateLimitAuth(10), async (req, res) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message || 'اطلاعات واردشده معتبر نیست.';
    res.status(400).json({ error: firstIssue });
    return;
  }

  const existing = db.findUserByEmail(parsed.data.email);
  if (existing) {
    res.status(409).json({ error: 'این ایمیل قبلاً ثبت شده است. می‌توانید وارد حساب خود شوید.' });
    return;
  }

  const passwordHash = await hashPassword(parsed.data.password);
  const user = db.createUser({
    name: parsed.data.name,
    email: parsed.data.email,
    passwordHash,
  });

  const token = signAuthToken(user);
  setAuthCookie(res, token);
  res.status(201).json({ user: toPublicUser(user), token });
});

authRouter.post('/login', rateLimitAuth(12), async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message || 'ایمیل یا رمز عبور معتبر نیست.';
    res.status(400).json({ error: firstIssue });
    return;
  }

  const user = db.findUserByEmail(parsed.data.email);
  if (!user) {
    res.status(401).json({ error: 'ایمیل یا رمز عبور اشتباه است.' });
    return;
  }

  const valid = await verifyPassword(parsed.data.password, user.passwordHash);
  if (!valid) {
    res.status(401).json({ error: 'ایمیل یا رمز عبور اشتباه است.' });
    return;
  }

  const token = signAuthToken(user);
  setAuthCookie(res, token);
  res.json({ user: toPublicUser(user), token });
});

authRouter.post('/logout', (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

authRouter.post('/forgot-password', rateLimitAuth(6), (req, res) => {
  const parsed = forgotPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'لطفاً یک ایمیل معتبر وارد کنید.' });
    return;
  }

  const user = db.findUserByEmail(parsed.data.email);
  // Always return a neutral message to prevent email enumeration
  const baseResponse: { ok: true; messageFa: string; devResetToken?: string } = {
    ok: true,
    messageFa: 'اگر این ایمیل در سامانه ثبت شده باشد، کد بازیابی رمز عبور آماده شده است.',
  };

  if (user) {
    const resetToken = db.createPasswordResetToken(user.id, 30);
    // In local/non-production preview (where no SMTP server is connected), return token for testing only.
    if (config.nodeEnv !== 'production') {
      baseResponse.devResetToken = resetToken;
    }
  }

  res.json(baseResponse);
});

authRouter.post('/reset-password', rateLimitAuth(8), async (req, res) => {
  const parsed = resetPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message || 'اطلاعات بازیابی رمز معتبر نیست.';
    res.status(400).json({ error: firstIssue });
    return;
  }

  const user = db.consumePasswordResetToken(parsed.data.token);
  if (!user) {
    res.status(400).json({ error: 'کد بازیابی نامعتبر یا منقضی شده است.' });
    return;
  }

  const passwordHash = await hashPassword(parsed.data.newPassword);
  db.updateUserPassword(user.id, passwordHash);

  res.json({
    ok: true,
    messageFa: 'رمز عبور شما با موفقیت تغییر کرد. اکنون می‌توانید وارد شوید.',
  });
});

authRouter.get('/me', (req: AuthedRequest, res) => {
  if (!req.user) {
    res.json({ user: null });
    return;
  }
  res.json({ user: toPublicUser(req.user) });
});

authRouter.post('/onboarding', requireAuth, (req: AuthedRequest, res) => {
  const parsed = onboardingSchema.safeParse(req.body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message || 'اطلاعات هدف آزمون معتبر نیست.';
    res.status(400).json({ error: firstIssue });
    return;
  }

  const updated = db.updateUserOnboarding(req.user!.id, {
    targetBand: parsed.data.targetBand,
    examDate: parsed.data.examDate || null,
    selfLevel: parsed.data.selfLevel,
  });

  if (!updated) {
    res.status(404).json({ error: 'کاربر یافت نشد.' });
    return;
  }

  res.json({ user: toPublicUser(updated) });
});

authRouter.post('/settings', requireAuth, (req: AuthedRequest, res) => {
  const parsed = privacySettingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'تنظیمات حریم خصوصی معتبر نیست.' });
    return;
  }

  const updated = db.updateUserPrivacySettings(req.user!.id, parsed.data);
  if (!updated) {
    res.status(404).json({ error: 'کاربر یافت نشد.' });
    return;
  }

  res.json({ user: toPublicUser(updated) });
});

authRouter.delete('/account', requireAuth, rateLimitAuth(6), async (req: AuthedRequest, res) => {
  const parsed = deleteAccountSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'برای حذف حساب، وارد کردن رمز عبور الزامی است.' });
    return;
  }

  const valid = await verifyPassword(parsed.data.password, req.user!.passwordHash);
  if (!valid) {
    res.status(401).json({ error: 'رمز عبور واردشده اشتباه است.' });
    return;
  }

  db.deleteUserAndData(req.user!.id);
  clearAuthCookie(res);
  res.json({
    ok: true,
    messageFa: 'حساب کاربری و تمام اطلاعات مرتبط با آن با موفقیت حذف شدند.',
  });
});
