import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { ALLOWED_AUDIO_MIME_TYPES, MAX_AUDIO_SIZE_BYTES } from '../../shared/constants.ts';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_AUDIO_SIZE_BYTES,
  },
  fileFilter: (_req, file, cb) => {
    const cleanMime = (file.mimetype || '').split(';')[0].trim().toLowerCase();
    const explicitSafeMimes = new Set([
      ...ALLOWED_AUDIO_MIME_TYPES.map((m) => m.split(';')[0].trim().toLowerCase()),
      'audio/mp3',
      'audio/m4a',
      'audio/x-m4a',
      'audio/aac',
      'audio/x-wav',
      'audio/wav',
    ]);
    if (!explicitSafeMimes.has(cleanMime)) {
      cb(new Error('فرمت فایل صوتی پشتیبانی نمی‌شود. لطفاً با فرمت MP4، WebM یا OGG ضبط کنید.'));
      return;
    }
    cb(null, true);
  },
});

export function handleSingleAudioUpload(req: Request, res: Response, next: NextFunction): void {
  upload.single('audio')(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({
        error: 'حجم فایل صوتی نباید بیشتر از ۱۰ مگابایت باشد.',
      });
      return;
    }
    const message = err instanceof Error ? err.message : 'خطا در دریافت فایل صوتی.';
    res.status(400).json({ error: message });
  });
}
