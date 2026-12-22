import fs from 'node:fs';
import path from 'node:path';

const PROMPT_PATH = path.resolve(process.cwd(), 'server/lib/ai/prompts/examiner.system.txt');

let cachedSystemPrompt: string | null = null;

export function loadExaminerSystemPrompt(): string {
  if (cachedSystemPrompt) return cachedSystemPrompt;
  cachedSystemPrompt = fs.readFileSync(PROMPT_PATH, 'utf-8').trim();
  return cachedSystemPrompt;
}

export function buildExaminerTurnSystemPrompt(params: {
  part: 1 | 2 | 3;
  targetBand: number;
  topicLabelFa: string;
  turnCount: number;
}): string {
  const partRules =
    params.part === 1
      ? 'This is IELTS Speaking Part 1 (familiar personal topics). Ask concise, natural questions about everyday life. Keep each question 1 short sentence. After 4-5 answered turns, set shouldEnd to true.'
      : params.part === 2
        ? 'This is IELTS Speaking Part 2 (individual long turn cue card). The candidate just delivered their main response. Ask 1 brief, realistic rounding-off question directly related to what they said. After 1-2 follow-up turns, set shouldEnd to true.'
        : 'This is IELTS Speaking Part 3 (abstract two-way discussion). Ask challenging, analytical follow-up questions that push the candidate to justify opinions, compare perspectives, or speculate. After 4 answered turns, set shouldEnd to true.';

  return [
    loadExaminerSystemPrompt(),
    '',
    'ACTIVE MODE: LIVE',
    partRules,
    `Candidate target band: ${params.targetBand.toFixed(1)}. Adapt vocabulary and follow-up depth appropriately.`,
    `Topic context (Persian): ${params.topicLabelFa}.`,
    `Completed turns so far (including the current answer): ${params.turnCount}.`,
    'In the transcript field, accurately transcribe what the candidate actually said in the audio (or return empty string if audio is silent/unintelligible). Never invent user answers.',
    'Respond with JSON matching the requested LIVE schema.',
  ].join('\n');
}

export function buildEvaluationSystemPrompt(params: {
  part: 1 | 2 | 3;
  targetBand: number;
  hasAudio: boolean;
}): string {
  const audioRule = params.hasAudio
    ? 'audio_available=true: Audio recordings from the candidate are attached. Assess pronunciation directly from the audio. Set provisional=false unless the audio is extremely short or noisy.'
    : 'audio_available=false: NO usable audio is available (transcript only). You MUST set criteria.pronunciation=null, provisional=true, confidence="low", and note this clearly in Persian in summary_fa.';

  return [
    loadExaminerSystemPrompt(),
    '',
    'ACTIVE MODE: EVALUATE',
    `Part evaluated: IELTS Speaking Part ${params.part}. Target band: ${params.targetBand.toFixed(1)}.`,
    audioRule,
    'Include EXACTLY 3 drills in next_practice.drills (in Persian).',
    'Return at most 3 items in top_errors and 1 to 3 items in improved_answers.',
    'Respond with strictly valid JSON matching the requested EVALUATE schema.',
  ].join('\n');
}
