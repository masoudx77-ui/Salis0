import type { PaidPlanId, PlanId } from './constants.ts';

export type UserRole = 'user' | 'admin';
export type SelfLevel = 'beginner' | 'intermediate' | 'upper_intermediate' | 'advanced';
export type ErrorType = 'grammar' | 'vocabulary' | 'fluency' | 'pronunciation';
export type SttSource = 'gemini_audio' | 'groq_whisper' | 'web_speech_demo';
export type ReportTier = 'full' | 'basic';
export type ConfidenceLevel = 'low' | 'medium' | 'high';
export type PaymentProviderId = 'zarinpal' | 'bazaar_iab' | 'myket_iab' | 'admin_manual';
export type PurchaseStatus = 'pending' | 'verified' | 'cancelled' | 'refunded';

export interface PublicUser {
  id: string;
  email: string;
  name: string | null;
  role: UserRole;
  targetBand: number;
  examDate: string | null;
  selfLevel: SelfLevel | null;
  onboardedAt: string | null;
  createdAt: string;
  keepAudioHistory: boolean;
  privacyNoticeAccepted: boolean;
  firstCompletedSessionId: string | null;
  activePlan: PlanId;
  subscriptionExpiresAt: string | null;
  weeklySessionsUsed: number;
  weeklySessionLimit: number | null; // null = pro
  monthlySessionsUsed: number;
  monthlySessionLimit: number | null; // 80 for pro
}

export interface PurchaseRecord {
  id: string;
  userId: string;
  provider: PaymentProviderId;
  productId: PaidPlanId;
  token: string;
  refId: string | null;
  amountToman: number;
  status: PurchaseStatus;
  verifiedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
}

export interface EvaluationCriteria {
  fluency_coherence: number | null;
  lexical_resource: number | null;
  grammatical_range_accuracy: number | null;
  pronunciation: number | null;
}

export interface TopError {
  type: ErrorType;
  user_said: string | null;
  better: string;
  explanation_fa: string;
}

export interface ImprovedAnswer {
  question: string;
  sample_band7_answer: string;
}

export interface NextPracticePlan {
  focus_fa: string;
  drills: string[]; // exactly 3
}

export interface EvaluationResult {
  mode: 'evaluate';
  audio_available: boolean;
  provisional: boolean;
  confidence: ConfidenceLevel;
  overall_band: number | null;
  criteria: EvaluationCriteria;
  top_errors: TopError[];
  improved_answers: ImprovedAnswer[];
  next_practice: NextPracticePlan;
  summary_fa: string;
}

export interface TurnRecord {
  id: string;
  sessionId: string;
  orderIndex: number;
  question: string;
  userTranscript: string;
  audioUrl?: string | null;
  audioRetained?: boolean;
  hasAudio: boolean;
  examinerText: string;
  sttSource: SttSource | null;
  createdAt: string;
}

export interface SessionRecord {
  id: string;
  userId: string;
  part: 1 | 2 | 3;
  scenarioId: string;
  topicLabelFa: string;
  cueCard?: Part2Seed | null;
  quotaCharged?: boolean;
  startedAt: string;
  finishedAt: string | null;
  overallBand: number | null;
  audioAvailable: boolean;
  provisional: boolean;
  confidence: ConfidenceLevel | null;
  reportTier: ReportTier;
  evaluation: EvaluationResult | null;
  status: 'active' | 'completed';
  turns: TurnRecord[];
}

export interface PracticePlanRecord {
  id: string;
  userId: string;
  date: string;
  focusFa: string;
  drills: string[];
  completed: boolean;
  createdAt: string;
}

export interface Part1Seed {
  id: string;
  topicId: string;
  topicEn: string;
  topicFa: string;
  question: string;
}

export interface Part2Seed {
  id: string;
  topicEn: string;
  topicFa: string;
  prompt: string;
  bulletPoints: string[];
  followUp: string;
}

export interface Part3Seed {
  id: string;
  topicEn: string;
  topicFa: string;
  descriptionFa: string;
  questions: string[];
}
