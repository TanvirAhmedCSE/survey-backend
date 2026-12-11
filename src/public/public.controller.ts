import {
  BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, Post,
  UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { PrismaService } from '../prisma/prisma.service';
import { Question, validateAnswers } from '../surveys/questions.util';
import { UploadsService } from '../uploads/uploads.service';
import { anyUpload } from '../uploads/upload.config';
import { autoMarks, totals } from '../surveys/marking.util';
import { deadlineState } from '../surveys/deadline.util';

// NO auth guard here: anyone with the link can open and submit.
@Controller('public/surveys')
export class PublicController {
  constructor(
    private prisma: PrismaService,
    private uploads: UploadsService,
  ) { }

  private async findPublished(slug: string) {
    const survey = await this.prisma.survey.findUnique({ where: { slug } });
    if (!survey || !survey.isPublished) {
      throw new NotFoundException('Survey not found or not published');
    }
    return survey;
  }

  // Throws before the start time or after the deadline (+ extra minutes). Returns how late the response is.
  private openState(
    survey: { startAt: Date | null; deadline: Date | null; graceMinutes: number },
    now = Date.now(),
  ) {
    if (survey.startAt && now < survey.startAt.getTime()) {
      throw new ForbiddenException({
        statusCode: 403,
        message: 'This form is not open yet.',
        code: 'SURVEY_NOT_STARTED',
      });
    }
    const st = deadlineState(survey.deadline, survey.graceMinutes, now);
    if (st.state === 'closed') {
      throw new ForbiddenException({
        statusCode: 403,
        message: 'This survey is closed. The deadline has passed.',
        code: 'SURVEY_CLOSED',
      });
    }
    return st;
  }

  @Get(':slug')
  async get(@Param('slug') slug: string) {
    const s = await this.findPublished(slug);
    const owner =
      s.theme === 'custom'
        ? await this.prisma.user.findUnique({
          where: { id: s.userId },
          select: { customTheme: true },
        })
        : null;

    // before the start time: send only the times, never the questions
    if (s.startAt && Date.now() < s.startAt.getTime()) {
      return {
        notStarted: true,
        questions: [],
        title: s.title,
        isQuestion: s.isQuestion === true,
        theme: s.theme,
        custom: owner?.customTheme ?? null,
        startAt: s.startAt,
        deadline: s.deadline,
        graceMinutes: s.graceMinutes,
        serverNow: new Date().toISOString(),
      };
    }

    // only what the respondent needs (no userId etc.)
    return {
      title: s.title,
      description: s.description,
      rules: s.rules,
      // never send the answer key to respondents
      questions: (s.questions as any[]).map(({ answer, marks, ...q }) => q),
      theme: s.theme,
      isQuestion: s.isQuestion === true,
      custom: owner?.customTheme ?? null,
      deadline: s.deadline,
      graceMinutes: s.graceMinutes,
      serverNow: new Date().toISOString(), // lets the browser correct a wrong device clock
    };
  }

  // respondent file upload (for "File upload" questions)
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @Post(':slug/upload')
  @UseInterceptors(FileInterceptor('file', anyUpload))
  async upload(@Param('slug') slug: string, @UploadedFile() file: Express.Multer.File) {
    this.openState(await this.findPublished(slug));
    if (!file) throw new BadRequestException('No file');
    return this.uploads.upload(file, `responses/${slug}`);
  }

  // stricter limit on submit: 10 / minute / IP
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post(':slug/submit')
  async submit(@Param('slug') slug: string, @Body() body: { answers?: unknown }) {
    if (!body || typeof body !== 'object') {
      throw new BadRequestException('Invalid body');
    }
    const now = Date.now(); // one timestamp for the late check and the saved time
    const survey = await this.findPublished(slug);
    const { lateMinutes, lateSeconds } = this.openState(survey, now);
    const clean = validateAnswers(survey.questions as unknown as Question[], body.answers);
    const questions = survey.questions as unknown as Question[];
    // visible = every question whose condition passes (answered or not)
    const shown = new Set<string>();
    for (const q of questions) {
      const c = q.condition;
      const a = c ? clean[c.questionId] : undefined;
      const has = (x: any) => (Array.isArray(a) ? a.map(String).includes(String(x)) : String(a) === String(x));
      if (!c || (shown.has(c.questionId) && (c.equals !== undefined ? has(c.equals) : a !== undefined && !has(c.notEquals)))) shown.add(q.id);
    }

    // not-questions get no marks (done after the loop so conditions still work)
    questions.forEach((q) => q.notQuestion && shown.delete(q.id));

    const tracked = survey.marking === 'reveal' || survey.marking === 'hidden';
    const marks = !survey.isQuestion ? undefined
      : tracked ? autoMarks(questions, clean, shown)
      : Object.fromEntries([...shown].map((id) => [id, { got: 0, max: 0 }]));

    await this.prisma.response.create({
      data: {
        surveyId: survey.id,
        answers: clean as any,
        marks,
        submittedAt: new Date(now),
        lateMinutes: lateMinutes || null,
        lateSeconds: lateSeconds || null,
        deadlineAt: survey.deadline, // snapshot
        graceMinutes: survey.deadline ? survey.graceMinutes : null, // snapshot
        lateDeductPct: survey.deadline ? survey.lateDeductPct : null, // snapshot
      },
    });
    return {
      success: true, message: 'Response submitted', lateSeconds,
      ...(survey.marking === 'reveal' && {
        score: totals(marks, [], { lateSeconds, lateDeductPct: survey.lateDeductPct }),
      }),
    };
  }
}