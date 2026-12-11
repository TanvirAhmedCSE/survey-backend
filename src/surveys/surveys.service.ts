import {
  BadRequestException, ConflictException, Injectable, NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { CreateSurveyDto, UpdateSurveyDto } from './surveys.dto';
import { Question, validateQuestions } from './questions.util';
import { totals, validateMarks } from './marking.util';

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function makeSlug(title: string) {
  const base =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 30) || 'survey';
  return `${base}-${randomBytes(4).toString('hex')}`;
}

// CSV injection protection (cells starting with = + - @ are executed by Excel)
function csvCell(v: unknown) {
  let s = v === undefined || v === null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

function cellValue(v: unknown) {
  if (Array.isArray(v)) {
    return v.map((x: any) => (x && typeof x === 'object' ? x.url : x)).join('; ');
  }
  return v ?? '';
}

function lateText(sec: number | null, min: number | null) {
  const s = sec ?? (min ? min * 60 : 0);
  if (!s) return '';
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m && r ? `${m} min ${r} sec` : m ? `${m} min` : `${r} sec`;
}

function checkWindow(start?: Date | string | null, end?: Date | string | null) {
  if (start && end && new Date(start) >= new Date(end)) {
    throw new BadRequestException('Start time must be before the deadline');
  }
}

@Injectable()
export class SurveysService {
  constructor(private prisma: PrismaService) { }

  private async findOwned(id: string, userId: string) {
    const survey = await this.prisma.survey.findFirst({ where: { id, userId } });
    if (!survey) throw new NotFoundException('Survey not found');
    return survey;
  }

  async create(userId: string, dto: CreateSurveyDto) {
    checkWindow(dto.startAt, dto.deadline);
    return this.prisma.survey.create({
      data: {
        userId,
        title: dto.title.trim(),
        description: dto.description?.trim(),
        rules: dto.rules?.trim() || null,
        theme: dto.theme,
        isQuestion: !!dto.isQuestion,
        marking: dto.isQuestion ? dto.marking ?? 'manual' : null,
        questions: validateQuestions(dto.questions ?? [], dto.isQuestion ? dto.marking : null) as any,
        startAt: dto.startAt ? new Date(dto.startAt) : null,
        lateDeductPct: dto.isQuestion && dto.deadline && dto.graceMinutes ? dto.lateDeductPct ?? 0 : 0,
        ...(dto.deadline && {
          deadline: new Date(dto.deadline),
          graceMinutes: dto.graceMinutes ?? 0,
        }),
      },
    });
  }

  list(userId: string, isQuestion = false) {
    return this.prisma.survey.findMany({
      where: {
        userId,
        ...(isQuestion
          ? { isQuestion: true }
          : { OR: [{ isQuestion: null }, { isQuestion: false }] }),
      },
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        title: true,
        description: true,
        slug: true,
        isPublished: true,
        createdAt: true,
        updatedAt: true,
        isQuestion: true,
        _count: { select: { responses: true } },
      },
    });
  }

  get(id: string, userId: string) {
    return this.findOwned(id, userId);
  }

  async update(id: string, userId: string, dto: UpdateSurveyDto) {
    const current = await this.findOwned(id, userId);
    checkWindow(
      dto.startAt !== undefined ? dto.startAt : current.startAt,
      dto.deadline !== undefined ? dto.deadline : current.deadline,
    );
    const marking = current.isQuestion ? dto.marking ?? current.marking : null;
    return this.prisma.survey.update({
      where: { id },
      data: {
        ...(dto.title !== undefined && { title: dto.title.trim() }),
        ...(dto.description !== undefined && { description: dto.description.trim() }),
        ...(dto.rules !== undefined && { rules: dto.rules?.trim() || null }),
        ...(dto.theme !== undefined && { theme: dto.theme }),
        ...(dto.questions !== undefined && {
          questions: validateQuestions(dto.questions, marking) as any,
        }),
        marking,
        ...(dto.startAt !== undefined && { startAt: dto.startAt ? new Date(dto.startAt) : null }),
        ...(dto.deadline !== undefined && {
          deadline: dto.deadline ? new Date(dto.deadline) : null,
          graceMinutes: dto.deadline ? dto.graceMinutes ?? 0 : 0,
          lateDeductPct: current.isQuestion && dto.deadline && dto.graceMinutes ? dto.lateDeductPct ?? 0 : 0,
        }),
      },
    });
  }

  async publish(id: string, userId: string, customSlug?: string) {
    const survey = await this.findOwned(id, userId);
    const questions = survey.questions as unknown as Question[];
    if (!questions.length) {
      throw new BadRequestException('Add at least one question before publishing');
    }

    let slug = survey.slug; // keep the same link on re-publish
    const wanted = customSlug?.trim().toLowerCase();
    if (wanted && wanted !== survey.slug) {
      if (wanted.length < 3 || wanted.length > 50 || !SLUG_RE.test(wanted)) {
        throw new BadRequestException(
          'Link name must be 3-50 characters: only a-z, 0-9 and hyphens',
        );
      }
      const taken = await this.prisma.survey.findUnique({ where: { slug: wanted } });
      if (taken && taken.id !== id) {
        throw new ConflictException('This link name is already taken');
      }
      slug = wanted;
    }
    if (!slug) slug = makeSlug(survey.title);

    try {
      return await this.prisma.survey.update({
        where: { id },
        data: { isPublished: true, slug },
      });
    } catch (e: any) {
      if (e?.code === 'P2002') throw new ConflictException('This link name is already taken');
      throw e;
    }
  }

  async duplicate(id: string, userId: string) {
    const s = await this.findOwned(id, userId);
    return this.prisma.survey.create({
      data: {
        userId,
        title: `${s.title} (Copy)`.slice(0, 200),
        description: s.description,
        rules: s.rules,
        theme: s.theme,
        isQuestion: s.isQuestion,
        marking: s.marking,
        questions: s.questions as any,
        // copy is a draft: no slug, not published
      },
    });
  }

  async deleteResponse(id: string, userId: string, responseId: string) {
    await this.findOwned(id, userId);
    const { count } = await this.prisma.response.deleteMany({
      where: { id: responseId, surveyId: id },
    });
    if (!count) throw new NotFoundException('Response not found');
    return { deleted: true };
  }

  async setMarks(id: string, userId: string, responseId: string, marks: Record<string, any>) {
    const survey = await this.findOwned(id, userId);
    const clean = validateMarks(survey.questions as unknown as Question[], marks);
    const res = await this.prisma.response.findFirst({
      where: { id: responseId, surveyId: id },
      select: { checked: true },
    });
    if (!res) throw new NotFoundException('Response not found');
    if (res.checked) throw new BadRequestException('This response is already marked as checked');
    await this.prisma.response.update({ where: { id: responseId }, data: { marks: clean } });
    return { marks: clean };
  }

  async markChecked(id: string, userId: string, responseId: string) {
    const survey = await this.findOwned(id, userId);
    if (!survey.isQuestion || survey.marking === 'reveal') {
      throw new BadRequestException('Not available for this form');
    }
    const { count } = await this.prisma.response.updateMany({
      where: { id: responseId, surveyId: id },
      data: { checked: true },
    });
    if (!count) throw new NotFoundException('Response not found');
    return { checked: true };
  }

  async unpublish(id: string, userId: string) {
    await this.findOwned(id, userId);
    return this.prisma.survey.update({ where: { id }, data: { isPublished: false } });
  }

  async remove(id: string, userId: string) {
    await this.findOwned(id, userId);
    await this.prisma.survey.delete({ where: { id } }); // responses cascade
    return { deleted: true };
  }

  async responses(id: string, userId: string) {
    const survey = await this.findOwned(id, userId);
    const responses = await this.prisma.response.findMany({
      where: { surveyId: id },
      orderBy: { submittedAt: 'desc' },
    });
    return {
      survey: {
        id: survey.id,
        title: survey.title,
        questions: survey.questions,
        deadline: survey.deadline,
        isQuestion: survey.isQuestion,
        marking: survey.marking,
      },
      total: responses.length,
      responses,
    };
  }

  async exportCsv(id: string, userId: string, sort = 'latest') {
    const survey = await this.findOwned(id, userId);
    const questions = survey.questions as unknown as Question[];
    const responses = await this.prisma.response.findMany({
      where: { surveyId: id },
      orderBy: { submittedAt: 'desc' },
    });

    const finalOf = (r: (typeof responses)[number]) => totals(r.marks, questions, r).final;
    if (sort === 'high') responses.sort((a, b) => finalOf(b) - finalOf(a));
    else if (sort === 'low') responses.sort((a, b) => finalOf(a) - finalOf(b));
    else if (sort === 'oldest') responses.reverse();

    const hasDeadline = !!survey.deadline || responses.some((r) => r.deadlineAt);
    const showGrace = survey.isQuestion === true; // survey mode has no extra time
    const header = [
      'Submitted At',
      ...(hasDeadline ? ['Deadline', ...(showGrace ? ['Extra Minute(s)', 'Late By'] : [])] : []),
      ...questions.map((q) => q.label),
      ...(showGrace ? ['Right Answers', 'Partially Right Answers', 'Wrong Answers', 'Tracked Marks', 'Deducted Marks', 'Final Marks', 'Total Marks'] : []),
    ]
      .map(csvCell)
      .join(',');
    const rows = responses.map((r) => {
      const a = r.answers as Record<string, unknown>;
      return [
        r.submittedAt.toISOString(),
        ...(hasDeadline
          ? [
            r.deadlineAt ? r.deadlineAt.toISOString() : '',
            ...(showGrace
              ? [r.graceMinutes ? r.graceMinutes : '', lateText(r.lateSeconds, r.lateMinutes)]
              : []),
          ]
          : []),
        ...questions.map((q) => cellValue(a[q.id])),
        ...(showGrace
          ? Object.entries(totals(r.marks, questions, r)).map(([k, v]) =>
            k === 'deducted' || k === 'final' ? v.toFixed(2) : v)
          : []),
      ]
        .map(csvCell)
        .join(',');
    });
        const sortLabels: Record<string, string> = {
      high: 'Highest to Lowest Marks',
      low: 'Lowest to Highest Marks',
      latest: 'Latest Submission',
      oldest: 'Oldest Submission',
    };
    // BOM so Excel shows Bangla text correctly
    // rules and sort order go on top, then a blank line
    const topRows = [
      ...(survey.rules ? [[csvCell('Rules'), csvCell(survey.rules)].join(',')] : []),
      [csvCell('Sort by'), csvCell(sortLabels[sort] ?? sortLabels.latest)].join(','),
      '',
    ];
    return {
      filename: `${survey.slug ?? survey.id}.csv`,
      csv: '\uFEFF' + [...topRows, header, ...rows].join('\n'),
    };
  }

  // Summary for charts: count per MCQ option, rating avg/distribution
  async analytics(id: string, userId: string) {
    const survey = await this.findOwned(id, userId);
    const questions = survey.questions as unknown as Question[];
    const responses = await this.prisma.response.findMany({
      where: { surveyId: id },
      select: { answers: true },
    });

    const summary = questions.map((q) => {
      const vals: any[] = responses
        .map((r) => (r.answers as Record<string, any>)[q.id])
        .filter((v) => v !== undefined && v !== '');
      const base = { id: q.id, label: q.label, type: q.type, answered: vals.length };

      if (q.type === 'mcq' || q.type === 'dropdown' || q.type === 'checkbox') {
        const counts: Record<string, number> = {};
        q.options!.forEach((o) => (counts[o] = 0));
        vals.flat().forEach((v) => (counts[v] = (counts[v] ?? 0) + 1));
        return { ...base, counts };
      }
      if (q.type === 'rating' || q.type === 'scale') {
        const min = q.type === 'rating' ? 1 : q.scale?.min ?? 1;
        const max = q.type === 'rating' ? 5 : q.scale?.max ?? 5;
        const distribution: Record<string, number> = {};
        for (let i = min; i <= max; i++) distribution[String(i)] = 0;
        vals.forEach((v) => {
          const k = String(v);
          distribution[k] = (distribution[k] ?? 0) + 1;
        });
        const avg = vals.length ? vals.reduce((s, v) => s + Number(v), 0) / vals.length : 0;
        return { ...base, average: Number(avg.toFixed(2)), distribution };
      }
      return base;
    });

    return { totalResponses: responses.length, questions: summary };
  }
}