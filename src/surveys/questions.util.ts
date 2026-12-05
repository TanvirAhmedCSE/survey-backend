import { BadRequestException } from '@nestjs/common';

export type QuestionType = 'mcq' | 'text' | 'rating';

export interface Condition {
  questionId: string;
  equals?: string | number;
  notEquals?: string | number;
}

export interface Question {
  id: string;
  type: QuestionType;
  label: string;
  required?: boolean;
  options?: string[]; // mcq only
  condition?: Condition;
}

const TYPES: QuestionType[] = ['mcq', 'text', 'rating'];
const MAX_QUESTIONS = 100;
const MAX_TEXT = 2000;

/** Validates the survey structure sent by the form builder (creator side). */
export function validateQuestions(input: unknown): Question[] {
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

    if (raw.type === 'mcq') {
      if (
        !Array.isArray(raw.options) ||
        raw.options.length < 2 ||
        raw.options.some((o: unknown) => typeof o !== 'string' || !o.trim())
      ) {
        throw new BadRequestException(
          `Question ${n}: mcq needs at least 2 non-empty options`,
        );
      }
      q.options = raw.options.map((o: string) => o.trim());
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

    seen.add(q.id);
    out.push(q);
  });

  return out;
}

function conditionMet(cond: Condition, answers: Record<string, any>): boolean {
  const a = answers[cond.questionId];
  if (cond.equals !== undefined) return String(a) === String(cond.equals);
  if (cond.notEquals !== undefined) {
    return a !== undefined && a !== '' && String(a) !== String(cond.notEquals);
  }
  return true;
}

const isEmpty = (v: unknown) =>
  v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

/**
 * Server-side validation of a respondent's submission.
 * - skips questions hidden by conditional logic
 * - required + visible + empty  -> error
 * - checks type rules (mcq option exists, rating 1-5, text length)
 * - hidden-question answers are dropped (never stored)
 */
export function validateAnswers(
  questions: Question[],
  rawAnswers: unknown,
): Record<string, string | number> {
  if (!rawAnswers || typeof rawAnswers !== 'object' || Array.isArray(rawAnswers)) {
    throw new BadRequestException('answers must be an object');
  }
  const answers = rawAnswers as Record<string, any>;
  const visible = new Map<string, boolean>();
  const errors: string[] = [];
  const clean: Record<string, string | number> = {};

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

    if (q.type === 'mcq') {
      if (typeof val !== 'string' || !q.options!.includes(val)) {
        errors.push(`"${q.label}": invalid option`);
        continue;
      }
      clean[q.id] = val;
    } else if (q.type === 'rating') {
      const num = Number(val);
      if (!Number.isInteger(num) || num < 1 || num > 5) {
        errors.push(`"${q.label}": rating must be an integer 1-5`);
        continue;
      }
      clean[q.id] = num;
    } else {
      if (typeof val !== 'string' || val.length > MAX_TEXT) {
        errors.push(`"${q.label}": text must be a string up to ${MAX_TEXT} chars`);
        continue;
      }
      clean[q.id] = val.trim();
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
