import type { SessionRecord } from '../../shared/types.ts';

/**
 * Enforces server-side report gating for free users:
 * - Pro users always receive the full report.
 * - Free users receive the FULL report on their very first completed session (aha-moment).
 * - Subsequent free sessions return a BASIC report only (overall band + 1 error),
 *   stripping criteria breakdown, remaining errors, improved answers, and drills.
 */
export function maskSessionForViewer(session: SessionRecord, isPro: boolean): SessionRecord {
  if (!session.evaluation || session.status !== 'completed') {
    return session;
  }

  // Pro users or the free user's aha-moment first completed session get the full report
  if (isPro || session.reportTier === 'full') {
    return {
      ...session,
      reportTier: 'full',
    };
  }

  const ev = session.evaluation;
  return {
    ...session,
    reportTier: 'basic',
    evaluation: {
      mode: ev.mode,
      audio_available: ev.audio_available,
      provisional: ev.provisional,
      confidence: ev.confidence,
      overall_band: ev.overall_band,
      criteria: {
        fluency_coherence: null,
        lexical_resource: null,
        grammatical_range_accuracy: null,
        pronunciation: null,
      },
      top_errors: ev.top_errors.slice(0, 1),
      improved_answers: [],
      next_practice: {
        focus_fa: '',
        drills: [],
      },
      summary_fa: ev.summary_fa,
    },
  };
}
