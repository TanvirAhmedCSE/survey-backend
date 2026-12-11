import { BadRequestException } from '@nestjs/common';

export type QuestionType =
  | 'mcq' | 'checkbox' | 'dropdown' | 'text' | 'paragraph'
  | 'rating' | 'scale' | 'date' | 'time' | 'file';

export interface Condition {
  questionId: string;
  equals?: string | number;
  notEquals?: string | number;
}

export interface Question {
  id: string;
  type: QuestionType;
  label: string;
  notQuestion?: boolean; // Name, ID etc: no marks, not counted
  role?: 'name' | 'id'; // only for notQuestion items: used for the merit list
  description?: string;
  image?: string; // Cloudinary URL
  images?: string[]; // Cloudinary URLs, max 3 (oldest first)
  required?: boolean;
  options?: string[]; // mcq, checkbox, dropdown
  scale?: { min: number; max: number; minLabel?: string; maxLabel?: string };
  maxFiles?: number; // file
  condition?: Condition;
  marks?: number;
  answer?: string | string[]; // correct answer, never sent to respondents
}

const TYPES: QuestionType[] = [
  'mcq', 'checkbox', 'dropdown', 'text', 'paragraph',
  'rating', 'scale', 'date', 'time', 'file',
];
const CHOICE: QuestionType[] = ['mcq', 'checkbox', 'dropdown'];
const MAX_QUESTIONS = 100;
const MAX_IMAGES = 3;
const MAX_TEXT = 2000;
const MAX_PARAGRAPH = 5000;

// only files uploaded to OUR Cloudinary account are accepted (blocks arbitrary URLs)
export function isCloudUrl(u: unknown): u is string {
  const cloud = process.env.CLOUDINARY_CLOUD_NAME;
  return (
    typeof u === 'string' &&
    !!cloud &&
    u.length < 500 &&
    u.startsWith(`https://res.cloudinary.com/${cloud}/`)
  );
}

const label40 = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 40) : '');

/** Validates the survey structure sent by the form builder (creator side). */
export function validateQuestions(input: unknown, marking?: string | null): Question[] {
  const tracked = marking === 'reveal' || marking === 'hidden';
  if (!Array.isArray(input)) {
    throw new BadRequestException('questions must be an array');
  }
  if (input.length > MAX_QUESTIONS) {
    throw new BadRequestException(`Max ${MAX_QUESTIONS} questions allowed`);
  }

  const seen = new Set<string>();
  const out: Question[] = [];

  input.forEach((raw: any, i: number) => {
    const n = i + 1;
    if (!raw || typeof raw !== 'object') {
      throw new BadRequestException(`Question ${n}: invalid object`);
    }
    if (typeof raw.id !== 'string' || !raw.id.trim()) {
      throw new BadRequestException(`Question ${n}: id is required`);
    }
    if (seen.has(raw.id)) {
      throw new BadRequestException(`Question ${n}: duplicate id "${raw.id}"`);
    }
    if (!TYPES.includes(raw.type)) {
      throw new BadRequestException(
        `Question ${n}: type must be one of ${TYPES.join(', ')}`,
      );
    }
    if (typeof raw.label !== 'string' || !raw.label.trim()) {
      throw new BadRequestException(`Question ${n}: label is required`);
    }

    const q: Question = {
      id: raw.id,
      type: raw.type,
      label: raw.label.trim(),
      required: !!raw.required,
    };

    if (typeof raw.description === 'string' && raw.description.trim()) {
      if (raw.description.length > 500) {
        throw new BadRequestException(`Question ${n}: description is too long (max 500)`);
      }
      q.description = raw.description.trim();
    }

    // old single `image` is still accepted and saved as `images`
    const imgs: unknown[] = Array.isArray(raw.images) ? raw.images : raw.image ? [raw.image] : [];
    if (imgs.length > MAX_IMAGES) {
      throw new BadRequestException(`Question ${n}: max ${MAX_IMAGES} images allowed`);
    }
    if (imgs.some((u) => !isCloudUrl(u))) {
      throw new BadRequestException(`Question ${n}: images must be uploaded images`);
    }
    if (imgs.length) q.images = imgs as string[];

    if (CHOICE.includes(raw.type)) {
      if (
        !Array.isArray(raw.options) ||
        raw.options.length < 2 ||
        raw.options.some((o: unknown) => typeof o !== 'string' || !o.trim())
      ) {
        throw new BadRequestException(
          `Question ${n}: ${raw.type} needs at least 2 non-empty options`,
        );
      }
      q.options = raw.options.map((o: string) => o.trim());
    }

    if (raw.type === 'scale') {
      const s = raw.scale ?? {};
      const min = s.min ?? 1;
      const max = s.max ?? 5;
      if (![0, 1].includes(min) || !Number.isInteger(max) || max < 2 || max > 10) {
        throw new BadRequestException(
          `Question ${n}: scale must start at 0 or 1 and end between 2 and 10`,
        );
      }
      const minLabel = label40(s.minLabel);
      const maxLabel = label40(s.maxLabel);
      q.scale = {
        min,
        max,
        ...(minLabel ? { minLabel } : {}),
        ...(maxLabel ? { maxLabel } : {}),
      };
    }

    if (raw.type === 'file') {
      const m = raw.maxFiles ?? 1;
      if (!Number.isInteger(m) || m < 1 || m > 5) {
        throw new BadRequestException(`Question ${n}: maxFiles must be 1-5`);
      }
      q.maxFiles = m;
    }

    if (raw.condition) {
      const c = raw.condition;
      // a condition may only point to an EARLIER question (prevents loops)
      if (typeof c.questionId !== 'string' || !seen.has(c.questionId)) {
        throw new BadRequestException(
          `Question ${n}: condition.questionId must refer to an earlier question`,
        );
      }
      if (c.equals === undefined && c.notEquals === undefined) {
        throw new BadRequestException(
          `Question ${n}: condition needs "equals" or "notEquals"`,
        );
      }
      q.condition = {
        questionId: c.questionId,
        ...(c.equals !== undefined && { equals: c.equals }),
        ...(c.notEquals !== undefined && { notEquals: c.notEquals }),
      };
    }

    if (raw.notQuestion === true) {
      q.notQuestion = true; // no answer key, no marks
      if (raw.role === 'name' || raw.role === 'id') q.role = raw.role;
    } else {
      if (typeof raw.marks === 'number' && raw.marks > 0 && raw.marks <= 1000) q.marks = raw.marks;
      const a = raw.answer;
      let valid = typeof a === 'string' && !!a.trim() && a.length <= MAX_PARAGRAPH;
      if (q.type === 'checkbox') valid = Array.isArray(a) && a.length > 0 && a.every((x: any) => q.options!.includes(x));
      else if (q.options) valid = q.options.includes(a);
      if (valid && q.type !== 'file') q.answer = a;
      // text, paragraph, file are optional; rating and scale are survey-only
      if (tracked && [...CHOICE, 'date', 'time'].includes(q.type) && (!q.marks || q.answer === undefined)) {
        throw new BadRequestException(`Question ${n}: set the correct answer and marks`);
      }
    }

    seen.add(q.id);
    out.push(q);
  });

  return out;
}

