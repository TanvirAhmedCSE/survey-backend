import { IsArray, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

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

  @IsOptional()
  @Matches(/^[a-z0-9-]{1,30}$/)
  theme?: string;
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

  @IsOptional()
  @Matches(/^[a-z0-9-]{1,30}$/)
  theme?: string;
}