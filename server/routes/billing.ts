import { Router } from 'express';
import { z } from 'zod';
import { PRICING_PLANS, type PaidPlanId } from '../../shared/constants.ts';
import { checkoutSchema, verifyPaymentSchema } from '../../shared/schemas.ts';
import { requireAuth, type AuthedRequest } from '../auth.ts';
import { config } from '../config.ts';
import { db, toPublicUser } from '../db.ts';
import { AdminManualAdapter } from '../lib/payments/adminManualAdapter.ts';
import { BazaarIabAdapter } from '../lib/payments/bazaarIabAdapter.ts';
import { ZarinPalAdapter } from '../lib/payments/zarinpalAdapter.ts';

export const billingRouter = Router();

const zarinpalAdapter = new ZarinPalAdapter();
const bazaarAdapter = new BazaarIabAdapter();
const adminManualAdapter = new AdminManualAdapter();

billingRouter.use(requireAuth);

billingRouter.post('/checkout', async (req: AuthedRequest, res) => {
  const parsed = checkoutSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'طرح انتخابی یا روش پرداخت معتبر نیست.' });
    return;
  }

  const plan = PRICING_PLANS.find((p) => p.id === parsed.data.plan);
  if (!plan || plan.id === 'free') {
    res.status(400).json({ error: 'طرح انتخابی قابل خرید نیست.' });
    return;
  }

  const provider =
    parsed.data.provider === 'bazaar_iab' ? bazaarAdapter : zarinpalAdapter;

  const baseUrl = config.appUrl || `${req.protocol}://${req.get('host')}`;

  try {
    const result = await provider.requestPayment({
      userId: req.user!.id,
      email: req.user!.email,
      plan: plan.id,
      amountToman: plan.priceToman,
      description: `اشتراک ${plan.nameFa} — Spexa`,
      callbackUrl: `${baseUrl}/pricing`,
    });

    if (result.mode === 'bazaar_iab_stub') {
      res.json({
        provider: provider.id,
        mode: result.mode,
        authority: result.authority,
        sku: plan.sku,
        paymentUrl: result.paymentUrl,
        messageFa: result.messageFa,
      });
      return;
    }

    db.createPendingPurchase({
      userId: req.user!.id,
      provider: 'zarinpal',
      productId: plan.id as PaidPlanId,
      token: result.authority,
      amountToman: plan.priceToman,
    });

    res.json({
      provider: provider.id,
      mode: result.mode,
      authority: result.authority,
      amountToman: plan.priceToman,
      plan: plan.id,
      paymentUrl: result.paymentUrl,
      messageFa: result.messageFa,
    });
  } catch (err) {
    res.status(503).json({
      error: err instanceof Error ? err.message : 'اتصال به درگاه پرداخت برقرار نشد.',
    });
  }
});