function conditionMet(cond: Condition, answers: Record<string, any>): boolean {
  const a = answers[cond.questionId];
  const has = (x: string | number) =>
    Array.isArray(a) ? a.map(String).includes(String(x)) : String(a) === String(x);
  if (cond.equals !== undefined) return has(cond.equals);
  if (cond.notEquals !== undefined) {
    const filled = Array.isArray(a) ? a.length > 0 : a !== undefined && a !== '';
    return filled && !has(cond.notEquals);
  }
  return true;
}

const isEmpty = (v: unknown) =>
  v === undefined ||
  v === null ||
  (typeof v === 'string' && v.trim() === '') ||
  (Array.isArray(v) && v.length === 0);

function validDate(v: unknown) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/**
 * Server-side validation of a respondent's submission.
 * - skips questions hidden by conditional logic
 * - required + visible + empty  -> error
 * - checks type rules (options, rating/scale range, date/time, file URLs, text length)
 * - hidden-question answers are dropped (never stored)
 */
export function validateAnswers(
  questions: Question[],
  rawAnswers: unknown,
): Record<string, unknown> {
  if (!rawAnswers || typeof rawAnswers !== 'object' || Array.isArray(rawAnswers)) {
    throw new BadRequestException('answers must be an object');
  }
  const answers = rawAnswers as Record<string, any>;
  const visible = new Map<string, boolean>();
  const errors: string[] = [];
  const clean: Record<string, unknown> = {};

  for (const q of questions) {
    const isVisible =
      !q.condition ||
      (visible.get(q.condition.questionId) === true &&
        conditionMet(q.condition, clean));
    visible.set(q.id, isVisible);
    if (!isVisible) continue;

    const val = answers[q.id];

    if (isEmpty(val)) {
      if (q.required) errors.push(`"${q.label}" is required`);
      continue;
    }

    const bad = (msg: string) => errors.push(`"${q.label}": ${msg}`);

    switch (q.type) {
      case 'mcq':
      case 'dropdown':
        if (typeof val !== 'string' || !q.options!.includes(val)) bad('invalid option');
        else clean[q.id] = val;
        break;

      case 'checkbox':
        if (
          !Array.isArray(val) ||
          val.some((x) => typeof x !== 'string' || !q.options!.includes(x))
        ) bad('invalid option');
        else clean[q.id] = [...new Set<string>(val)];
        break;

      case 'rating': {
        const num = Number(val);
        if (!Number.isInteger(num) || num < 1 || num > 5) bad('rating must be an integer 1-5');
        else clean[q.id] = num;
        break;
      }

      case 'scale': {
        const { min, max } = q.scale ?? { min: 1, max: 5 };
        const num = Number(val);
        if (!Number.isInteger(num) || num < min || num > max) bad(`value must be ${min}-${max}`);
        else clean[q.id] = num;
        break;
      }

      case 'text':
      case 'paragraph': {
        const limit = q.type === 'text' ? MAX_TEXT : MAX_PARAGRAPH;
        if (typeof val !== 'string' || val.length > limit) {
          bad(`text must be a string up to ${limit} chars`);
        } else clean[q.id] = val.trim();
        break;
      }

      case 'date':
        if (!validDate(val)) bad('invalid date');
        else clean[q.id] = val;
        break;

      case 'time':
        if (typeof val !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(val)) bad('invalid time');
        else clean[q.id] = val;
        break;

      case 'file': {
        const max = q.maxFiles ?? 1;
        if (!Array.isArray(val) || val.length > max || val.some((f) => !f || !isCloudUrl(f.url))) {
          bad(`upload up to ${max} file(s)`);
        } else {
          clean[q.id] = val.map((f: any) => ({
            url: f.url,
            name: String(f.name ?? 'file').slice(0, 200),
          }));
        }
        break;
      }
    }
  }

  if (errors.length) {
    throw new BadRequestException({
      statusCode: 400,
      message: 'Validation failed',
      errors,
    });
  }
  return clean;
}