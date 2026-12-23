import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Lock,
  Mic,
  Send,
  Square,
  Volume2,
  VolumeX,
  WifiOff,
} from 'lucide-react';
import { IELTS_PART_META, MAX_AUDIO_DURATION_SECONDS } from '../../shared/constants';
import type {
  Part1Seed,
  Part2Seed,
  Part3Seed,
  SessionRecord,
  SttSource,
} from '../../shared/types';
import { Part2Timers } from '../components/Part2Timers';
import { PrivacyConsentModal } from '../components/PrivacyConsentModal';
import { useAuth } from '../hooks/useAuth';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useToast } from '../hooks/useToast';
import { ApiError, apiRequest } from '../lib/api';
import { formatTimerSeconds, toPersianDigits } from '../lib/persian';
import { AudioRecorder, mapMicErrorToPersian } from '../lib/recorder';
import { isWebSpeechSupported, startDemoWebSpeech } from '../lib/sttFallback';
import { browserTTS } from '../lib/tts';

interface PracticePageProps {
  onNavigate: (path: string) => void;
}

interface SeedsPayload {
  part1: Part1Seed[];
  part2: Part2Seed[];
  part3: Part3Seed[];
}

export function PracticePage({ onNavigate }: PracticePageProps) {
  const { user, refreshUser, updateSettings } = useAuth();
  const { showToast } = useToast();
  const isOnline = useOnlineStatus();

  const [seeds, setSeeds] = useState<SeedsPayload | null>(null);
  const [seedsLoading, setSeedsLoading] = useState(true);
  const [selectedPart, setSelectedPart] = useState<1 | 2 | 3>(1);

  const [session, setSession] = useState<SessionRecord | null>(null);
  const [activeCueCard, setActiveCueCard] = useState<Part2Seed | null>(null);
  const [starting, setStarting] = useState(false);

  const [autoSpeak, setAutoSpeak] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);

  // Recording state
  const recorderRef = useRef<AudioRecorder | null>(null);
  const pointerHandledRef = useRef(false);
  const stopRecordingRef = useRef<() => Promise<void>>(async () => {});
  const resumedSessionIdRef = useRef<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [micHelp, setMicHelp] = useState<string | null>(null);

  // Processing & fallback states
  const [processingLabel, setProcessingLabel] = useState<string | null>(null);
  const [manualText, setManualText] = useState('');
  const [showTextInput, setShowTextInput] = useState(false);
  const [demoListening, setDemoListening] = useState(false);
  const stopDemoRef = useRef<(() => void) | null>(null);
  const [readyToEvaluate, setReadyToEvaluate] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [privacyModalOpen, setPrivacyModalOpen] = useState(false);
  const [savingPrivacy, setSavingPrivacy] = useState(false);

  useEffect(() => {
    let mounted = true;
    apiRequest<SeedsPayload>('/api/seeds')
      .then((data) => {
        if (mounted) setSeeds(data);
      })
      .catch(() => {
        showToast('دریافت سناریوهای تمرین با خطا مواجه شد.', 'error');
      })
      .finally(() => {
        if (mounted) setSeedsLoading(false);
      });
    return () => {
      mounted = false;
      browserTTS.stop();
      recorderRef.current?.cancel();
      stopDemoRef.current?.();
    };
  }, [showToast]);

  // Resume unfinished session from ?session=<id> query param
  useEffect(() => {
    if (!user || session) return;
    const params = new URLSearchParams(window.location.search);
    const resumeId = params.get('session')?.trim();
    if (!resumeId || resumedSessionIdRef.current === resumeId) return;
    resumedSessionIdRef.current = resumeId;

    apiRequest<{ session: SessionRecord }>(`/api/sessions/${encodeURIComponent(resumeId)}`)
      .then((res) => {
        if (res.session.status === 'completed') {
          onNavigate(`/report/${res.session.id}`);
          return;
        }
        setSession(res.session);
        setActiveCueCard(res.session.cueCard || null);
      })
      .catch(() => {
        window.history.replaceState({}, '', '/practice');
        showToast('جلسه مورد نظر یافت نشد یا منقضی شده است.', 'info');
      });
  }, [user, session, onNavigate, showToast]);

  useEffect(() => {
    if (!isRecording) {
      setRecordSeconds(0);
      return;
    }
    const id = window.setInterval(() => {
      setRecordSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isRecording]);

  useEffect(() => {
    if (isRecording && recordSeconds >= MAX_AUDIO_DURATION_SECONDS) {
      showToast('حداکثر زمان مجاز هر پاسخ (۲ دقیقه و ۳۰ ثانیه) به پایان رسید و صدا ارسال شد.', 'info');
      void stopRecordingRef.current();
    }
  }, [isRecording, recordSeconds, showToast]);

  const speakQuestion = async (text: string) => {
    if (!text) return;
    setIsSpeaking(true);
    try {
      await browserTTS.speak(text, 'en-GB');
    } finally {
      setIsSpeaking(false);
    }
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-5 py-16 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-8">
          <h1 className="text-xl font-bold text-slate-900">شروع تمرین اسپیکینگ</h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">
            برای ذخیره جلسات، بررسی سهمیه هفتگی و دریافت گزارش فارسی لطفاً وارد حساب خود شوید.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="min-h-[44px] rounded-lg bg-teal-700 px-6 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
            >
              ورود به حساب
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/signup')}
              className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-6 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              ثبت‌نام رایگان
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isPro = user.activePlan !== 'free';

  const startSession = async (params: {
    part: 1 | 2 | 3;
    scenarioId: string;
    topicLabelFa: string;
    firstQuestion: string;
    cueCard?: Part2Seed;
  }) => {
    if (!isOnline) {
      showToast('اتصال اینترنت برقرار نیست. لطفاً پس از وصل شدن دوباره تلاش کنید.', 'error');
      return;
    }
    setStarting(true);
    setMicHelp(null);
    setReadyToEvaluate(false);
    try {
      const res = await apiRequest<{ session: SessionRecord }>('/api/sessions', {
        method: 'POST',
        body: JSON.stringify({
          part: params.part,
          scenarioId: params.scenarioId,
          topicLabelFa: params.topicLabelFa,
          firstQuestion: params.firstQuestion,
          cueCard: params.cueCard || null,
        }),
      });
      setSession(res.session);
      setActiveCueCard(params.cueCard || res.session.cueCard || null);
      window.history.replaceState({}, '', `/practice?session=${encodeURIComponent(res.session.id)}`);
      void refreshUser();
      if (autoSpeak) {
        void speakQuestion(params.firstQuestion);
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'شروع جلسه انجام نشد.';
      showToast(msg, 'error');
    } finally {
      setStarting(false);
    }
  };

  const submitAnswer = async (payload: {
    audioBlob?: Blob;
    mimeType?: string;
    manualTranscript?: string;
    sttSource?: SttSource;
  }) => {
    if (!session) return;
    setProcessingLabel(
      payload.audioBlob
        ? 'در حال تبدیل صدا به متن و بررسی تلفظ...'
        : 'در حال ارسال پاسخ و آماده‌سازی سوال بعدی...'
    );

    try {
      const formData = new FormData();
      formData.append('sessionId', session.id);
      if (payload.manualTranscript) {
        formData.append('manualTranscript', payload.manualTranscript);
      }
      if (payload.sttSource) {
        formData.append('sttSource', payload.sttSource);
      }
      if (payload.audioBlob) {
        const ext = payload.mimeType?.includes('ogg')
          ? 'ogg'
          : payload.mimeType?.includes('mp4')
            ? 'mp4'
            : 'webm';
        formData.append('audio', payload.audioBlob, `answer.${ext}`);
      }

      const data = await apiRequest<{
        session: SessionRecord;
        transcript: string;
        examiner: { acknowledgement: string; nextQuestion: string; shouldEnd: boolean };
      }>('/api/ai/examiner/turn', {
        method: 'POST',
        body: formData,
      });

      setSession(data.session);
      setManualText('');
      setShowTextInput(false);

      if (data.examiner.shouldEnd) {
        setReadyToEvaluate(true);
        showToast('پرسش‌های این بخش به پایان رسید. می‌توانید گزارش ارزیابی را دریافت کنید.', 'success');
      } else if (autoSpeak) {
        const nextLine = `${data.examiner.acknowledgement} ${data.examiner.nextQuestion}`.trim();
        void speakQuestion(nextLine);
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'پردازش پاسخ انجام نشد.';
      showToast(msg, 'error');
      setShowTextInput(true);
    } finally {
      setProcessingLabel(null);
    }
  };

  const beginAudioCapture = async () => {
    browserTTS.stop();
    setMicHelp(null);

    try {
      const recorder = new AudioRecorder();
      recorderRef.current = recorder;
      await recorder.start();
      setIsRecording(true);
    } catch (err) {
      // Note: On Capacitor Android APK builds where WebView MediaRecorder fails,
      // plug in a native Capacitor voice-recorder adapter here.
      const message = mapMicErrorToPersian(err);
      setMicHelp(message);
      showToast(message, 'error');
    }
  };

  const handleStartRecording = async () => {
    if (!isOnline) {
      showToast('برای ارسال و ارزیابی صدا باید به اینترنت متصل باشید.', 'error');
      return;
    }
    if (processingLabel || evaluating || isRecording) return;
    if (!user.privacyNoticeAccepted) {
      setPrivacyModalOpen(true);
      return;
    }
    await beginAudioCapture();
  };

  const handleAcceptPrivacy = async () => {
    setSavingPrivacy(true);
    try {
      await updateSettings({ privacyNoticeAccepted: true });
      setPrivacyModalOpen(false);
      await beginAudioCapture();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'ثبت تاییدیه حریم خصوصی انجام نشد.';
      showToast(msg, 'error');
    } finally {
      setSavingPrivacy(false);
    }
  };

  const handleStopRecording = async () => {
    if (!isRecording || !recorderRef.current) return;
    setIsRecording(false);
    try {
      const recorded = await recorderRef.current.stop();
      if (recorded.blob.size < 400) {
        showToast('مدت ضبط خیلی کوتاه بود. لطفاً دکمه را نگه دارید و کامل‌تر صحبت کنید.', 'info');
        return;
      }
      await submitAnswer({ audioBlob: recorded.blob, mimeType: recorded.mimeType });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'خطا در توقف ضبط صدا.';
      showToast(message, 'error');
    }
  };
  stopRecordingRef.current = handleStopRecording;

  const handleDemoSpeechToggle = () => {
    if (demoListening) {
      stopDemoRef.current?.();
      stopDemoRef.current = null;
      setDemoListening(false);
      return;
    }
    if (!isWebSpeechSupported()) {
      showToast('مرورگر شما از حالت دمو Web Speech پشتیبانی نمی‌کند.', 'info');
      return;
    }
    setShowTextInput(true);
    setDemoListening(true);
    stopDemoRef.current = startDemoWebSpeech({
      onTranscript: (text) => setManualText(text),
      onError: (msg) => {
        showToast(msg, 'error');
        setDemoListening(false);
      },
      onEnd: () => setDemoListening(false),
    });
  };

  const handleManualSubmit = async () => {
    const trimmed = manualText.trim();
    if (!trimmed) {
      showToast('لطفاً متن پاسخ خود را به انگلیسی وارد کنید.', 'info');
      return;
    }
    if (demoListening) {
      stopDemoRef.current?.();
      setDemoListening(false);
    }
    await submitAnswer({
      manualTranscript: trimmed,
      sttSource: 'web_speech_demo',
    });
  };

  const handleEvaluate = async () => {
    if (!session) return;
    const answered = session.turns.filter((t) => t.userTranscript.trim().length > 0).length;
    if (answered === 0) {
      showToast('برای دریافت گزارش باید حداقل به یک سوال پاسخ دهید.', 'info');
      return;
    }
    setEvaluating(true);
    try {
      await apiRequest('/api/ai/examiner/evaluate', {
        method: 'POST',
        body: JSON.stringify({ sessionId: session.id }),
      });
      showToast('گزارش ارزیابی شما آماده شد.', 'success');
      onNavigate(`/report/${session.id}`);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'تولید گزارش انجام نشد.';
      showToast(msg, 'error');
    } finally {
      setEvaluating(false);
    }
  };

  // Active session view
  if (session) {
    const currentTurn = session.turns[session.turns.length - 1];
    const answeredTurns = session.turns.filter((t) => t.userTranscript.trim().length > 0);
    const busy = Boolean(processingLabel) || evaluating || !isOnline;

    return (
      <div className="mx-auto max-w-3xl px-5 py-6 sm:px-8 sm:py-10">
        {!isOnline && (
          <div
            role="alert"
            className="mb-4 flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900"
          >
            <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>اتصال اینترنت قطع است. ضبط صدا و دریافت گزارش پس از اتصال مجدد فعال می‌شوند.</span>
          </div>
        )}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              browserTTS.stop();
              recorderRef.current?.cancel();
              setSession(null);
              setActiveCueCard(null);
              resumedSessionIdRef.current = null;
              window.history.replaceState({}, '', '/practice');
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
            تغییر سناریو
          </button>

          <div className="flex items-center gap-4 text-xs text-slate-600">
            <span>
              {IELTS_PART_META[session.part].shortFa} · {session.topicLabelFa}
            </span>
            <button
              type="button"
              onClick={() => {
                setAutoSpeak((prev) => !prev);
                if (autoSpeak) browserTTS.stop();
              }}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {autoSpeak ? (
                <>
                  <Volume2 className="h-4 w-4 text-teal-700" aria-hidden="true" />
                  پخش خودکار
                </>
              ) : (
                <>
                  <VolumeX className="h-4 w-4 text-slate-500" aria-hidden="true" />
                  بی‌صدا
                </>
              )}
            </button>
          </div>
        </div>

        <div className="space-y-5">
          {/* Current examiner prompt */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-slate-500">
                سوال آزمون‌گیرنده ({toPersianDigits(answeredTurns.length + 1)})
              </span>
              <button
                type="button"
                onClick={() => speakQuestion(currentTurn?.question || '')}
                disabled={isSpeaking}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                <Volume2 className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                {isSpeaking ? 'در حال پخش...' : 'پخش مجدد صدا'}
              </button>
            </div>

            <p dir="ltr" className="mt-4 text-left text-lg font-semibold leading-relaxed text-slate-900 sm:text-xl">
              {currentTurn?.question}
            </p>

            {/* Part 2 Cue card & timers */}
            {session.part === 2 && activeCueCard && (
              <div className="mt-5 space-y-4 border-t border-slate-200 pt-5">
                <div dir="ltr" className="rounded-xl bg-slate-50 p-4 text-left text-sm text-slate-800">
                  <p className="font-semibold text-slate-900">You should say:</p>
                  <ul className="mt-2 list-disc space-y-1 pl-5">
                    {activeCueCard.bulletPoints.map((pt) => (
                      <li key={pt}>{pt}</li>
                    ))}
                  </ul>
                </div>
                <Part2Timers />
              </div>
            )}
          </div>

          {/* Push-to-talk control */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
            {micHelp && (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-right text-xs leading-relaxed text-amber-900"
              >
                {micHelp}
              </div>
            )}

            {processingLabel ? (
              <div className="py-6">
                <div className="mx-auto h-9 w-9 animate-spin rounded-full border-2 border-slate-200 border-t-teal-700" />
                <p className="mt-3 text-sm font-medium text-slate-700">{processingLabel}</p>
              </div>
            ) : readyToEvaluate ? (
              <div className="py-4">
                <p className="text-sm font-semibold text-slate-900">
                  پاسخ‌های این بخش ثبت شد.
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  اکنون می‌توانید گزارش کامل نمره تخمینی و اصلاح فارسی خطاها را دریافت کنید.
                </p>
                <button
                  type="button"
                  onClick={handleEvaluate}
                  disabled={evaluating}
                  className="mt-5 min-h-[48px] rounded-lg bg-teal-700 px-7 py-3 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  {evaluating ? 'در حال ارزیابی دقیق...' : 'دریافت گزارش ارزیابی'}
                </button>
              </div>
            ) : (
              <>
                <div className="flex flex-col items-center">
                  <button
                    type="button"
                    aria-label={isRecording ? 'پایان ضبط و ارسال پاسخ' : 'برای ضبط صدا نگه دارید یا بزنید'}
                    onPointerDown={(e) => {
                      if (e.pointerType === 'touch') {
                        e.preventDefault();
                        pointerHandledRef.current = true;
                        void handleStartRecording();
                      }
                    }}
                    onPointerUp={(e) => {
                      if (e.pointerType === 'touch') {
                        e.preventDefault();
                        pointerHandledRef.current = true;
                        if (isRecording) {
                          void handleStopRecording();
                        }
                      }
                    }}
                    onPointerCancel={() => {
                      pointerHandledRef.current = false;
                    }}
                    onClick={() => {
                      // Suppress trailing synthetic click triggered after touch pointer events
                      if (pointerHandledRef.current) {
                        pointerHandledRef.current = false;
                        return;
                      }
                      if (isRecording) {
                        void handleStopRecording();
                      } else {
                        void handleStartRecording();
                      }
                    }}
                    disabled={busy}
                    className={`flex h-24 w-24 select-none touch-none items-center justify-center rounded-full transition-all active:scale-95 disabled:opacity-60 ${
                      isRecording
                        ? 'bg-rose-600 text-white shadow-lg ring-8 ring-rose-100'
                        : 'bg-teal-700 text-white shadow-md hover:bg-teal-800'
                    }`}
                  >
                    {isRecording ? (
                      <Square className="h-8 w-8" aria-hidden="true" />
                    ) : (
                      <Mic className="h-9 w-9" aria-hidden="true" />
                    )}
                  </button>

                  <p className="mt-4 text-sm font-semibold text-slate-900 tabular-nums">
                    {isRecording
                      ? `در حال ضبط... ${formatTimerSeconds(recordSeconds)}`
                      : 'برای صحبت نگه دارید یا یک بار بزنید'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    پس از پایان پاسخ دوباره بزنید (یا انگشت را رها کنید) تا بررسی شود.
                  </p>
                </div>

                {/* Fallback text / Web Speech demo controls */}
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3 border-t border-slate-100 pt-4 text-xs">
                  <button
                    type="button"
                    onClick={() => setShowTextInput((v) => !v)}
                    className="min-h-[36px] text-slate-600 underline-offset-4 hover:text-slate-900 hover:underline"
                  >
                    {showTextInput ? 'بستن تایپ پاسخ' : 'ارسال متنی (بدون صدا)'}
                  </button>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <button
                    type="button"
                    onClick={handleDemoSpeechToggle}
                    className="min-h-[36px] text-slate-600 underline-offset-4 hover:text-slate-900 hover:underline"
                  >
                    {demoListening ? 'توقف Web Speech (کیفیت دمو)' : 'تشخیص گفتار مرورگر (کیفیت دمو)'}
                  </button>
                </div>

                {showTextInput && (
                  <div className="mt-4 space-y-2.5 text-right">
                    <p className="text-xs text-amber-800">
                      توجه: در حالت متنی یا کیفیت دمو مرورگر، فایل صوتی ارسال نمی‌شود و معیار تلفظ «نامشخص» ثبت می‌شود.
                    </p>
                    <textarea
                      dir="ltr"
                      rows={3}
                      value={manualText}
                      onChange={(e) => setManualText(e.target.value)}
                      placeholder="Type or dictate your English answer here..."
                      className="w-full rounded-xl border border-slate-300 bg-white p-3 text-left text-sm text-slate-900 focus:border-teal-700"
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={handleManualSubmit}
                        disabled={busy}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                      >
                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
                        ارسال پاسخ متنی
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Answered transcript history */}
          {answeredTurns.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-bold text-slate-900">
                  پاسخ‌های ثبت‌شده ({toPersianDigits(answeredTurns.length)})
                </h2>
                {!readyToEvaluate && (
                  <button
                    type="button"
                    onClick={handleEvaluate}
                    disabled={busy}
                    className="min-h-[38px] rounded-lg border border-teal-700 px-3.5 text-xs font-semibold text-teal-700 hover:bg-teal-50 disabled:opacity-60"
                  >
                    {evaluating ? 'در حال ارزیابی...' : 'پایان و دریافت گزارش'}
                  </button>
                )}
              </div>

              <div className="mt-4 divide-y divide-slate-100">
                {answeredTurns.map((turn, idx) => (
                  <div key={turn.id} className="py-3 text-sm">
                    <p dir="ltr" className="text-left text-xs font-medium text-slate-500">
                      Q{idx + 1}: {turn.question}
                    </p>
                    <p dir="ltr" className="mt-1 text-left text-slate-800">
                      {turn.userTranscript}
                    </p>
                    {(turn.sttSource === 'web_speech_demo' || turn.sttSource === 'groq_whisper') && (
                      <p className="mt-1 text-[11px] text-amber-700">
                        {turn.sttSource === 'groq_whisper'
                          ? 'ثبت‌شده با تبدیل پشتیبان (فقط متن — بدون ارزیابی تلفظ)'
                          : 'ثبت‌شده با کیفیت دمو (فقط متن — بدون ارزیابی تلفظ)'}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <PrivacyConsentModal
          open={privacyModalOpen}
          saving={savingPrivacy}
          onAccept={() => void handleAcceptPrivacy()}
          onCancel={() => setPrivacyModalOpen(false)}
        />
      </div>
    );
  }

  // Scenario picker view
  return (
    <div className="mx-auto max-w-5xl px-5 py-8 sm:px-8 sm:py-12">
      {!isOnline && (
        <div
          role="alert"
          className="mb-5 flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900"
        >
          <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>اتصال اینترنت قطع است. برای شروع جلسه جدید لطفاً اتصال خود را بررسی کنید.</span>
        </div>
      )}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">انتخاب سناریوی تمرین</h1>
          <p className="mt-2 text-sm text-slate-600">
            {user.activePlan === 'free' ? (
              <>
                سهمیه هفتگی رایگان: {toPersianDigits(user.weeklySessionsUsed)} از{' '}
                {user.weeklySessionLimit === null ? 'نامحدود' : toPersianDigits(user.weeklySessionLimit)} جلسه
              </>
            ) : (
              <>
                {user.activePlan === 'exam_sprint'
                  ? 'مصرف پاس ۱۴ روزه:'
                  : 'سقف مصرف منصفانه ماهانه:'}{' '}
                {toPersianDigits(user.monthlySessionsUsed)} از{' '}
                {user.monthlySessionLimit === null ? 'نامحدود' : toPersianDigits(user.monthlySessionLimit)} جلسه
              </>
            )}
          </p>
        </div>

        {/* Segmented control for Part 1 / 2 / 3 */}
        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          {([1, 2, 3] as const).map((part) => (
            <button
              key={part}
              type="button"
              onClick={() => setSelectedPart(part)}
              className={`min-h-[38px] whitespace-nowrap rounded-md px-4 text-xs font-semibold transition-colors ${
                selectedPart === part
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {IELTS_PART_META[part].shortFa}
            </button>
          ))}
        </div>
      </div>

      <p className="mt-4 text-sm text-slate-600">
        {IELTS_PART_META[selectedPart].descriptionFa} · {IELTS_PART_META[selectedPart].durationFa}
      </p>

      {selectedPart !== 1 && !isPro && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <div className="flex items-center gap-2.5">
            <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>بخش‌های ۲ و ۳ مخصوص طرح حرفه‌ای هستند. در طرح رایگان می‌توانید بخش ۱ را تمرین کنید.</span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/pricing')}
            className="min-h-[38px] rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
          >
            مشاهده تعرفه‌ها
          </button>
        </div>
      )}

      {seedsLoading ? (
        <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          در حال بارگذاری موضوعات تمرین...
        </div>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {selectedPart === 1 &&
            seeds?.part1.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5"
              >
                <div>
                  <p className="text-xs font-medium text-teal-700">{item.topicFa}</p>
                  <p dir="ltr" className="mt-2.5 text-left text-sm font-medium leading-relaxed text-slate-900">
                    {item.question}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={starting}
                  onClick={() =>
                    startSession({
                      part: 1,
                      scenarioId: item.id,
                      topicLabelFa: item.topicFa,
                      firstQuestion: item.question,
                    })
                  }
                  className="mt-5 min-h-[42px] w-full rounded-lg bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  شروع مصاحبه
                </button>
              </div>
            ))}

          {selectedPart === 2 &&
            seeds?.part2.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5"
              >
                <div>
                  <p className="text-xs font-medium text-teal-700">{item.topicFa}</p>
                  <p dir="ltr" className="mt-2.5 text-left text-sm font-medium leading-relaxed text-slate-900">
                    {item.prompt}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={starting || !isPro}
                  onClick={() =>
                    startSession({
                      part: 2,
                      scenarioId: item.id,
                      topicLabelFa: item.topicFa,
                      firstQuestion: item.prompt,
                      cueCard: item,
                    })
                  }
                  className="mt-5 min-h-[42px] w-full rounded-lg bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800 disabled:bg-slate-200 disabled:text-slate-500"
                >
                  {isPro ? 'شروع کیوکارت' : 'نیاز به اشتراک حرفه‌ای'}
                </button>
              </div>
            ))}

          {selectedPart === 3 &&
            seeds?.part3.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5"
              >
                <div>
                  <p className="text-xs font-medium text-teal-700">{item.topicFa}</p>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">{item.descriptionFa}</p>
                  <p dir="ltr" className="mt-2.5 text-left text-sm font-medium leading-relaxed text-slate-900">
                    {item.questions[0]}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={starting || !isPro}
                  onClick={() =>
                    startSession({
                      part: 3,
                      scenarioId: item.id,
                      topicLabelFa: item.topicFa,
                      firstQuestion: item.questions[0],
                    })
                  }
                  className="mt-5 min-h-[42px] w-full rounded-lg bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800 disabled:bg-slate-200 disabled:text-slate-500"
                >
                  {isPro ? 'شروع بحث عمیق' : 'نیاز به اشتراک حرفه‌ای'}
                </button>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
