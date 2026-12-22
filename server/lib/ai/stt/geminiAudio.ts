import { config } from '../../../config.ts';
import { audioAi, ensureGeminiKey } from '../geminiClient.ts';
import type { STTProvider, TranscriptionResult } from '../types.ts';

function normalizeMime(mimeType: string): string {
  const base = mimeType.split(';')[0].trim().toLowerCase();
  if (base === 'audio/x-wav') return 'audio/wav';
  return base || 'audio/webm';
}

export class GeminiAudioProvider implements STTProvider {
  readonly id = 'gemini_audio' as const;

  async transcribe(audioBuffer: Buffer, mimeType: string, lang = 'en'): Promise<TranscriptionResult> {
    ensureGeminiKey();

    const base64Audio = audioBuffer.toString('base64');
    const cleanMime = normalizeMime(mimeType);

    const interaction = await audioAi.interactions.create({
      model: config.geminiTranscribeModel,
      input: [
        {
          type: 'audio',
          data: base64Audio,
          mime_type: cleanMime,
        },
        {
          type: 'text',
          text: `Transcribe this spoken ${lang === 'en' ? 'English' : lang} IELTS answer verbatim, keeping filler words or hesitations if clearly audible. Return ONLY the transcript text with no extra commentary.`,
        },
      ],
      store: false,
    });

    const text = (interaction.output_text || '').trim();
    return {
      text,
      source: 'gemini_audio',
    };
  }
}
