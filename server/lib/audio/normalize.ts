import { ALLOWED_AUDIO_MIME_TYPES, MAX_AUDIO_SIZE_BYTES } from '../../../shared/constants.ts';

export interface ValidatedAudio {
  buffer: Buffer;
  mimeType: string;
  durationSec: number;
}

const ALLOWED_BASE_MIMES = new Set([
  ...ALLOWED_AUDIO_MIME_TYPES.map((m) => m.split(';')[0].trim().toLowerCase()),
  'audio/mp3',
  'audio/m4a',
  'audio/x-m4a',
  'audio/aac',
  'audio/wav',
  'audio/x-wav',
]);

function createAudioError(message: string, status: number): Error {
  const err = new Error(message) as Error & { status?: number };
  err.status = status;
  return err;
}

function normalizeMime(rawMime: string): string {
  const base = (rawMime || '').split(';')[0].trim().toLowerCase();
  if (base === 'audio/x-wav') return 'audio/wav';
  if (base === 'audio/x-m4a' || base === 'audio/m4a') return 'audio/mp4';
  if (base === 'audio/mp3') return 'audio/mpeg';
  return base;
}

/**
 * Pure TypeScript magic-byte signature check for common browser/WebView audio formats.
 * Avoids any dependency on native binaries like ffmpeg so the app runs cleanly on
 * Cloudflare Workers, Linux, macOS, and Windows.
 */
function hasValidAudioSignature(buf: Buffer): boolean {
  if (buf.length < 12) return false;
  const b0 = buf[0];
  const b1 = buf[1];
  const b2 = buf[2];
  const b3 = buf[3];

  // WAV: "RIFF"...."WAVE"
  if (
    b0 === 0x52 && b1 === 0x49 && b2 === 0x46 && b3 === 0x46 &&
    buf[8] === 0x57 && buf[9] === 0x41 && buf[10] === 0x56 && buf[11] === 0x45
  ) {
    return true;
  }
  // WebM / Matroska EBML header: 1A 45 DF A3
  if (b0 === 0x1a && b1 === 0x45 && b2 === 0xdf && b3 === 0xa3) {
    return true;
  }
  // OGG: "OggS"
  if (b0 === 0x4f && b1 === 0x67 && b2 === 0x67 && b3 === 0x53) {
    return true;
  }
  // MP4 / M4A / AAC container: "ftyp" at byte offset 4
  if (buf[4] === 0x66 && buf[5] === 0x74 && buf[6] === 0x79 && buf[7] === 0x70) {
    return true;
  }
  // MP3 ID3 tag or MPEG sync frame (0xFF 0xE0..0xFF)
  if ((b0 === 0x49 && b1 === 0x44 && b2 === 0x33) || (b0 === 0xff && (b1 & 0xe0) === 0xe0)) {
    return true;
  }
  // FLAC: "fLaC"
  if (b0 === 0x66 && b1 === 0x4c && b2 === 0x61 && b3 === 0x43) {
    return true;
  }
  return false;
}

/**
 * Estimates WAV duration when a standard PCM RIFF header is present; otherwise
 * returns 0 (client enforces 150s max duration via timer guard).
 */
function estimateWavDurationSeconds(buf: Buffer): number {
  if (
    buf.length >= 44 &&
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
    buf[8] === 0x57 && buf[9] === 0x41 && buf[10] === 0x56 && buf[11] === 0x45
  ) {
    const byteRate = buf.readUInt32LE(28);
    if (byteRate > 0) {
      return Math.round(((buf.length - 44) / byteRate) * 10) / 10;
    }
  }
  return 0;
}

/**
 * Pure JS/TS audio validation (Cloudflare Workers compatible — zero ffmpeg / shell calls).
 * Gemini multimodal models natively accept audio/webm, audio/mp4, audio/ogg, audio/wav, audio/mpeg, audio/aac.
 */
export async function normalizeAudioBuffer(
  inputBuffer: Buffer,
  mimeType: string
): Promise<ValidatedAudio> {
  if (!inputBuffer || inputBuffer.length === 0) {
    throw createAudioError('فایل صوتی خالی است. لطفاً دوباره ضبط کنید.', 400);
  }
  if (inputBuffer.length > MAX_AUDIO_SIZE_BYTES) {
    throw createAudioError('حجم فایل صوتی نباید بیشتر از ۱۰ مگابایت باشد.', 413);
  }

  const baseRaw = (mimeType || '').split(';')[0].trim().toLowerCase();
  if (!ALLOWED_BASE_MIMES.has(baseRaw)) {
    throw createAudioError(
      'فرمت فایل صوتی پشتیبانی نمی‌شود. لطفاً با فرمت MP4، WebM، OGG یا WAV ضبط کنید.',
      400
    );
  }

  if (!hasValidAudioSignature(inputBuffer)) {
    throw createAudioError('محتوای فایل صوتی معتبر نیست. لطفاً دوباره ضبط کنید.', 400);
  }

  const cleanMime = normalizeMime(mimeType);
  return {
    buffer: inputBuffer,
    mimeType: cleanMime,
    durationSec: estimateWavDurationSeconds(inputBuffer),
  };
}
