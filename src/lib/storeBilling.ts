import { Capacitor, registerPlugin } from '@capacitor/core';
import type { StoreProviderId } from './channel';

export interface StorePurchaseResult {
  purchaseToken: string;
  sku: string;
  orderId?: string;
  developerPayload?: string;
  purchaseState?: number;
}

export interface OwnedPurchaseItem {
  token: string;
  sku: string;
  developerPayload?: string;
}

export interface SpexaStoreBillingPlugin {
  isAvailable(options: { provider: StoreProviderId }): Promise<{
    available: boolean;
    storeName: string;
    message?: string;
  }>;
  purchase(options: {
    provider: StoreProviderId;
    sku: string;
    developerPayload: string;
    consumable?: boolean;
  }): Promise<StorePurchaseResult>;
  consume(options: {
    provider: StoreProviderId;
    sku: string;
    purchaseToken: string;
  }): Promise<{ consumed: boolean }>;
  queryOwnedPurchases(options: {
    provider: StoreProviderId;
  }): Promise<{ purchases: OwnedPurchaseItem[] }>;
}

const NativeStoreBilling = registerPlugin<SpexaStoreBillingPlugin>('SpexaStoreBilling');

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function isNativeBillingReady(): boolean {
  return isNativeAndroid() && Capacitor.isPluginAvailable('SpexaStoreBilling');
}

export async function checkStoreAvailability(provider: StoreProviderId): Promise<{
  available: boolean;
  messageFa?: string;
}> {
  if (!isNativeBillingReady()) {
    const label = provider === 'myket_iab' ? 'مایکت' : 'کافه‌بازار';
    return {
      available: false,
      messageFa: `خرید درون‌برنامه‌ای ${label} فقط داخل اپلیکیشن اندروید (APK) نصب‌شده از ${label} در دسترس است.`,
    };
  }
  try {
    const res = await NativeStoreBilling.isAvailable({ provider });
    return { available: res.available, messageFa: res.message };
  } catch {
    return {
      available: false,
      messageFa: 'بررسی دسترسی به سرویس پرداخت فروشگاه با خطا مواجه شد.',
    };
  }
}

export async function launchStorePurchase(options: {
  provider: StoreProviderId;
  sku: string;
  developerPayload: string;
  consumable?: boolean;
}): Promise<StorePurchaseResult> {
  if (!isNativeBillingReady()) {
    const label = options.provider === 'myket_iab' ? 'مایکت' : 'کافه‌بازار';
    throw new Error(
      `برای تکمیل خرید درون‌برنامه‌ای، برنامه را از طریق نسخه اندروید ${label} اجرا کنید.`
    );
  }
  return NativeStoreBilling.purchase(options);
}

export async function consumeStorePurchase(options: {
  provider: StoreProviderId;
  sku: string;
  purchaseToken: string;
}): Promise<boolean> {
  if (!isNativeBillingReady()) return false;
  try {
    const res = await NativeStoreBilling.consume(options);
    return Boolean(res.consumed);
  } catch {
    return false;
  }
}

export async function getOwnedStorePurchases(
  provider: StoreProviderId
): Promise<OwnedPurchaseItem[]> {
  if (!isNativeBillingReady()) return [];
  try {
    const res = await NativeStoreBilling.queryOwnedPurchases({ provider });
    return Array.isArray(res.purchases) ? res.purchases : [];
  } catch {
    return [];
  }
}
