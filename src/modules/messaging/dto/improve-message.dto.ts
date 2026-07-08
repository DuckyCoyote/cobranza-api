import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class ImproveMessageDto {
  @IsEnum(['whatsapp', 'sms', 'email'])
  channel!: 'whatsapp' | 'sms' | 'email';

  @IsString()
  @IsNotEmpty()
  body!: string;

  @IsOptional()
  @IsString()
  subject?: string;
}
