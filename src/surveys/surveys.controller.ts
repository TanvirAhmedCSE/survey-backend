import {
  Body, Controller, Delete, Get, Param, Patch, Post, Res, UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { SurveysService } from './surveys.service';
import { CreateSurveyDto, UpdateSurveyDto } from './surveys.dto';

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
  list(@CurrentUser() u: U) {
    return this.surveys.list(u.id);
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
  publish(@CurrentUser() u: U, @Param('id') id: string) {
    return this.surveys.publish(id, u.id);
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
  async exportCsv(@CurrentUser() u: U, @Param('id') id: string, @Res() res: Response) {
    const { filename, csv } = await this.surveys.exportCsv(id, u.id);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  }

  @Delete(':id')
  remove(@CurrentUser() u: U, @Param('id') id: string) {
    return this.surveys.remove(id, u.id);
  }
}
