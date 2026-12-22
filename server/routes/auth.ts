import { Router } from 'express';
import {
  loginSchema,
  onboardingSchema,
  privacySettingsSchema,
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
import { db, toPublicUser } from '../db.ts';

export const authRouter = Router();

authRouter.post('/signup', async (req, res) => {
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

authRouter.post('/login', async (req, res) => {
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