billingRouter.post('/verify', async (req: AuthedRequest, res) => {
  const normalizedBody = {
    ...req.body,
    token: req.body?.token || req.body?.authority,
  };
  const parsed = verifyPaymentSchema.safeParse(normalizedBody);
  if (!parsed.success) {
    res.status(400).json({ error: 'اطلاعات تایید پرداخت معتبر نیست.' });
    return;
  }

  // Bazaar IAB server-side verification path
  if (parsed.data.provider === 'bazaar_iab') {
    const productId = parsed.data.productId;
    const plan = PRICING_PLANS.find((p) => p.id === productId);
    if (!plan || plan.id === 'free') {
      res.status(400).json({ error: 'شناسه محصول کافه‌بازار معتبر نیست.' });
      return;
    }

    const existing = db.findPurchaseByToken(parsed.data.token);
    if (existing && existing.userId !== req.user!.id) {
      res.status(403).json({ error: 'این توکن خرید متعلق به حساب شما نیست.' });
      return;
    }
    if (existing?.status === 'verified') {
      res.json({
        verified: true,
        alreadyFulfilled: true,
        refId: existing.refId,
        messageFa: 'این خرید قبلاً تایید و اشتراک فعال شده است.',
        user: toPublicUser(req.user!),
      });
      return;
    }

    const verify = await bazaarAdapter.verifyPayment({
      authority: parsed.data.token,
      amountToman: plan.priceToman,
      status: parsed.data.status,
      productId: plan.sku,
    });

    if (!verify.verified) {
      res.status(400).json({
        verified: false,
        refId: null,
        messageFa: verify.messageFa,
        user: toPublicUser(req.user!),
      });
      return;
    }

    db.createPendingPurchase({
      userId: req.user!.id,
      provider: 'bazaar_iab',
      productId: plan.id as PaidPlanId,
      token: parsed.data.token,
      amountToman: plan.priceToman,
    });

    db.fulfillPurchaseIdempotent({
      token: parsed.data.token,
      refId: verify.refId || `BZ-${Date.now()}`,
      durationDays: plan.durationDays,
    });

    const freshUser = db.findUserById(req.user!.id)!;
    res.json({
      verified: true,
      alreadyFulfilled: false,
      refId: verify.refId,
      messageFa: verify.messageFa,
      user: toPublicUser(freshUser),
    });
    return;
  }

  // ZarinPal verification path (strictly idempotent)
  const pending = db.findPurchaseByToken(parsed.data.token);
  if (!pending || pending.userId !== req.user!.id) {
    res.status(404).json({ error: 'تراکنش مورد نظر برای این حساب یافت نشد.' });
    return;
  }

  if (pending.status === 'verified') {
    res.json({
      verified: true,
      alreadyFulfilled: true,
      refId: pending.refId,
      messageFa: 'این تراکنش قبلاً تایید و اشتراک فعال شده است.',
      user: toPublicUser(req.user!),
    });
    return;
  }

  const verify = await zarinpalAdapter.verifyPayment({
    authority: parsed.data.token,
    amountToman: pending.amountToman,
    status: parsed.data.status,
  });

  if (!verify.verified) {
    db.markPurchaseStatus(pending.token, 'cancelled');
    res.json({
      verified: false,
      refId: null,
      messageFa: verify.messageFa,
      user: toPublicUser(req.user!),
    });
    return;
  }

  const plan = PRICING_PLANS.find((p) => p.id === pending.productId);
  const fulfilled = db.fulfillPurchaseIdempotent({
    token: pending.token,
    refId: verify.refId || `REF-${Date.now()}`,
    durationDays: plan?.durationDays || 30,
  });

  const freshUser = db.findUserById(req.user!.id)!;
  res.json({
    verified: true,
    alreadyFulfilled: Boolean(fulfilled?.alreadyFulfilled),
    refId: verify.refId,
    messageFa: verify.messageFa,
    user: toPublicUser(freshUser),
  });
});

billingRouter.post('/restore', (req: AuthedRequest, res) => {
  const purchases = db.listUserPurchases(req.user!.id).filter((p) => p.status === 'verified');
  res.json({
    purchases,
    messageFa:
      purchases.length > 0
        ? 'خریدهای تاییدشده حساب شما بازیابی و همگام‌سازی شدند.'
        : 'خرید فعالی برای بازیابی یافت نشد.',
    user: toPublicUser(req.user!),
  });
});

billingRouter.post('/refund', (req: AuthedRequest, res) => {
  if (!adminManualAdapter.canActivate(req.user!.role)) {
    res.status(403).json({ error: 'عملیات بازپرداخت فقط توسط مدیر سیستم مجاز است.' });
    return;
  }

  const parsed = z.object({ token: z.string().min(1) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'کد تراکنش معتبر نیست.' });
    return;
  }

  const purchase = db.findPurchaseByToken(parsed.data.token);
  if (!purchase || (purchase.userId !== req.user!.id && req.user!.role !== 'admin')) {
    res.status(404).json({ error: 'تراکنش یافت نشد.' });
    return;
  }

  const updated = db.markPurchaseStatus(purchase.token, 'refunded');
  const freshUser = db.findUserById(purchase.userId)!;
  res.json({
    ok: true,
    purchase: updated,
    messageFa: 'تراکنش بازپرداخت شد و اشتراک مرتبط لغو گردید.',
    user: toPublicUser(freshUser),
  });
});

billingRouter.post('/admin/activate', (req: AuthedRequest, res) => {
  if (!adminManualAdapter.canActivate(req.user!.role)) {
    res.status(403).json({ error: 'فعال‌سازی دستی فقط در محیط توسعه مجاز است.' });
    return;
  }

  const requestedPlan: PaidPlanId =
    req.body?.plan === 'pro_yearly'
      ? 'pro_yearly'
      : req.body?.plan === 'exam_sprint'
        ? 'exam_sprint'
        : 'pro_monthly';
  const { plan } = adminManualAdapter.activate(req.user!.id, requestedPlan);
  const freshUser = db.findUserById(req.user!.id)!;

  res.json({
    ok: true,
    messageFa: `اشتراک ${plan.nameFa} به‌صورت آزمایشی (توسعه) فعال شد.`,
    user: toPublicUser(freshUser),
  });
});
