import { formatBand } from '../lib/persian';

interface BandBadgeProps {
  band: number | null;
  label?: string;
  size?: 'sm' | 'lg';
}

export function BandBadge({ band, label = 'نمره تخمینی', size = 'sm' }: BandBadgeProps) {
  if (size === 'lg') {
    return (
      <div className="inline-flex flex-col items-start">
        <span className="text-xs font-medium text-slate-500">{label}</span>
        <span className="mt-1 text-4xl font-bold text-teal-700 tabular-nums">
          {formatBand(band)}
        </span>
      </div>
    );
  }

  return (
    <span className="inline-flex items-baseline gap-1.5 text-sm text-slate-700">
      <span className="text-xs text-slate-500">{label}:</span>
      <span className="font-bold text-teal-700 tabular-nums">{formatBand(band)}</span>
    </span>
  );
}
