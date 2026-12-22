import crypto from 'node:crypto';
import { config } from '../../config.ts';
import type {
  PaymentProvider,
  PaymentRequestInput,
  PaymentRequestResult,
  PaymentVerifyInput,
  PaymentVerifyResult,
} from './types.ts';

export interface BazaarVerifyInput extends PaymentVerifyInput {
  productId?: string;
}

/**
 * Cafe Bazaar In-App Billing (IAB) server-side verification adapter.
 * When packaged as a Bazaar Android APK (VITE_CHANNEL=bazaar), the client
 * obtains a purchase token via the native Bazaar Billing plugin and sends it
 * to POST /api/billing/verify for authoritative server-side verification.
 */
export class BazaarIabAdapter implements PaymentProvider {
  readonly id = 'bazaar_iab' as const;

  get isConfigured(): boolean {
    return Boolean(config.bazaarPackageName && config.bazaarApiKey);
  }

  async requestPayment(input: PaymentRequestInput): Promise<PaymentRequestResult> {
    const token = `BZ-PENDING-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    return {
      authority: token,
      paymentUrl: '',
      mode: 'bazaar_iab_stub',
      messageFa: this.isConfigured
        ? `شناسه محصول ${input.plan} برای خرید درون‌برنامه‌ای کافه‌بازار آماده است. پرداخت از طریق اپلیکیشن اندروید کافه‌بازار انجام می‌شود.`
        : 'پرداخت درون‌برنامه‌ای کافه‌بازار ویژه نسخه اندروید (APK) است. پس از تنظیم کلیدهای کافه‌بازار روی سرور فعال خواهد شد.',
    };
  }

  async verifyPayment(input: BazaarVerifyInput): Promise<PaymentVerifyResult> {
    if (input.status !== 'OK') {
      return {
        verified: false,
        refId: null,
        messageFa: 'خرید درون‌برنامه‌ای کافه‌بازار لغو شد.',
      };
    }

    if (!this.isConfigured || !input.productId) {
      return {
        verified: false,
        refId: null,
        messageFa:
          'تایید خرید کافه‌بازار نیازمند اتصال نسخه اندروید (APK) و تنظیم کلیدهای BAZAAR_API_KEY و BAZAAR_PACKAGE_NAME روی سرور است.',
      };
    }

    try {
      const url = `https://pardakht.cafebazaar.ir/devapi/v2/api/validate/${encodeURIComponent(
        config.bazaarPackageName
      )}/inapp/${encodeURIComponent(input.productId)}/purchases/${encodeURIComponent(
        input.authority
      )}/`;
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          'CAFEBAZAAR-PISHKHAN-API-SECRET': config.bazaarApiKey,
        },
      });
      if (!res.ok) {
        return {
          verified: false,
          refId: null,
          messageFa: 'توکن خرید در سرور کافه‌بازار معتبر نیست یا منقضی شده است.',
        };
      }
      const data = (await res.json()) as { purchaseState?: number; purchaseTime?: number };
      // purchaseState === 0 indicates a valid purchased item
      if (data.purchaseState === 0) {
        return {
          verified: true,
          refId: `BZ-${input.authority.slice(0, 12)}`,
          messageFa: 'خرید درون‌برنامه‌ای کافه‌بازار با موفقیت تایید شد.',
        };
      }
      return {
        verified: false,
        refId: null,
        messageFa: 'این خرید در کافه‌بازار لغو یا بازپرداخت شده است.',
      };
    } catch {
      return {
        verified: false,
        refId: null,
        messageFa: 'ارتباط با سرور تایید کافه‌بازار برقرار نشد.',
      };
    }
  }
}
