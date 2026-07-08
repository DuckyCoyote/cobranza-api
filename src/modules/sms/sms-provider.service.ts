import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Twilio } from 'twilio';

export interface SmsSendResult {
  status: 'sent' | 'simulated' | 'failed';
  providerMessageId?: string;
  error?: string;
  segments: number;
}

// Una sola cuenta de Twilio para toda la plataforma (no por tenant): el costo
// del envío lo absorbe la mensualidad del plan de cada cliente, así que las
// credenciales se configuran una vez a nivel de infraestructura (.env) y no
// desde la UI de cada tenant. Sin credenciales, el envío se simula.
//
// El SMS en este modelo es de solo salida: al compartir un mismo número
// entre todos los tenants no hay forma de atribuir una respuesta entrante al
// cliente/tenant correcto, así que no se reciben ni se muestran respuestas
// por este canal (a diferencia de WhatsApp).
@Injectable()
export class SmsProviderService {
  constructor(private readonly config: ConfigService) {}

  async send(to: string, body: string): Promise<SmsSendResult> {
    const segments = this.countSegments(body);
    const creds = this.resolveCredentials();

    if (!creds) {
      return { status: 'simulated', segments };
    }

    try {
      const client = new Twilio(creds.accountSid, creds.authToken);
      const message = await client.messages.create({ body, from: creds.fromNumber, to });
      return { status: 'sent', providerMessageId: message.sid, segments };
    } catch (err) {
      const error = err instanceof Error ? err.message : 'Error desconocido al enviar el SMS';
      return { status: 'failed', error, segments };
    }
  }

  async testSend(to: string): Promise<SmsSendResult> {
    return this.send(to, 'Mensaje de prueba de CobranzaCore: la configuración de SMS de la plataforma funciona correctamente.');
  }

  getConfigStatus() {
    const configured = this.hasGlobalCredentials();
    return {
      provider: 'twilio',
      fromNumber: configured ? this.config.get<string>('TWILIO_FROM_NUMBER') ?? null : null,
      configured,
    };
  }

  private resolveCredentials() {
    if (!this.hasGlobalCredentials()) return null;
    return {
      accountSid: this.config.get<string>('TWILIO_ACCOUNT_SID')!,
      authToken: this.config.get<string>('TWILIO_AUTH_TOKEN')!,
      fromNumber: this.config.get<string>('TWILIO_FROM_NUMBER')!,
    };
  }

  private hasGlobalCredentials(): boolean {
    return !!(
      this.config.get<string>('TWILIO_ACCOUNT_SID') &&
      this.config.get<string>('TWILIO_AUTH_TOKEN') &&
      this.config.get<string>('TWILIO_FROM_NUMBER')
    );
  }

  // RN-086: 160 caracteres por segmento GSM-7; los mensajes más largos se
  // concatenan automáticamente en varios segmentos (lo maneja Twilio, aquí
  // solo se informa el conteo para transparencia en la UI).
  private countSegments(body: string): number {
    return Math.max(1, Math.ceil(body.length / 160));
  }
}
