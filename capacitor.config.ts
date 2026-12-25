import type { CapacitorConfig } from '@capacitor/cli';

const channel = (process.env.VITE_CHANNEL || 'web').trim().toLowerCase();
const appId =
  channel === 'bazaar'
    ? 'ir.spexa.app'
    : channel === 'myket'
      ? 'ir.spexa.app'
      : 'ir.spexa.app';

const config: CapacitorConfig = {
  appId,
  appName: 'Spexa',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    // Uncomment only for local emulator/device debugging against a LAN dev server:
    // url: 'http://10.0.2.2:3000',
    // cleartext: true,
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
    backgroundColor: '#f8fafc',
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      backgroundColor: '#0f766e',
    },
  },
};

export default config;
