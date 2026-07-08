import { IsArray, IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import type { MoraRange, TemplateChannel } from '../message-template.entity';

const MORA_RANGES: MoraRange[] = ['1-7', '8-30', '31-60', '61-90', '90+'];

export class CreateTemplateDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name!: string;

  @IsEnum(['whatsapp', 'sms', 'email'])
  channel!: TemplateChannel;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  subject?: string;

  @IsString()
  @IsNotEmpty()
  body!: string;

  @IsArray()
  @IsEnum(MORA_RANGES, { each: true })
  moraRanges!: MoraRange[];
}
