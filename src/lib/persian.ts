const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toPersianDigits(input: string | number): string {
  return String(input).replace(/\d/g, (digit) => PERSIAN_DIGITS[Number(digit)] ?? digit);
}

export function formatBand(band: number | null | undefined): string {
  if (band === null || band === undefined || Number.isNaN(band)) return '—';
  const formatted = Number.isInteger(band) ? band.toFixed(1) : band.toFixed(1);
  return toPersianDigits(formatted);
}

export function formatToman(amount: number): string {
  if (amount === 0) return '۰ تومان';
  const grouped = Math.round(amount).toLocaleString('en-US');
  return `${toPersianDigits(grouped)} تومان`;
}

export function formatPersianDate(isoString: string | null | undefined): string {
  if (!isoString) return 'تعیین نشده';
  try {
    const date = new Date(isoString);
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(date);
  } catch {
    return toPersianDigits(isoString.slice(0, 10));
  }
}

export function formatTimerSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${toPersianDigits(String(mins).padStart(2, '0'))}:${toPersianDigits(String(secs).padStart(2, '0'))}`;
}
