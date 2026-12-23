import { apiRequest } from './api';

export interface ClientTTSProvider {
  speak(text: string, preferredLang?: 'en-GB' | 'en-US'): Promise<void>;
  stop(): void;
  readonly supported: boolean;
}

const TTS_TIMEOUT_MS = 12_000;

// Track frequently used examiner lines to tune pacing
const COMMON_LINES_CACHE = new Set<string>([
  'Thank you.',
  'I see.',
  'That is interesting.',
  'Good evening. Let us begin with Part one.',
  'Now I am going to give you a topic and I would like you to talk about it for one to two minutes.',
]);

class BrowserTTSProvider implements ClientTTSProvider {
  private cachedVoice: SpeechSynthesisVoice | null = null;
  private activeAudio: HTMLAudioElement | null = null;
  private activeTimer: ReturnType<typeof setTimeout> | null = null;
  private activeResolve: (() => void) | null = null;

  get supported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  private pickVoice(preferredLang: 'en-GB' | 'en-US'): SpeechSynthesisVoice | null {
    if (!this.supported) return null;
    if (this.cachedVoice && this.cachedVoice.lang.toLowerCase().startsWith(preferredLang.slice(0, 2).toLowerCase())) {
      return this.cachedVoice;
    }
    const voices = window.speechSynthesis.getVoices();
    const exact = voices.find((v) => v.lang === preferredLang);
    const british = voices.find((v) => v.lang.toLowerCase().startsWith('en-gb'));
    const american = voices.find((v) => v.lang.toLowerCase().startsWith('en-us'));
    const anyEnglish = voices.find((v) => v.lang.toLowerCase().startsWith('en'));
    this.cachedVoice = exact || british || american || anyEnglish || null;
    return this.cachedVoice;
  }

  private clearActiveTimer(): void {
    if (this.activeTimer !== null) {
      clearTimeout(this.activeTimer);
      this.activeTimer = null;
    }
  }

  private async tryCloudFallback(text: string): Promise<boolean> {
    if (typeof window === 'undefined') return false;
    try {
      const data = await apiRequest<{ audioBase64: string; mimeType: string }>('/api/ai/tts', {
        method: 'POST',
        body: JSON.stringify({ text }),
      });
      if (!data.audioBase64) return false;

      const mime = data.mimeType || 'audio/wav';
      const audio = new Audio(`data:${mime};base64,${data.audioBase64}`);
      this.activeAudio = audio;

      return await new Promise<boolean>((resolve) => {
        const finish = (ok: boolean) => {
          this.clearActiveTimer();
          if (this.activeAudio === audio) this.activeAudio = null;
          this.activeResolve = null;
          resolve(ok);
        };
        this.activeResolve = () => finish(true);
        this.activeTimer = setTimeout(() => {
          audio.pause();
          finish(true);
        }, TTS_TIMEOUT_MS);

        audio.onended = () => finish(true);
        audio.onerror = () => finish(false);
        void audio.play().catch(() => finish(false));
      });
    } catch {
      return false;
    }
  }

  async speak(text: string, preferredLang: 'en-GB' | 'en-US' = 'en-GB'): Promise<void> {
    const normalized = text.trim();
    if (!normalized) return;
    this.stop();

    const voice = this.supported ? this.pickVoice(preferredLang) : null;

    // On Android WebViews lacking English speechSynthesis voices, try server-cached Gemini TTS first
    if (!this.supported || !voice) {
      const played = await this.tryCloudFallback(normalized);
      if (played || !this.supported) return;
    }

    const isCommon = COMMON_LINES_CACHE.has(normalized);

    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        this.clearActiveTimer();
        if (this.activeResolve === finish) this.activeResolve = null;
        resolve();
      };

      this.activeResolve = finish;
      // Guard against Android WebViews where onend never fires
      this.activeTimer = setTimeout(() => {
        if (this.supported) window.speechSynthesis.cancel();
        finish();
      }, TTS_TIMEOUT_MS);

      const utterance = new SpeechSynthesisUtterance(normalized);
      if (voice) utterance.voice = voice;
      utterance.lang = voice?.lang || preferredLang;
      utterance.rate = isCommon ? 0.98 : 0.94;
      utterance.pitch = 1.0;

      utterance.onend = finish;
      utterance.onerror = finish;

      window.speechSynthesis.speak(utterance);
    });
  }

  stop(): void {
    this.clearActiveTimer();
    if (this.activeAudio) {
      this.activeAudio.pause();
      this.activeAudio.src = '';
      this.activeAudio = null;
    }
    if (this.supported) {
      window.speechSynthesis.cancel();
    }
    if (this.activeResolve) {
      const resolve = this.activeResolve;
      this.activeResolve = null;
      resolve();
    }
  }
}

export const browserTTS = new BrowserTTSProvider();
