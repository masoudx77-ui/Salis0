import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { MAX_AUDIO_DURATION_SECONDS, MAX_AUDIO_SIZE_BYTES } from '../../../shared/constants.ts';

const execFileAsync = promisify(execFile);

const FFMPEG_BIN = '/usr/bin/ffmpeg';
const FFPROBE_BIN = '/usr/bin/ffprobe';

export interface NormalizedAudio {
  buffer: Buffer;
  mimeType: 'audio/wav';
  durationSec: number;
}

function extensionFromMime(mimeType: string): string {
  const clean = mimeType.split(';')[0].trim().toLowerCase();
  if (clean.includes('mp4') || clean.includes('m4a') || clean.includes('aac')) return 'm4a';
  if (clean.includes('ogg')) return 'ogg';
  if (clean.includes('wav')) return 'wav';
  if (clean.includes('mpeg') || clean.includes('mp3')) return 'mp3';
  return 'webm';
}

function createAudioError(message: string, status: number): Error {
  const err = new Error(message) as Error & { status?: number };
  err.status = status;
  return err;
}

async function probeDurationSeconds(filePath: string): Promise<number> {
  try {
    const { stdout } = await execFileAsync(
      FFPROBE_BIN,
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'default=noprint_wrappers=1:nokey=1',
        filePath,
      ],
      { timeout: 10_000 }
    );
    const parsed = Number.parseFloat(stdout.trim());
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

/**
 * Validates size/duration and normalizes any uploaded audio buffer to
 * 16 kHz mono 16-bit PCM WAV using ffmpeg (execFile with no shell interpolation).
 * Temporary files are always removed in finally.
 */
export async function normalizeAudioBuffer(
  inputBuffer: Buffer,
  mimeType: string
): Promise<NormalizedAudio> {
  if (!inputBuffer || inputBuffer.length === 0) {
    throw createAudioError('فایل صوتی خالی است. لطفاً دوباره ضبط کنید.', 400);
  }
  if (inputBuffer.length > MAX_AUDIO_SIZE_BYTES) {
    throw createAudioError('حجم فایل صوتی نباید بیشتر از ۱۰ مگابایت باشد.', 413);
  }

  const workDir = path.join(os.tmpdir(), `spexa-audio-${crypto.randomUUID()}`);
  const ext = extensionFromMime(mimeType);
  const inputPath = path.join(workDir, `input.${ext}`);
  const outputPath = path.join(workDir, 'normalized.wav');

  await fs.mkdir(workDir, { recursive: true });
  try {
    await fs.writeFile(inputPath, inputBuffer);

    // Probe input duration before conversion to reject oversized clips quickly
    const rawDuration = await probeDurationSeconds(inputPath);
    if (rawDuration > MAX_AUDIO_DURATION_SECONDS + 2) {
      throw createAudioError(
        'مدت زمان فایل صوتی نباید بیشتر از ۲ دقیقه و ۳۰ ثانیه باشد.',
        400
      );
    }

    await execFileAsync(
      FFMPEG_BIN,
      [
        '-y',
        '-i',
        inputPath,
        '-t',
        String(MAX_AUDIO_DURATION_SECONDS + 5),
        '-vn',
        '-ac',
        '1',
        '-ar',
        '16000',
        '-acodec',
        'pcm_s16le',
        '-f',
        'wav',
        outputPath,
      ],
      { timeout: 25_000, maxBuffer: 2 * 1024 * 1024 }
    );

    const outDuration = await probeDurationSeconds(outputPath);
    const effectiveDuration = outDuration || rawDuration;
    if (effectiveDuration > MAX_AUDIO_DURATION_SECONDS + 2) {
      throw createAudioError(
        'مدت زمان فایل صوتی نباید بیشتر از ۲ دقیقه و ۳۰ ثانیه باشد.',
        400
      );
    }

    const wavBuffer = await fs.readFile(outputPath);
    if (wavBuffer.length < 100) {
      throw createAudioError('صدای ضبط‌شده قابل پردازش نیست. لطفاً واضح‌تر صحبت کنید.', 400);
    }

    return {
      buffer: wavBuffer,
      mimeType: 'audio/wav',
      durationSec: Math.round(effectiveDuration * 10) / 10,
    };
  } catch (err) {
    if ((err as { status?: number })?.status) {
      throw err;
    }
    throw createAudioError(
      'پردازش فایل صوتی ناموفق بود. فرمت صدا پشتیبانی نمی‌شود یا فایل ناقص است.',
      400
    );
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}
