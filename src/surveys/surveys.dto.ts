import { IsArray, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateSurveyDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @IsArray()
  questions?: unknown[];
}

export class PublishDto {
  @IsOptional()
  @IsString()
  @MaxLength(50)
  slug?: string;
}

export class UpdateSurveyDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @IsArray()
  questions?: unknown[];
}