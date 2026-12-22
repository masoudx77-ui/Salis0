import { GoogleGenAI } from '@google/genai';
import { config } from '../../config.ts';

// Shared server-side client for general multimodal interactions (gemini-helium, etc.)
export const ai = new GoogleGenAI({
  apiKey: config.geminiApiKey,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client for audio transcription and TTS (gemini-3.5-transcribe, etc.)
export const audioAi = new GoogleGenAI({
  apiKey: config.geminiApiKey,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export function ensureGeminiKey(): void {
  if (!config.geminiApiKey) {
    const err = new Error('کلید سرویس هوش مصنوعی روی سرور تنظیم نشده است.');
    (err as Error & { status?: number }).status = 503;
    throw err;
  }
}
