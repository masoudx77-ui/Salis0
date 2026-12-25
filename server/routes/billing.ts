import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { PRICING_PLANS, type PaidPlanId } from '../../shared/constants.ts';
import {
  checkoutSchema,
  restorePurchasesSchema,
  verifyPaymentSchema,
} from '../../shared/schemas.ts';
import { requireAuth, type AuthedRequest } from '../auth.ts';
import { config } from '../config.ts';
import { db, toPublicUser } from '../db.ts';
import { AdminManualAdapter } from '../lib/payments/adminManualAdapter.ts';
import { BazaarIabAdapter } from '../lib/payments/bazaarIabAdapter.ts';
import { MyketIabAdapter } from '../lib/payments/myketIabAdapter.ts';
import { ZarinPalAdapter } from '../lib/payments/zarinpalAdapter.ts';

export const billingRouter = Router();

const zarinpalAdapter = new ZarinPalAdapter();
const bazaarAdapter = new BazaarIabAdapter();
const myketAdapter = new MyketIabAdapter();
const adminManualAdapter = new AdminManualAdapter();

function createDeveloperPayload(userId: string, sku: string): string {
  const sig = crypto
    .createHmac('sha256', config.jwtSecret)
    .update(`${userId}:${sku}`)
    .digest('hex')
    .slice(0, 24);
  return `spexa:${userId}:${sig}`;
}

function getStoreAdapter(provider: 'bazaar_iab' | 'myket_iab') {
  return provider === 'myket_iab' ? myketAdapter : bazaarAdapter;
}

function getStorePrefix(provider: 'bazaar_iab' | 'myket_iab'): string {
  return provider === 'myket_iab' ? 'MK' : 'BZ';
}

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
    parsed.data.provider === 'myket_iab'
      ? myketAdapter
      : parsed.data.provider === 'bazaar_iab'
        ? bazaarAdapter
        : zarinpalAdapter;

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

    if (result.mode === 'bazaar_iab_stub' || result.mode === 'myket_iab_stub') {
      const storeProvider = provider.id === 'myket_iab' ? 'myket_iab' : 'bazaar_iab';
      res.json({
        provider: storeProvider,
        mode: result.mode,
        configured: getStoreAdapter(storeProvider).isConfigured,
        authority: result.authority,
        sku: plan.sku,
        plan: plan.id,
        consumable: Boolean(plan.consumable),
        developerPayload: createDeveloperPayload(req.user!.id, plan.sku),
        paymentUrl: '',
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

  // Android Store In-App Billing verification path (Cafe Bazaar & Myket)
  if (parsed.data.provider === 'bazaar_iab' || parsed.data.provider === 'myket_iab') {
    const storeProvider = parsed.data.provider;
    const plan = PRICING_PLANS.find((p) => p.id === parsed.data.productId);
    if (!plan || plan.id === 'free') {
      res.status(400).json({ error: 'شناسه محصول فروشگاه معتبر نیست.' });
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
        shouldConsume: Boolean(plan.consumable),
        sku: plan.sku,
        refId: existing.refId,
        messageFa: 'این خرید قبلاً تایید و اشتراک فعال شده است.',
        user: toPublicUser(req.user!),
      });
      return;
    }

    const adapter = getStoreAdapter(storeProvider);
    const verify = await adapter.verifyPayment({
      authority: parsed.data.token,
      amountToman: plan.priceToman,
      status: parsed.data.status,
      productId: plan.sku,
      expectedDeveloperPayload: createDeveloperPayload(req.user!.id, plan.sku),
    });

    if (!verify.verified) {
      res.status(400).json({
        verified: false,
        shouldConsume: false,
        refId: null,
        messageFa: verify.messageFa,
        user: toPublicUser(req.user!),
      });
      return;
    }

    db.createPendingPurchase({
      userId: req.user!.id,
      provider: storeProvider,
      productId: plan.id as PaidPlanId,
      token: parsed.data.token,
      amountToman: plan.priceToman,
    });

    const prefix = getStorePrefix(storeProvider);
    db.fulfillPurchaseIdempotent({
      token: parsed.data.token,
      refId: verify.refId || `${prefix}-${Date.now()}`,
      durationDays: plan.durationDays,
    });

    const freshUser = db.findUserById(req.user!.id)!;
    res.json({
      verified: true,
      alreadyFulfilled: false,
      shouldConsume: Boolean(plan.consumable),
      sku: plan.sku,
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

billingRouter.post('/restore', async (req: AuthedRequest, res) => {
  const parsed = restorePurchasesSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'اطلاعات بازیابی خرید معتبر نیست.' });
    return;
  }

  let newlyVerifiedCount = 0;
  const consumeTargets: Array<{ sku: string; token: string }> = [];

  // When an Android store APK sends owned purchases from Bazaar/Myket, verify each server-side
  if (parsed.data.provider && parsed.data.purchases?.length) {
    const storeProvider = parsed.data.provider;
    const adapter = getStoreAdapter(storeProvider);
    const prefix = getStorePrefix(storeProvider);

    for (const item of parsed.data.purchases) {
      const plan = PRICING_PLANS.find((p) => p.sku === item.sku && p.id !== 'free');
      if (!plan) continue;

      const existing = db.findPurchaseByToken(item.token);
      if (existing) {
        if (existing.userId === req.user!.id && existing.status === 'verified' && plan.consumable) {
          consumeTargets.push({ sku: plan.sku, token: item.token });
        }
        continue;
      }

      const verify = await adapter.verifyPayment({
        authority: item.token,
        amountToman: plan.priceToman,
        status: 'OK',
        productId: plan.sku,
        expectedDeveloperPayload: createDeveloperPayload(req.user!.id, plan.sku),
      });

      if (!verify.verified) continue;

      db.createPendingPurchase({
        userId: req.user!.id,
        provider: storeProvider,
        productId: plan.id as PaidPlanId,
        token: item.token,
        amountToman: plan.priceToman,
      });

      db.fulfillPurchaseIdempotent({
        token: item.token,
        refId: verify.refId || `${prefix}-${Date.now()}`,
        durationDays: plan.durationDays,
      });
      newlyVerifiedCount += 1;
      if (plan.consumable) {
        consumeTargets.push({ sku: plan.sku, token: item.token });
      }
    }
  }

  const purchases = db.listUserPurchases(req.user!.id).filter((p) => p.status === 'verified');
  const freshUser = db.findUserById(req.user!.id)!;

  res.json({
    purchases,
    newlyVerifiedCount,
    consumeTargets,
    messageFa:
      newlyVerifiedCount > 0
        ? `${newlyVerifiedCount} خرید تاییدنشده بازیابی و روی حساب شما فعال شد.`
        : purchases.length > 0
          ? 'خریدهای تاییدشده حساب شما بازیابی و همگام‌سازی شدند.'
          : 'خرید فعالی برای بازیابی یافت نشد.',
    user: toPublicUser(freshUser),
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
