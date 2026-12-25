export type AppChannel = 'web' | 'bazaar' | 'myket';
export type StoreProviderId = 'bazaar_iab' | 'myket_iab';

const rawChannel = (import.meta.env.VITE_CHANNEL || 'web').trim().toLowerCase();

export const APP_CHANNEL: AppChannel =
  rawChannel === 'bazaar' ? 'bazaar' : rawChannel === 'myket' ? 'myket' : 'web';

export const IS_BAZAAR_CHANNEL = APP_CHANNEL === 'bazaar';
export const IS_MYKET_CHANNEL = APP_CHANNEL === 'myket';
export const IS_STORE_CHANNEL = IS_BAZAAR_CHANNEL || IS_MYKET_CHANNEL;

export const STORE_PROVIDER: StoreProviderId | null = IS_BAZAAR_CHANNEL
  ? 'bazaar_iab'
  : IS_MYKET_CHANNEL
    ? 'myket_iab'
    : null;

export const STORE_NAME_FA: Record<AppChannel, string> = {
  web: 'زرین‌پال',
  bazaar: 'کافه‌بازار',
  myket: 'مایکت',
};

export const ACTIVE_STORE_NAME_FA = STORE_NAME_FA[APP_CHANNEL];
