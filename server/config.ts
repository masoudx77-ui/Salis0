import crypto from 'crypto';
import dotenv from 'dotenv';

dotenv.config();

const runtimeJwtSecret = process.env.JWT_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const nodeEnv = process.env.NODE_ENV || 'development';

const rawStt = process.env.STT_PROVIDER?.trim() || 'gemini_audio';
const normalizedStt: 'gemini_audio' | 'groq_whisper' =
  rawStt === 'groq' || rawStt === 'groq_whisper' ? 'groq_whisper' : 'gemini_audio';

// Safety rule: in production, ZarinPal sandbox MUST be explicitly opted in via ZARINPAL_SANDBOX="true".
const zarinpalSandbox =
  nodeEnv === 'production'
    ? process.env.ZARINPAL_SANDBOX === 'true'
    : process.env.ZARINPAL_SANDBOX !== 'false';

export const config = {
  port: Number(process.env.PORT || 3000),
  nodeEnv,
  appUrl: process.env.APP_URL?.trim() || '',
  jwtSecret: runtimeJwtSecret,
  cookieName: 'spexa_session',
  dataDir: process.env.DATA_DIR?.trim() || '',

  // AI provider selection (cloud-only; no whisper.cpp / on-device STT, no ffmpeg required)
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || '',
  sttProvider: normalizedStt,
  geminiChatModel: process.env.GEMINI_CHAT_MODEL?.trim() || 'gemini-helium',
  geminiEvalModel: process.env.GEMINI_EVAL_MODEL?.trim() || 'gemini-helium',
  geminiTranscribeModel: process.env.GEMINI_TRANSCRIBE_MODEL?.trim() || 'gemini-3.5-transcribe',
  geminiTtsModel: process.env.GEMINI_TTS_MODEL?.trim() || 'gemini-3.8-flash-lite-tts',

  // Optional cloud fallback STT adapter (transcript-only -> provisional=true)
  groqApiKey: process.env.GROQ_API_KEY?.trim() || '',
  groqWhisperModel: process.env.GROQ_WHISPER_MODEL?.trim() || 'whisper-large-v3-turbo',

  // Payment config (all secrets stay strictly server-side)
  zarinpalMerchantId:
    process.env.ZARINPAL_MERCHANT_ID?.trim() || '00000000-0000-0000-0000-000000000000',
  zarinpalSandbox,

  // Cafe Bazaar Developer API v2 (OAuth2 refresh token flow)
  bazaarPackageName: process.env.BAZAAR_PACKAGE_NAME?.trim() || '',
  bazaarClientId: process.env.BAZAAR_CLIENT_ID?.trim() || '',
  bazaarClientSecret: process.env.BAZAAR_CLIENT_SECRET?.trim() || '',
  bazaarRefreshToken: process.env.BAZAAR_REFRESH_TOKEN?.trim() || '',
  bazaarAccessToken: process.env.BAZAAR_ACCESS_TOKEN?.trim() || '',

  // Myket Developer In-App Billing REST API
  myketPackageName: process.env.MYKET_PACKAGE_NAME?.trim() || '',
  myketAccessToken: process.env.MYKET_ACCESS_TOKEN?.trim() || '',
};
