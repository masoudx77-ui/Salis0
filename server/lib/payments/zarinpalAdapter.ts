import crypto from 'node:crypto';
import { config } from '../../config.ts';
import type {
  PaymentProvider,
  PaymentRequestInput,
  PaymentRequestResult,
  PaymentVerifyInput,
  PaymentVerifyResult,
} from './types.ts';

function getZarinPalBaseUrl(): string {
  return config.zarinpalSandbox
    ? 'https://sandbox.zarinpal.com/pg'
    : 'https://payment.zarinpal.com/pg';
}

function hasRealMerchantId(): boolean {
  return Boolean(
    config.zarinpalMerchantId &&
      config.zarinpalMerchantId !== '00000000-0000-0000-0000-000000000000'
  );
}

export class ZarinPalAdapter implements PaymentProvider {
  readonly id = 'zarinpal_sandbox' as const;

  async requestPayment(input: PaymentRequestInput): Promise<PaymentRequestResult> {
    const amountRial = input.amountToman * 10;
    const base = getZarinPalBaseUrl();

    if (hasRealMerchantId()) {
      try {
        const res = await fetch(`${base}/v4/payment/request.json`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            merchant_id: config.zarinpalMerchantId,
            amount: amountRial,
            description: input.description,
            callback_url: input.callbackUrl,
            metadata: { email: input.email },
          }),
        });
        const data = (await res.json()) as {
          data?: { code?: number; authority?: string };
        };
        if (res.ok && data?.data?.code === 100 && data.data.authority) {
          return {
            authority: data.data.authority,
            paymentUrl: `${base}/StartPay/${data.data.authority}`,
            mode: 'zarinpal_sandbox_live',
          };
        }
      } catch {
        // Fall through to local sandbox in dev/sandbox mode only
      }
    }

    if (!config.zarinpalSandbox && config.nodeEnv === 'production') {
      throw new Error('تنظیمات درگاه پرداخت زرین‌پال روی سرور تکمیل نشده است.');
    }

    const localAuthority = `ZP-SBX-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
    return {
      authority: localAuthority,
      paymentUrl: `/pricing?sandboxAuthority=${encodeURIComponent(localAuthority)}`,
      mode: 'zarinpal_sandbox_local',
      messageFa: 'حالت آزمایشی داخلی زرین‌پال فعال است. می‌توانید تایید یا لغو پرداخت را شبیه‌سازی کنید.',
    };
  }

  async verifyPayment(input: PaymentVerifyInput): Promise<PaymentVerifyResult> {
    if (input.status !== 'OK') {
      return {
        verified: false,
        refId: null,
        messageFa: 'پرداخت توسط کاربر لغو شد.',
      };
    }

    const base = getZarinPalBaseUrl();
    if (!input.authority.startsWith('ZP-SBX-') && hasRealMerchantId()) {
      try {
        const res = await fetch(`${base}/v4/payment/verify.json`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            merchant_id: config.zarinpalMerchantId,
            amount: input.amountToman * 10,
            authority: input.authority,
          }),
        });
        const data = (await res.json()) as {
          data?: { code?: number; ref_id?: number };
        };
        // ZarinPal codes: 100 = newly verified, 101 = already verified (idempotent)
        if (res.ok && (data?.data?.code === 100 || data?.data?.code === 101)) {
          return {
            verified: true,
            refId: String(data.data.ref_id || Date.now()),
            messageFa: 'پرداخت با موفقیت در درگاه زرین‌پال تایید شد.',
          };
        }
        return {
          verified: false,
          refId: null,
          messageFa: 'تایید تراکنش در درگاه زرین‌پال ناموفق بود.',
        };
      } catch {
        return {
          verified: false,
          refId: null,
          messageFa: 'ارتباط با درگاه زرین‌پال برقرار نشد.',
        };
      }
    }

    if (!config.zarinpalSandbox && config.nodeEnv === 'production') {
      return {
        verified: false,
        refId: null,
        messageFa: 'درگاه پرداخت در محیط عملیاتی پیکربندی نشده است.',
      };
    }

    return {
      verified: true,
      refId: `SBX-${crypto.randomInt(100000, 999999)}`,
      messageFa: 'تراکنش آزمایشی با موفقیت تایید و اشتراک فعال شد.',
    };
  }
}
