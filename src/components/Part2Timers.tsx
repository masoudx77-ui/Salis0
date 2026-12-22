import { useEffect, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { formatTimerSeconds } from '../lib/persian';

type TimerPhase = 'prep' | 'talk' | 'done';

const PREP_SECONDS = 60;
const TALK_SECONDS = 120;

interface Part2TimersProps {
  onPhaseChange?: (phase: TimerPhase) => void;
}

export function Part2Timers({ onPhaseChange }: Part2TimersProps) {
  const [phase, setPhase] = useState<TimerPhase>('prep');
  const [remaining, setRemaining] = useState(PREP_SECONDS);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    onPhaseChange?.(phase);
  }, [phase, onPhaseChange]);

  useEffect(() => {
    if (!running || phase === 'done') return;
    const id = window.setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          if (phase === 'prep') {
            setPhase('talk');
            return TALK_SECONDS;
          }
          setPhase('done');
          setRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, phase]);

  const switchPhase = (nextPhase: 'prep' | 'talk') => {
    setRunning(false);
    setPhase(nextPhase);
    setRemaining(nextPhase === 'prep' ? PREP_SECONDS : TALK_SECONDS);
  };

  const resetCurrent = () => {
    setRunning(false);
    setPhase('prep');
    setRemaining(PREP_SECONDS);
  };

  const total = phase === 'prep' ? PREP_SECONDS : TALK_SECONDS;
  const progressPct = phase === 'done' ? 100 : ((total - remaining) / total) * 100;

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          <button
            type="button"
            onClick={() => switchPhase('prep')}
            className={`min-h-[34px] rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap ${
              phase === 'prep' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            آماده‌سازی (۱ دقیقه)
          </button>
          <button
            type="button"
            onClick={() => switchPhase('talk')}
            className={`min-h-[34px] rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap ${
              phase === 'talk' || phase === 'done'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600'
            }`}
          >
            صحبت اصلی (۲ دقیقه)
          </button>
        </div>

        <span
          aria-live="off"
          className={`text-2xl font-bold tabular-nums ${
            phase === 'talk' && remaining <= 15 ? 'text-rose-600' : 'text-slate-900'
          }`}
        >
          {formatTimerSeconds(remaining)}
        </span>
      </div>

      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
        <div
          className={`h-full rounded-full transition-all ${
            phase === 'talk' ? 'bg-teal-700' : 'bg-slate-600'
          }`}
          style={{ width: `${Math.min(100, Math.max(0, progressPct))}%` }}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-600">
          {phase === 'prep' && 'در ۱ دقیقه یادداشت کوتاه بردارید.'}
          {phase === 'talk' && 'دکمه میکروفون را نگه دارید و پاسخ ۲ دقیقه‌ای خود را ضبط کنید.'}
          {phase === 'done' && 'زمان ۲ دقیقه به پایان رسید. می‌توانید پاسخ خود را ارسال کنید.'}
        </p>

        <div className="flex items-center gap-2">
          {phase !== 'done' && (
            <button
              type="button"
              onClick={() => setRunning((r) => !r)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 hover:bg-slate-100"
            >
              {running ? (
                <>
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  توقف
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                  شروع تایمر
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={resetCurrent}
            aria-label="بازنشانی تایمر"
            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-100"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
