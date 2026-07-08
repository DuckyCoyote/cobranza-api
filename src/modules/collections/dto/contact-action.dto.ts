import { IsEnum, IsOptional, IsString } from 'class-validator';

export class ContactActionDto {
  @IsEnum(['call', 'whatsapp', 'sms', 'email', 'system'])
  channel!: 'call' | 'whatsapp' | 'sms' | 'email' | 'system';

  @IsOptional()
  @IsString()
  notes?: string;

  // Cuerpo redactado en el compositor de mensajes (WhatsApp/SMS/Email). Si no se
  // envía, se usa un recordatorio genérico basado en el préstamo.
  @IsOptional()
  @IsString()
  body?: string;

  // Asunto del correo, solo aplica cuando channel = 'email'.
  @IsOptional()
  @IsString()
  subject?: string;
}
