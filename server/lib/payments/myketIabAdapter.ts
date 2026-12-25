import crypto from 'node:crypto';
import { config } from '../../config.ts';
import type {
  PaymentProvider,
  PaymentRequestInput,
  PaymentRequestResult,
  PaymentVerifyInput,
  PaymentVerifyResult,
} from './types.ts';

const MYKET_API_BASE = 'https://developer.myket.ir/api/partners/applications';
const REQUEST_TIMEOUT_MS = 10_000;

export interface MyketVerifyInput extends PaymentVerifyInput {
  productId?: string;
}

/**
 * Myket In-App Billing server-side verification adapter.
 * Calls Myket's official REST API:
 *   POST https://developer.myket.ir/api/partners/applications/{packageName}/purchases/products/{skuId}/verify
 *   Header: X-Access-Token: <MYKET_ACCESS_TOKEN>
 *   Body: { tokenId: <purchaseToken> }
 */
export class MyketIabAdapter implements PaymentProvider {
  readonly id = 'myket_iab' as const;

  get isConfigured(): boolean {
    return Boolean(config.myketPackageName && config.myketAccessToken);
  }

  async requestPayment(input: PaymentRequestInput): Promise<PaymentRequestResult> {
    const token = `MK-PENDING-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    return {
      authority: token,
      paymentUrl: '',
      mode: 'myket_iab_stub',
      messageFa: this.isConfigured
        ? `شناسه محصول ${input.plan} برای خرید درون‌برنامه‌ای مایکت آماده است. پرداخت از طریق اپلیکیشن اندروید مایکت انجام می‌شود.`
        : 'پرداخت درون‌برنامه‌ای مایکت ویژه نسخه اندروید (APK) است. پس از تنظیم MYKET_PACKAGE_NAME و MYKET_ACCESS_TOKEN روی سرور فعال خواهد شد.',
    };
  }

  async verifyPayment(input: MyketVerifyInput): Promise<PaymentVerifyResult> {
    if (input.status !== 'OK') {
      return {
        verified: false,
        refId: null,
        messageFa: 'خرید درون‌برنامه‌ای مایکت لغو شد.',
      };
    }

    if (!this.isConfigured || !input.productId) {
      return {
        verified: false,
        refId: null,
        messageFa:
          'تایید خرید مایکت نیازمند تنظیم MYKET_PACKAGE_NAME و MYKET_ACCESS_TOKEN روی سرور است.',
      };
    }

    try {
      const url = `${MYKET_API_BASE}/${encodeURIComponent(
        config.myketPackageName
      )}/purchases/products/${encodeURIComponent(input.productId)}/verify`;

      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'X-Access-Token': config.myketAccessToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          tokenId: input.authority,
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (!res.ok) {
        return {
          verified: false,
          refId: null,
          messageFa: 'توکن خرید در سرور مایکت معتبر نیست یا منقضی شده است.',
        };
      }

      const data = (await res.json()) as {
        purchaseState?: number;
        consumptionState?: number;
        developerPayload?: string;
        purchaseTime?: number;
      };

      // purchaseState === 0 means valid purchase; 1 means cancelled/unsuccessful
      if (data.purchaseState !== 0) {
        return {
          verified: false,
          refId: null,
          messageFa: 'این خرید در مایکت لغو یا ناموفق بوده است.',
        };
      }

      if (
        input.expectedDeveloperPayload &&
        data.developerPayload &&
        data.developerPayload !== input.expectedDeveloperPayload
      ) {
        return {
          verified: false,
          refId: null,
          messageFa: 'اطلاعات تاییدیه خرید با حساب کاربری شما مطابقت ندارد.',
        };
      }

      return {
        verified: true,
        refId: `MK-${input.authority.slice(0, 12)}`,
        consumptionState: data.consumptionState,
        developerPayload: data.developerPayload ?? null,
        messageFa: 'خرید درون‌برنامه‌ای مایکت با موفقیت تایید شد.',
      };
    } catch {
      return {
        verified: false,
        refId: null,
        messageFa: 'ارتباط با سرور تایید مایکت برقرار نشد.',
      };
    }
  }
}
