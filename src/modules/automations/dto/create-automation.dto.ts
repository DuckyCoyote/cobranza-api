import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class AutomationStepDto {
  @IsEnum(['whatsapp', 'sms', 'email'])
  channel!: 'whatsapp' | 'sms' | 'email';

  @IsOptional()
  @IsString()
  templateId?: string;

  @IsInt()
  @Min(0)
  waitHours!: number;
}

export class CreateAutomationDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  minDaysOverdue?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  maxDaysOverdue?: number;

  @IsOptional()
  @IsArray()
  @IsEnum(['active', 'at-risk', 'critical', 'blocked'], { each: true })
  clientStatuses?: string[];

  @IsOptional()
  @IsNumber()
  @Min(0)
  minAmount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  maxAmount?: number;

  @IsOptional()
  @IsArray()
  @IsEnum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], { each: true })
  allowedDays?: string[];

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(23)
  startHour?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(23)
  endHour?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  frequencyHours?: number;

  @IsOptional()
  @IsBoolean()
  stopOnPayment?: boolean;

  @IsOptional()
  @IsBoolean()
  stopOnAgreement?: boolean;

  @IsOptional()
  @IsBoolean()
  stopOnClientReply?: boolean;

  @IsOptional()
  @IsBoolean()
  stopOnManualAction?: boolean;

  @IsOptional()
  @IsBoolean()
  actionCreateTask?: boolean;

  @IsOptional()
  @IsString()
  actionAssignCollector?: string;

  @IsOptional()
  @IsString()
  actionChangeStatus?: string;

  @IsOptional()
  @IsBoolean()
  actionLogFollowup?: boolean;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AutomationStepDto)
  steps!: AutomationStepDto[];
}
