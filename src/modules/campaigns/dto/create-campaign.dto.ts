import {
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateCampaignDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsEnum(['whatsapp', 'sms', 'email'])
  channel!: 'whatsapp' | 'sms' | 'email';

  @IsOptional()
  @IsString()
  templateId?: string;

  @IsString()
  @IsNotEmpty()
  body!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  subject?: string;

  @IsOptional()
  @IsArray()
  @IsEnum(['active', 'at-risk', 'critical', 'blocked'], { each: true })
  filterStatuses?: string[];

  @IsOptional()
  @IsInt()
  @Min(0)
  filterMinDaysOverdue?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  filterMaxDaysOverdue?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  filterMinDebt?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  filterMaxDebt?: number;

  @IsOptional()
  @IsDateString()
  scheduledAt?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(23)
  sendStartHour?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(23)
  sendEndHour?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  rateLimitPerMinute?: number;
}
