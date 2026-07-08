import { IsBoolean, IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class InboundMessageDto {
  @IsString()
  @IsNotEmpty()
  clientId!: string;

  @IsString()
  @IsNotEmpty()
  body!: string;

  @IsOptional()
  @IsEnum(['whatsapp', 'sms', 'email'])
  channel?: 'whatsapp' | 'sms' | 'email';

  @IsOptional()
  @IsBoolean()
  hasAttachment?: boolean;
}
