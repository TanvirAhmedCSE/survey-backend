import {
  BadRequestException, Body, Controller, Get, NotFoundException, Param, Post,
  UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { PrismaService } from '../prisma/prisma.service';
import { Question, validateAnswers } from '../surveys/questions.util';
import { UploadsService } from '../uploads/uploads.service';
import { anyUpload } from '../uploads/upload.config';

// NO auth guard here: anyone with the link can open and submit.
@Controller('public/surveys')
export class PublicController {
  constructor(
    private prisma: PrismaService,
    private uploads: UploadsService,
  ) {}

  private async findPublished(slug: string) {
    const survey = await this.prisma.survey.findUnique({ where: { slug } });
    if (!survey || !survey.isPublished) {
      throw new NotFoundException('Survey not found or not published');
    }
    return survey;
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
    // only what the respondent needs (no userId etc.)
    return {
      title: s.title,
      description: s.description,
      questions: s.questions,
      theme: s.theme,
      custom: owner?.customTheme ?? null,
    };
  }

  // respondent file upload (for "File upload" questions)
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @Post(':slug/upload')
  @UseInterceptors(FileInterceptor('file', anyUpload))
  async upload(@Param('slug') slug: string, @UploadedFile() file: Express.Multer.File) {
    await this.findPublished(slug);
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
    const survey = await this.findPublished(slug);
    const clean = validateAnswers(survey.questions as unknown as Question[], body.answers);

    await this.prisma.response.create({
      data: { surveyId: survey.id, answers: clean as any },
    });
    return { success: true, message: 'Response submitted' };
  }
}