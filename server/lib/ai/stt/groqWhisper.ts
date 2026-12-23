import { config } from '../../../config.ts';
import type { STTProvider, TranscriptionResult } from '../types.ts';

export class GroqWhisperProvider implements STTProvider {
  readonly id = 'groq_whisper' as const;

  async transcribe(audioBuffer: Buffer, mimeType: string, lang = 'en'): Promise<TranscriptionResult> {
    if (!config.groqApiKey) {
      const err = new Error('کلید سرویس Groq روی سرور تنظیم نشده است.');
      (err as Error & { status?: number }).status = 503;
      throw err;
    }

    const lowerMime = (mimeType || '').split(';')[0].trim().toLowerCase();
    const ext = lowerMime.includes('wav')
      ? 'wav'
      : lowerMime.includes('mpeg') || lowerMime.includes('mp3')
        ? 'mp3'
        : lowerMime.includes('ogg')
          ? 'ogg'
          : lowerMime.includes('mp4') || lowerMime.includes('m4a')
            ? 'm4a'
            : lowerMime.includes('aac')
              ? 'aac'
              : 'webm';
    const formData = new FormData();
    formData.append('file', new Blob([new Uint8Array(audioBuffer)], { type: lowerMime || 'audio/webm' }), `answer.${ext}`);
    formData.append('model', config.groqWhisperModel);
    formData.append('language', lang);
    formData.append('response_format', 'verbose_json');

    const response = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.groqApiKey}`,
      },
      body: formData,
    });

    if (!response.ok) {
      const err = new Error('خطا در تبدیل صدا به متن از طریق Groq Whisper.');
      (err as Error & { status?: number }).status = response.status;
      throw err;
    }

    const data = (await response.json()) as {
      text?: string;
      segments?: Array<{ start: number; end: number; text: string }>;
    };

    return {
      text: (data.text || '').trim(),
      segments: data.segments,
      source: 'groq_whisper',
    };
  }
}
