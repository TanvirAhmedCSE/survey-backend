import {
  IsArray, IsBoolean, IsIn, IsObject, IsInt, IsISO8601, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength,
} from 'class-validator';

export class CreateSurveyDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title: string;

  // true = "question" mode, missing/false = survey
  @IsOptional()
  @IsBoolean()
  isQuestion?: boolean;

  @IsOptional()
  @IsIn(['manual', 'reveal', 'hidden'])
  marking?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  rules?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @IsArray()
  questions?: unknown[];

  @IsOptional()
  @Matches(/^[a-z0-9-]{1,30}$/)
  theme?: string;

  // ISO date-time (UTC). null / missing = no deadline
  @IsOptional()
  @IsISO8601()
  deadline?: string | null;

  // extra minutes after the deadline (0-10)
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10)
  graceMinutes?: number;

  // ISO date-time (UTC). null / missing = open as soon as published
  @IsOptional()
  @IsISO8601()
  startAt?: string | null;

  // % marks deducted per extra minute
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  lateDeductPct?: number;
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
  @IsIn(['manual', 'reveal', 'hidden'])
  marking?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  rules?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @IsArray()
  questions?: unknown[];

  @IsOptional()
  @Matches(/^[a-z0-9-]{1,30}$/)
  theme?: string;

  @IsOptional()
  @IsISO8601()
  deadline?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10)
  graceMinutes?: number;

  @IsOptional()
  @IsISO8601()
  startAt?: string | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  lateDeductPct?: number;
}

export class MarksDto {
  @IsObject()
  marks: Record<string, any>;
}