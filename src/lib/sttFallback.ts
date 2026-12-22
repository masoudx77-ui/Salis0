interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  readonly results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export function isWebSpeechSupported(): boolean {
  return Boolean(getSpeechRecognitionCtor());
}

/**
 * Client-side Web Speech API fallback (labeled "demo quality" in UI).
 * Produces text only without server-side audio pronunciation scoring.
 */
export function startDemoWebSpeech(callbacks: {
  onTranscript: (text: string, isFinal: boolean) => void;
  onError: (messageFa: string) => void;
  onEnd: () => void;
}): (() => void) | null {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) {
    callbacks.onError('مرورگر شما از تشخیص گفتار داخلی (حالت دمو) پشتیبانی نمی‌کند.');
    return null;
  }

  const recognition = new Ctor();
  recognition.lang = 'en-US';
  recognition.continuous = true;
  recognition.interimResults = true;

  recognition.onresult = (event) => {
    let combined = '';
    let hasFinal = false;
    for (let i = 0; i < event.results.length; i++) {
      const result = event.results[i];
      combined += `${result[0]?.transcript || ''} `;
      if (result.isFinal) hasFinal = true;
    }
    callbacks.onTranscript(combined.trim(), hasFinal);
  };

  recognition.onerror = () => {
    callbacks.onError('خطا در تشخیص گفتار مرورگر. لطفاً دوباره امتحان کنید یا پاسخ را تایپ کنید.');
  };

  recognition.onend = () => {
    callbacks.onEnd();
  };

  try {
    recognition.start();
  } catch {
    callbacks.onError('امکان شروع تشخیص گفتار مرورگر وجود نداشت.');
    return null;
  }

  return () => {
    try {
      recognition.stop();
    } catch {
      // ignore
    }
  };
}
