import { config } from '../../config.ts';
import { GeminiExaminerProvider } from './examiner/geminiExaminer.ts';
import { GeminiAudioProvider } from './stt/geminiAudio.ts';
import { GroqWhisperProvider } from './stt/groqWhisper.ts';
import type { ExaminerProvider, STTProvider } from './types.ts';

let sttInstance: STTProvider | null = null;
let examinerInstance: ExaminerProvider | null = null;

export function createSTTProvider(providerName = config.sttProvider): STTProvider {
  switch (providerName) {
    case 'groq_whisper':
      return new GroqWhisperProvider();
    case 'gemini_audio':
    default:
      return new GeminiAudioProvider();
  }
}

export function getSTTProvider(): STTProvider {
  if (!sttInstance) {
    sttInstance = createSTTProvider(config.sttProvider);
  }
  return sttInstance;
}

export function getExaminerProvider(): ExaminerProvider {
  if (!examinerInstance) {
    examinerInstance = new GeminiExaminerProvider();
  }
  return examinerInstance;
}
