import {
  Body, Controller, Delete, Get, Param, Patch, Post, Query, Res, UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { SurveysService } from './surveys.service';
import { CreateSurveyDto, MarksDto, PublishDto, UpdateSurveyDto } from './surveys.dto';

type U = { id: string };

@UseGuards(JwtAuthGuard)
@Controller('surveys')
export class SurveysController {
  constructor(private surveys: SurveysService) {}

  @Post()
  create(@CurrentUser() u: U, @Body() dto: CreateSurveyDto) {
    return this.surveys.create(u.id, dto);
  }

  @Get()
  list(@CurrentUser() u: U, @Query('type') type?: string) {
    return this.surveys.list(u.id, type === 'question');
  }

  @Get(':id')
  get(@CurrentUser() u: U, @Param('id') id: string) {
    return this.surveys.get(id, u.id);
  }

  @Patch(':id')
  update(@CurrentUser() u: U, @Param('id') id: string, @Body() dto: UpdateSurveyDto) {
    return this.surveys.update(id, u.id, dto);
  }

  @Patch(':id/publish')
  publish(@CurrentUser() u: U, @Param('id') id: string, @Body() dto: PublishDto) {
    return this.surveys.publish(id, u.id, dto?.slug);
  }

  @Post(':id/duplicate')
  duplicate(@CurrentUser() u: U, @Param('id') id: string) {
    return this.surveys.duplicate(id, u.id);
  }

  @Delete(':id/responses/:responseId')
  deleteResponse(
    @CurrentUser() u: U,
    @Param('id') id: string,
    @Param('responseId') responseId: string,
  ) {
    return this.surveys.deleteResponse(id, u.id, responseId);
  }

  @Patch(':id/responses/:responseId/marks')
  setMarks(
    @CurrentUser() u: U,
    @Param('id') id: string,
    @Param('responseId') responseId: string,
    @Body() dto: MarksDto,
  ) {
    return this.surveys.setMarks(id, u.id, responseId, dto.marks);
  }

  @Patch(':id/responses/:responseId/checked')
  markChecked(
    @CurrentUser() u: U,
    @Param('id') id: string,
    @Param('responseId') responseId: string,
  ) {
    return this.surveys.markChecked(id, u.id, responseId);
  }

  @Patch(':id/unpublish')
  unpublish(@CurrentUser() u: U, @Param('id') id: string) {
    return this.surveys.unpublish(id, u.id);
  }

  @Get(':id/responses')
  responses(@CurrentUser() u: U, @Param('id') id: string) {
    return this.surveys.responses(id, u.id);
  }

  @Get(':id/analytics')
  analytics(@CurrentUser() u: U, @Param('id') id: string) {
    return this.surveys.analytics(id, u.id);
  }

  @Get(':id/responses/export')
  async exportCsv(
    @CurrentUser() u: U,
    @Param('id') id: string,
    @Query('sort') sort: string | undefined,
    @Res() res: Response,
  ) {
    const { filename, csv } = await this.surveys.exportCsv(id, u.id, sort);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  }

  @Delete(':id')
  remove(@CurrentUser() u: U, @Param('id') id: string) {
    return this.surveys.remove(id, u.id);
  }
}