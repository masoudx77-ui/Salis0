export interface ClientTTSProvider {
  speak(text: string, preferredLang?: 'en-GB' | 'en-US'): Promise<void>;
  stop(): void;
  readonly supported: boolean;
}

// Track frequently used examiner lines to avoid redundant voice selection work
const COMMON_LINES_CACHE = new Set<string>([
  'Thank you.',
  'I see.',
  'That is interesting.',
  'Good evening. Let us begin with Part one.',
  'Now I am going to give you a topic and I would like you to talk about it for one to two minutes.',
]);

class BrowserTTSProvider implements ClientTTSProvider {
  private cachedVoice: SpeechSynthesisVoice | null = null;

  get supported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  private pickVoice(preferredLang: 'en-GB' | 'en-US'): SpeechSynthesisVoice | null {
    if (!this.supported) return null;
    if (this.cachedVoice && this.cachedVoice.lang.startsWith(preferredLang.slice(0, 2))) {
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

  speak(text: string, preferredLang: 'en-GB' | 'en-US' = 'en-GB'): Promise<void> {
    if (!this.supported || !text.trim()) return Promise.resolve();
    this.stop();

    const normalized = text.trim();
    const isCommon = COMMON_LINES_CACHE.has(normalized);

    return new Promise((resolve) => {
      const utterance = new SpeechSynthesisUtterance(normalized);
      const voice = this.pickVoice(preferredLang);
      if (voice) utterance.voice = voice;
      utterance.lang = voice?.lang || preferredLang;
      utterance.rate = isCommon ? 0.98 : 0.94;
      utterance.pitch = 1.0;

      utterance.onend = () => resolve();
      utterance.onerror = () => resolve();

      window.speechSynthesis.speak(utterance);
    });
  }

  stop(): void {
    if (!this.supported) return;
    window.speechSynthesis.cancel();
  }
}

export const browserTTS = new BrowserTTSProvider();
