import crypto from 'node:crypto';
import { config } from '../../config.ts';
import type {
  PaymentProvider,
  PaymentRequestInput,
  PaymentRequestResult,
  PaymentVerifyInput,
  PaymentVerifyResult,
} from './types.ts';

const BAZAAR_TOKEN_URL = 'https://pardakht.cafebazaar.ir/devapi/v2/auth/token/';
const BAZAAR_VALIDATE_BASE = 'https://pardakht.cafebazaar.ir/devapi/v2/api/validate';
const REQUEST_TIMEOUT_MS = 10_000;

export interface BazaarVerifyInput extends PaymentVerifyInput {
  productId?: string;
}

let cachedAccessToken: string | null = null;
let cachedAccessTokenExpiresAt = 0;

/** Reset cached OAuth token (used by unit tests). */
export function resetBazaarTokenCache(): void {
  cachedAccessToken = null;
  cachedAccessTokenExpiresAt = 0;
}

/**
 * Cafe Bazaar In-App Billing (IAB) server-side verification adapter.
 * Uses the official Developer API v2 OAuth2 flow (pardakht.cafebazaar.ir/devapi/v2).
 * Accepts either BAZAAR_CLIENT_ID + BAZAAR_CLIENT_SECRET + BAZAAR_REFRESH_TOKEN
 * (recommended, auto-refreshed) or a pre-issued BAZAAR_ACCESS_TOKEN.
 */
export class BazaarIabAdapter implements PaymentProvider {
  readonly id = 'bazaar_iab' as const;

  get hasOAuthRefresh(): boolean {
    return Boolean(
      config.bazaarClientId && config.bazaarClientSecret && config.bazaarRefreshToken
    );
  }

  get isConfigured(): boolean {
    return Boolean(config.bazaarPackageName && (this.hasOAuthRefresh || config.bazaarAccessToken));
  }

  private async getAccessToken(): Promise<string | null> {
    if (cachedAccessToken && Date.now() < cachedAccessTokenExpiresAt - 60_000) {
      return cachedAccessToken;
    }

    if (this.hasOAuthRefresh) {
      const body = new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: config.bazaarClientId,
        client_secret: config.bazaarClientSecret,
        refresh_token: config.bazaarRefreshToken,
      });

      const res = await fetch(BAZAAR_TOKEN_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (!res.ok) return null;

      const data = (await res.json()) as {
        access_token?: string;
        expires_in?: number;
      };
      if (!data.access_token) return null;

      cachedAccessToken = data.access_token;
      const ttlMs = typeof data.expires_in === 'number' && data.expires_in > 0 ? data.expires_in * 1000 : 3_600_000;
      cachedAccessTokenExpiresAt = Date.now() + ttlMs;
      return cachedAccessToken;
    }

    return config.bazaarAccessToken || null;
  }

  async requestPayment(input: PaymentRequestInput): Promise<PaymentRequestResult> {
    const token = `BZ-PENDING-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    return {
      authority: token,
      paymentUrl: '',
      mode: 'bazaar_iab_stub',
      messageFa: this.isConfigured
        ? `شناسه محصول ${input.plan} برای خرید درون‌برنامه‌ای کافه‌بازار آماده است. پرداخت از طریق اپلیکیشن اندروید کافه‌بازار انجام می‌شود.`
        : 'پرداخت درون‌برنامه‌ای کافه‌بازار ویژه نسخه اندروید (APK) است. پس از تنظیم متغیرهای OAuth2 کافه‌بازار روی سرور فعال خواهد شد.',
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
          'تایید خرید کافه‌بازار نیازمند تنظیم BAZAAR_PACKAGE_NAME و اطلاعات OAuth2 کافه‌بازار روی سرور است.',
      };
    }

    try {
      const accessToken = await this.getAccessToken();
      if (!accessToken) {
        return {
          verified: false,
          refId: null,
          messageFa: 'دریافت توکن تایید از سرور کافه‌بازار ناموفق بود.',
        };
      }

      const url = `${BAZAAR_VALIDATE_BASE}/${encodeURIComponent(
        config.bazaarPackageName
      )}/inapp/${encodeURIComponent(input.productId)}/purchases/${encodeURIComponent(
        input.authority
      )}/`;

      const res = await fetch(url, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (res.status === 401 && this.hasOAuthRefresh) {
        // Clear stale token so the next attempt refreshes cleanly
        resetBazaarTokenCache();
      }

      if (!res.ok) {
        return {
          verified: false,
          refId: null,
          messageFa: 'توکن خرید در سرور کافه‌بازار معتبر نیست یا منقضی شده است.',
        };
      }

      const data = (await res.json()) as {
        purchaseState?: number;
        consumptionState?: number;
        developerPayload?: string;
        purchaseTime?: number;
      };

      // purchaseState === 0 indicates a valid purchased item; 1 indicates refunded/cancelled
      if (data.purchaseState !== 0) {
        return {
          verified: false,
          refId: null,
          messageFa: 'این خرید در کافه‌بازار لغو یا بازپرداخت شده است.',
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
        refId: `BZ-${input.authority.slice(0, 12)}`,
        consumptionState: data.consumptionState,
        developerPayload: data.developerPayload ?? null,
        messageFa: 'خرید درون‌برنامه‌ای کافه‌بازار با موفقیت تایید شد.',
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
