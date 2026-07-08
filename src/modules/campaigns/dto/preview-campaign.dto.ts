import { IsArray, IsEnum, IsInt, IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class PreviewCampaignDto {
  @IsEnum(['whatsapp', 'sms', 'email'])
  channel!: 'whatsapp' | 'sms' | 'email';

  @IsOptional()
  @IsString()
  body?: string;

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
}
