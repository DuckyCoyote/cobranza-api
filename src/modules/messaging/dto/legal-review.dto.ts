import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class LegalReviewDto {
  @IsEnum(['whatsapp', 'sms', 'email'])
  channel!: 'whatsapp' | 'sms' | 'email';

  @IsString()
  @IsNotEmpty()
  body!: string;

  @IsOptional()
  @IsString()
  subject?: string;
}
