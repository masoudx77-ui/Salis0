import { formatBand, toPersianDigits } from '../lib/persian';

interface TrendPoint {
  sessionId: string;
  date: string;
  band: number;
  part: 1 | 2 | 3;
}

interface BandTrendChartProps {
  points: TrendPoint[];
  targetBand: number;
  onSelectSession?: (sessionId: string) => void;
}

export function BandTrendChart({
  points,
  targetBand,
  onSelectSession,
}: BandTrendChartProps) {
  if (points.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-xl bg-slate-50 px-6 text-center text-sm text-slate-500">
        پس از تکمیل اولین جلسه، نمودار روند نمره تخمینی شما اینجا نمایش داده می‌شود.
      </div>
    );
  }

  const width = 640;
  const height = 220;
  const padX = 42;
  const padY = 26;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const minBand = 3;
  const maxBand = 9;
  const toY = (band: number) =>
    padY + innerH - ((Math.max(minBand, Math.min(maxBand, band)) - minBand) / (maxBand - minBand)) * innerH;
  const toX = (idx: number) =>
    points.length === 1 ? padX + innerW / 2 : padX + (idx / (points.length - 1)) * innerW;

  const polyline = points.map((p, i) => `${toX(i)},${toY(p.band)}`).join(' ');
  const targetY = toY(targetBand);
  const gridBands = [4, 5.5, 7, 8.5];

  return (
    <div dir="ltr" className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-52 w-full min-w-[320px]"
        role="img"
        aria-label="نمودار روند نمره تخمینی اسپیکینگ"
      >
        {gridBands.map((b) => {
          const y = toY(b);
          return (
            <g key={b}>
              <line
                x1={padX}
                x2={width - padX}
                y1={y}
                y2={y}
                stroke="#e2e8f0"
                strokeWidth="1"
              />
              <text
                x={padX - 10}
                y={y + 4}
                textAnchor="end"
                fontSize="11"
                fill="#64748b"
              >
                {formatBand(b)}
              </text>
            </g>
          );
        })}

        {/* Target band dashed line */}
        <line
          x1={padX}
          x2={width - padX}
          y1={targetY}
          y2={targetY}
          stroke="#0f766e"
          strokeDasharray="5 5"
          strokeWidth="1.5"
          opacity="0.7"
        />
        <text
          x={width - padX}
          y={targetY - 6}
          textAnchor="end"
          fontSize="10"
          fill="#0f766e"
          fontWeight="600"
        >
          هدف {formatBand(targetBand)}
        </text>

        {/* Trend line */}
        {points.length > 1 && (
          <polyline
            fill="none"
            stroke="#0f766e"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polyline}
          />
        )}

        {/* Data points */}
        {points.map((pt, i) => {
          const cx = toX(i);
          const cy = toY(pt.band);
          return (
            <g
              key={pt.sessionId}
              className={onSelectSession ? 'cursor-pointer' : ''}
              onClick={() => onSelectSession?.(pt.sessionId)}
            >
              <circle cx={cx} cy={cy} r="5.5" fill="#ffffff" stroke="#0f766e" strokeWidth="2.5" />
              <text
                x={cx}
                y={cy - 11}
                textAnchor="middle"
                fontSize="11"
                fontWeight="600"
                fill="#0f172a"
              >
                {formatBand(pt.band)}
              </text>
              <text
                x={cx}
                y={height - 6}
                textAnchor="middle"
                fontSize="10"
                fill="#64748b"
              >
                {toPersianDigits(i + 1)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
