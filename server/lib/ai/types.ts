import type { EvaluationResult, SttSource } from '../../../shared/types.ts';

export interface TranscriptionResult {
  text: string;
  segments?: Array<{ start: number; end: number; text: string }>;
  source: SttSource;
}

export interface STTProvider {
  readonly id: SttSource;
  transcribe(audioBuffer: Buffer, mimeType: string, lang?: string): Promise<TranscriptionResult>;
}

export interface ExaminerHistoryTurn {
  question: string;
  userTranscript: string;
}

export interface ExaminerTurnInput {
  part: 1 | 2 | 3;
  targetBand: number;
  topicLabelFa: string;
  history: ExaminerHistoryTurn[];
  currentQuestion: string;
  userTranscript: string;
  userAudio?: { buffer: Buffer; mimeType: string } | null;
}

export interface ExaminerTurnOutput {
  transcript?: string;
  acknowledgement: string;
  nextQuestion: string;
  shouldEnd: boolean;
}

export interface ExaminerEvaluateInput {
  part: 1 | 2 | 3;
  targetBand: number;
  topicLabelFa: string;
  history: ExaminerHistoryTurn[];
  hasAudio: boolean;
  latestAudio?: { buffer: Buffer; mimeType: string } | null;
  audioClips?: Array<{ buffer: Buffer; mimeType: string }>;
}

export interface ExaminerProvider {
  generateTurn(input: ExaminerTurnInput): Promise<ExaminerTurnOutput>;
  evaluateSession(input: ExaminerEvaluateInput): Promise<EvaluationResult>;
}

export interface TTSProvider {
  speak(text: string, voice?: string): Promise<void>;
  stop(): void;
}
