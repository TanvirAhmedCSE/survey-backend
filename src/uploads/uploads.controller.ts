import {
  BadRequestException, Controller, Post, UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { UploadsService } from './uploads.service';
import { imageUpload } from './upload.config';

@UseGuards(JwtAuthGuard)
@Controller('uploads')
export class UploadsController {
  constructor(private uploads: UploadsService) {}

  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @Post('image')
  @UseInterceptors(FileInterceptor('file', imageUpload))
  image(@CurrentUser() u: { id: string }, @UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('No file');
    return this.uploads.upload(file, `questions/${u.id}`);
  }
}