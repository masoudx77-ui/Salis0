import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import type { Part1Seed, Part2Seed, Part3Seed } from '../../shared/types.ts';

const SEEDS_DIR = path.resolve(process.cwd(), 'data', 'seeds');

const FALLBACK_PART1: Part1Seed[] = [
  {
    id: 'p1-work-1',
    topicId: 'work_study',
    topicEn: 'Work & Study',
    topicFa: 'کار و تحصیل',
    question: 'Do you work or are you a student?',
  },
  {
    id: 'p1-home-1',
    topicId: 'hometown',
    topicEn: 'Hometown',
    topicFa: 'زادگاه و محل زندگی',
    question: 'What do you like most about the city where you live now?',
  },
  {
    id: 'p1-free-1',
    topicId: 'free_time',
    topicEn: 'Free Time',
    topicFa: 'اوقات فراغت',
    question: 'Do you prefer spending your free time indoors or outdoors? Why?',
  },
];

const FALLBACK_PART2: Part2Seed[] = [
  {
    id: 'p2-skill-1',
    topicEn: 'A Useful Skill',
    topicFa: 'یک مهارت کاربردی که یاد گرفتید',
    prompt: 'Describe a useful skill you learned that has helped you in daily life or work.',
    bulletPoints: [
      'What the skill is',
      'How and when you learned it',
      'Whether it was difficult to learn',
      'And explain why this skill is useful to you',
    ],
    followUp: 'Would you like to teach this skill to someone else in the future?',
  },
];

const FALLBACK_PART3: Part3Seed[] = [
  {
    id: 'p3-tech-1',
    topicEn: 'Technology & Communication',
    topicFa: 'فناوری و ارتباطات اجتماعی',
    descriptionFa: 'تحلیل تاثیر ابزارهای دیجیتال بر روابط انسانی، آموزش و بازار کار.',
    questions: [
      'How has technology changed the way people communicate with their families?',
      'Do you think online communication will ever fully replace face-to-face meetings?',
    ],
  },
];

function readSeedFile<T>(filename: string, fallback: T): T {
  try {
    const filePath = path.join(SEEDS_DIR, filename);
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export const seedsRouter = Router();

seedsRouter.get('/', (_req, res) => {
  const part1 = readSeedFile<Part1Seed[]>('part1.json', FALLBACK_PART1);
  const part2 = readSeedFile<Part2Seed[]>('part2.json', FALLBACK_PART2);
  const part3 = readSeedFile<Part3Seed[]>('part3.json', FALLBACK_PART3);
  res.json({ part1, part2, part3 });
});
