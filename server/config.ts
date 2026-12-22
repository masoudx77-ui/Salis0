import crypto from 'crypto';
import dotenv from 'dotenv';

dotenv.config();

const runtimeJwtSecret = process.env.JWT_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const rawStt = process.env.STT_PROVIDER?.trim() || 'gemini_audio';
const normalizedStt: 'gemini_audio' | 'groq_whisper' =
  rawStt === 'groq' || rawStt === 'groq_whisper' ? 'groq_whisper' : 'gemini_audio';

export const config = {
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  appUrl: process.env.APP_URL?.trim() || '',
  jwtSecret: runtimeJwtSecret,
  cookieName: 'spexa_session',

  // AI provider selection (cloud-only; no whisper.cpp / on-device STT)
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || '',
  sttProvider: normalizedStt,
  geminiChatModel: process.env.GEMINI_CHAT_MODEL?.trim() || 'gemini-helium',
  geminiEvalModel: process.env.GEMINI_EVAL_MODEL?.trim() || 'gemini-helium',
  geminiTranscribeModel: process.env.GEMINI_TRANSCRIBE_MODEL?.trim() || 'gemini-3.5-transcribe',

  // Optional cloud fallback STT adapter (transcript-only -> provisional=true)
  groqApiKey: process.env.GROQ_API_KEY?.trim() || '',
  groqWhisperModel: process.env.GROQ_WHISPER_MODEL?.trim() || 'whisper-large-v3-turbo',

  // Payment config
  zarinpalMerchantId: process.env.ZARINPAL_MERCHANT_ID?.trim() || '00000000-0000-0000-0000-000000000000',
  zarinpalSandbox: process.env.ZARINPAL_SANDBOX !== 'false',
  bazaarPackageName: process.env.BAZAAR_PACKAGE_NAME?.trim() || '',
  bazaarApiKey: process.env.BAZAAR_API_KEY?.trim() || '',
};
