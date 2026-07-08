import { IsEnum, IsNotEmpty, IsString } from 'class-validator';

export class StartConversationDto {
  @IsString()
  @IsNotEmpty()
  clientId!: string;

  @IsEnum(['whatsapp', 'sms'])
  channel!: 'whatsapp' | 'sms';

  @IsString()
  @IsNotEmpty()
  body!: string;
}
