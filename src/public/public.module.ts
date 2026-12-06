import { Module } from '@nestjs/common';
import { PublicController } from './public.controller';
import { UploadsModule } from '../uploads/uploads.module';

@Module({ imports: [UploadsModule], controllers: [PublicController] })
export class PublicModule {}