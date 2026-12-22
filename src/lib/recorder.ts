export interface RecordedAudio {
  blob: Blob;
  mimeType: string;
  durationSec: number;
}

export function getSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  // Prefer audio/mp4 (best for iOS/Safari WebView) or audio/webm;codecs=opus (Chromium/Android).
  // Server normalizes all formats via ffmpeg to 16 kHz mono WAV before model calls.
  const candidates = [
    'audio/mp4',
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

export function mapMicErrorToPersian(err: unknown): string {
  const name = err instanceof Error ? err.name : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'دسترسی به میکروفون مسدود است. روی آیکون قفل کنار آدرس مرورگر بزنید، دسترسی میکروفون را روی Allow بگذارید و صفحه را تازه کنید.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'هیچ میکروفونی روی دستگاه شما شناسایی نشد. لطفاً هندزفری یا میکروفون خود را متصل کنید.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'میکروفون توسط برنامه دیگری در حال استفاده است. سایر برنامه‌های ضبط صدا یا تماس را ببندید.';
  }
  return 'امکان شروع ضبط صدا وجود نداشت. می‌توانید از تایپ پاسخ یا حالت دمو مرورگر استفاده کنید.';
}

export class AudioRecorder {
  private mediaRecorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private chunks: BlobPart[] = [];
  private startedAt = 0;
  private mimeType = 'audio/webm';

  get isRecording(): boolean {
    return this.mediaRecorder?.state === 'recording';
  }

  async start(): Promise<void> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('مرورگر شما از ضبط صدا پشتیبانی نمی‌کند.');
    }
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    this.mimeType = getSupportedAudioMimeType();
    this.chunks = [];
    this.mediaRecorder = this.mimeType
      ? new MediaRecorder(this.stream, { mimeType: this.mimeType })
      : new MediaRecorder(this.stream);
    this.mediaRecorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        this.chunks.push(event.data);
      }
    };
    this.startedAt = Date.now();
    this.mediaRecorder.start(200);
  }

  async stop(): Promise<RecordedAudio> {
    return new Promise((resolve, reject) => {
      const recorder = this.mediaRecorder;
      if (!recorder || recorder.state === 'inactive') {
        this.cleanupStream();
        reject(new Error('ضبط فعال یافت نشد.'));
        return;
      }

      recorder.onstop = () => {
        const durationSec = Math.max(0.5, (Date.now() - this.startedAt) / 1000);
        const finalMime = recorder.mimeType || this.mimeType || 'audio/webm';
        const blob = new Blob(this.chunks, { type: finalMime });
        this.cleanupStream();
        this.mediaRecorder = null;
        this.chunks = [];
        resolve({ blob, mimeType: finalMime, durationSec });
      };

      recorder.onerror = () => {
        this.cleanupStream();
        this.mediaRecorder = null;
        reject(new Error('خطایی هنگام ذخیره فایل صوتی رخ داد.'));
      };

      recorder.stop();
    });
  }

  cancel(): void {
    try {
      if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
        this.mediaRecorder.stop();
      }
    } catch {
      // ignore
    }
    this.cleanupStream();
    this.mediaRecorder = null;
    this.chunks = [];
  }

  private cleanupStream(): void {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
  }
}
