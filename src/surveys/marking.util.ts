import { BadRequestException } from '@nestjs/common';
import type { Question } from './questions.util';

export type Marks = Record<string, { got: number | null; max: number }>;
const norm = (v: unknown) => String(v ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

export function autoMarks(questions: Question[], answers: Record<string, any>, shown: Set<string>): Marks {
  const out: Marks = {};
  for (const q of questions) {
    if (!shown.has(q.id)) continue; // hidden by condition: not part of the total
    const max = q.marks ?? 0;
    const key = q.answer;
    const val = answers[q.id];
    let got: number | null = 0;
    if (max > 0 && key === undefined) got = null; // creator checks it later
    else if (max > 0) {
      const ok = Array.isArray(key)
        ? Array.isArray(val) && val.length === key.length && key.every((k) => val.includes(k))
        : val !== undefined && norm(val) === norm(key);
      got = ok ? max : 0;
    }
    out[q.id] = { got, max };
  }
  return out;
}

type Late = { lateSeconds?: number | null; lateMinutes?: number | null; lateDeductPct?: number | null };
const round2 = (n: number) => Math.round(n * 100) / 100;

export function totals(marks: unknown, questions: Question[] = [], late: Late = {}) {
  const skip = new Set(questions.filter((q) => q.notQuestion).map((q) => q.id));
  const t = { right: 0, partial: 0, wrong: 0, got: 0, deducted: 0, final: 0, total: 0 };
  for (const [id, m] of Object.entries((marks ?? {}) as Marks)) {
    if (skip.has(id)) continue;
    t.total += m.max;
    t.got += m.got ?? 0;
    if (m.max > 0 && m.got !== null) {
      if (m.got >= m.max) t.right++;
      else if (m.got > 0) t.partial++;
      else t.wrong++;
    }
  }
  const mins = late.lateSeconds ? Math.ceil(late.lateSeconds / 60) : late.lateMinutes ?? 0;
  t.deducted = round2(Math.min(t.got, (t.got * (late.lateDeductPct ?? 0) * mins) / 100));
  t.final = round2(t.got - t.deducted);
  return t;
}

export function validateMarks(questions: Question[], input: Record<string, any>): Marks {
  const out: Marks = {};
  const ok = (n: unknown): n is number => typeof n === 'number' && n >= 0 && n <= 1000;
  for (const [id, m] of Object.entries(input)) {
    if (!questions.some((q) => q.id === id) || !ok(m?.max) || !(m.got === null || (ok(m.got) && m.got <= m.max))) {
      throw new BadRequestException('Marks must be 0-1000, and marks received cannot exceed question marks');
    }
    out[id] = { got: m.got, max: m.max };
  }
  return out;
}
