import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { Conversation } from './conversation.entity';
import type { ConversationChannel } from './conversation.entity';
import { Message, MessageMethod } from './message.entity';
import { Client } from '../clients/client.entity';
import { InboundMessageDto } from './dto/inbound-message.dto';
import { SendMessageDto } from './dto/send-message.dto';
import { StartConversationDto } from './dto/start-conversation.dto';
import { OcrResultDto } from './dto/ocr-result.dto';
import { SmsProviderService } from '../sms/sms-provider.service';

// RN-081: intents reconocidos por el clasificador regex (primera capa del pipeline híbrido).
const REGEX_INTENTS: { intent: string; pattern: RegExp; confidence: number }[] = [
  { intent: 'PAYMENT_CONFIRMATION', pattern: /pagu[ée]|realic[ée] mi pago|transferi|deposit[ée]/i, confidence: 95 },
  { intent: 'BALANCE_INQUIRY', pattern: /cu[aá]nto debo|mi saldo|saldo pendiente/i, confidence: 92 },
  { intent: 'EXTENSION_REQUEST', pattern: /pr[oó]rroga|no puedo pagar|extensi[oó]n/i, confidence: 90 },
  { intent: 'PAYMENT_PROMISE', pattern: /te pago (el|ma[ñn]ana)|pago el \d/i, confidence: 90 },
  { intent: 'AGENT_REQUEST', pattern: /hablar con (un )?asesor|necesito ayuda/i, confidence: 93 },
];

const AUTO_REPLIES: Record<string, string> = {
  PAYMENT_CONFIRMATION: 'Gracias por tu mensaje. Hemos registrado tu pago y un asesor verificará el comprobante para confirmarlo.',
  BALANCE_INQUIRY: 'Estamos consultando tu saldo pendiente, en un momento te lo confirmamos.',
  EXTENSION_REQUEST: 'Hemos recibido tu solicitud de prórroga. Un asesor se pondrá en contacto contigo para revisar tu caso.',
  PAYMENT_PROMISE: 'Gracias por tu compromiso de pago. Hemos registrado tu promesa, ¡te esperamos en la fecha acordada!',
  RECEIPT_ATTACHMENT: 'Hemos recibido tu comprobante. Nuestro equipo lo revisará y confirmará el pago a la brevedad.',
  AGENT_REQUEST: 'En un momento un asesor se pondrá en contacto contigo.',
};

@Injectable()
export class WhatsappService {
  constructor(
    @InjectRepository(Conversation)
    private readonly conversationRepo: Repository<Conversation>,
    @InjectRepository(Message)
    private readonly messageRepo: Repository<Message>,
    @InjectRepository(Client)
    private readonly clientRepo: Repository<Client>,
    private readonly smsProvider: SmsProviderService,
  ) {}

  async listConversations(tenantId: string) {
    const conversations = await this.conversationRepo.find({
      where: { tenant_id: tenantId },
      relations: { client: true },
      order: { last_message_at: 'DESC' },
    });

    const data = await Promise.all(
      conversations.map(async (c) => {
        const lastMessage = await this.messageRepo.findOne({
          where: { conversation_id: c.id },
          order: { created_at: 'DESC' },
        });
        return this.toConversationSummary(c, lastMessage);
      }),
    );

    const allInbound = await this.messageRepo.find({
      where: { tenant_id: tenantId, direction: 'inbound' },
    });

    const stats = {
      total: allInbound.length,
      unread: conversations.filter((c) => c.status === 'unread').length,
      aiProcessed: allInbound.filter((m) => m.method === 'ai').length,
      regexProcessed: allInbound.filter((m) => m.method === 'regex').length,
      withAttachments: allInbound.filter((m) => m.has_attachment).length,
    };

    return { data, stats };
  }

  async getConversation(id: string, tenantId: string) {
    const conversation = await this.conversationRepo.findOne({
      where: { id, tenant_id: tenantId },
      relations: { client: true },
    });
    if (!conversation) throw new NotFoundException('Conversación no encontrada');

    const messages = await this.messageRepo.find({
      where: { conversation_id: id },
      order: { created_at: 'ASC' },
    });

    if (conversation.status === 'unread') {
      conversation.status = 'read';
      await this.conversationRepo.save(conversation);
    }

    const client = conversation.client;
    return {
      id: conversation.id,
      client: {
        id: client.id,
        name: `${client.first_name} ${client.last_name}`,
        status: client.status,
        currentDebt: Number(client.current_debt),
        riskScore: Number(client.risk_score),
      },
      channel: conversation.channel,
      status: conversation.status,
      messages: messages.map((m) => this.toMessageResponse(m)),
    };
  }

  async receiveInbound(dto: InboundMessageDto, tenantId: string) {
    const client = await this.clientRepo.findOne({
      where: { id: dto.clientId, tenant_id: tenantId, deleted_at: IsNull() },
    });
    if (!client) throw new NotFoundException('Cliente no encontrado');

    const channel = dto.channel ?? client.default_channel;
    // El SMS usa una cuenta de Twilio compartida entre todos los tenants, así
    // que una respuesta entrante no se puede atribuir de forma confiable al
    // tenant/cliente correcto. Por diseño, el canal SMS es solo de salida.
    if (channel === 'sms') {
      throw new BadRequestException('El canal SMS es de solo salida y no admite mensajes entrantes');
    }
    const conversation = await this.findOrCreateConversation(tenantId, dto.clientId, channel);

    const hasAttachment = dto.hasAttachment ?? false;
    const classification = this.classify(dto.body, hasAttachment);

    const inbound = await this.messageRepo.save(
      this.messageRepo.create({
        tenant_id: tenantId,
        conversation_id: conversation.id,
        direction: 'inbound',
        channel,
        body: dto.body,
        intent: classification.intent ?? undefined,
        confidence: classification.confidence,
        method: classification.method,
        has_attachment: hasAttachment,
      }),
    );

    conversation.last_message_at = new Date();
    conversation.status = 'unread';

    // RN-080: solo se dispara la respuesta automática si la confianza supera el umbral
    // de la capa que resolvió el intent (regex >= 90%, IA >= 70%); si no, se marca
    // para revisión humana y no se auto-responde.
    const threshold = classification.method === 'regex' ? 90 : 70;
    let autoReply: Message | null = null;
    if (classification.intent && classification.confidence >= threshold) {
      const replyBody = this.buildAutoReply(classification.intent, client);
      if (replyBody) {
        autoReply = await this.messageRepo.save(
          this.messageRepo.create({
            tenant_id: tenantId,
            conversation_id: conversation.id,
            direction: 'outbound',
            channel,
            body: replyBody,
            auto_generated: true,
          }),
        );
        conversation.status = 'replied';
        conversation.last_message_at = new Date();
      }
    }

    await this.conversationRepo.save(conversation);

    return {
      conversationId: conversation.id,
      message: this.toMessageResponse(inbound),
      autoReply: autoReply ? this.toMessageResponse(autoReply) : null,
    };
  }

  // Punto de entrada del botón "Nueva Conversación": el usuario elige cliente y
  // canal (WhatsApp o SMS) y redacta el primer mensaje saliente.
  async startConversation(dto: StartConversationDto, tenantId: string) {
    const client = await this.clientRepo.findOne({
      where: { id: dto.clientId, tenant_id: tenantId, deleted_at: IsNull() },
    });
    if (!client) throw new NotFoundException('Cliente no encontrado');

    const conversation = await this.findOrCreateConversation(tenantId, dto.clientId, dto.channel);

    let message = await this.messageRepo.save(
      this.messageRepo.create({
        tenant_id: tenantId,
        conversation_id: conversation.id,
        direction: 'outbound',
        channel: dto.channel,
        body: dto.body,
      }),
    );
    message = await this.deliverIfSms(message, dto.channel, client.phone);

    conversation.last_message_at = new Date();
    conversation.status = 'read';
    await this.conversationRepo.save(conversation);

    return this.getConversation(conversation.id, tenantId);
  }

  async sendMessage(conversationId: string, dto: SendMessageDto, tenantId: string) {
    const conversation = await this.conversationRepo.findOne({
      where: { id: conversationId, tenant_id: tenantId },
      relations: { client: true },
    });
    if (!conversation) throw new NotFoundException('Conversación no encontrada');

    let message = await this.messageRepo.save(
      this.messageRepo.create({
        tenant_id: tenantId,
        conversation_id: conversationId,
        direction: 'outbound',
        channel: conversation.channel,
        body: dto.body,
      }),
    );
    message = await this.deliverIfSms(message, conversation.channel, conversation.client?.phone);

    conversation.last_message_at = new Date();
    conversation.status = 'read';
    await this.conversationRepo.save(conversation);

    return this.toMessageResponse(message);
  }

  // Usado por otros módulos (p. ej. Cobranza) para iniciar o continuar, de forma
  // automática, la conversación del canal correspondiente cuando arranca un envío
  // de mensajes automatizado (RN-060/072).
  async sendAutomatedMessage(client: Client, channel: ConversationChannel, body: string, tenantId: string) {
    const conversation = await this.findOrCreateConversation(tenantId, client.id, channel);

    let message = await this.messageRepo.save(
      this.messageRepo.create({
        tenant_id: tenantId,
        conversation_id: conversation.id,
        direction: 'outbound',
        channel,
        body,
        auto_generated: true,
      }),
    );
    message = await this.deliverIfSms(message, channel, client.phone);

    conversation.last_message_at = new Date();
    conversation.status = 'replied';
    await this.conversationRepo.save(conversation);

    return this.toMessageResponse(message);
  }

  // Entrega real del SMS vía el proveedor configurado (Twilio) — o simulada si
  // no hay credenciales, o fallida si el cliente no tiene teléfono registrado.
  // No aplica a WhatsApp/Email, que siguen simulados en este proyecto.
  private async deliverIfSms(message: Message, channel: ConversationChannel, phone: string | undefined): Promise<Message> {
    if (channel !== 'sms') return message;

    if (!phone) {
      message.provider_status = 'failed';
      message.provider_error = 'El cliente no tiene teléfono registrado';
      return this.messageRepo.save(message);
    }

    const result = await this.smsProvider.send(phone, message.body);
    message.provider_status = result.status;
    message.provider_error = result.error ?? (null as unknown as string);
    return this.messageRepo.save(message);
  }

  private async findOrCreateConversation(tenantId: string, clientId: string, channel: ConversationChannel): Promise<Conversation> {
    const existing = await this.conversationRepo.findOne({
      where: { tenant_id: tenantId, client_id: clientId, channel },
    });
    if (existing) return existing;

    return this.conversationRepo.save(
      this.conversationRepo.create({ tenant_id: tenantId, client_id: clientId, channel }),
    );
  }

  async attachOcrResult(messageId: string, dto: OcrResultDto, tenantId: string) {
    const message = await this.messageRepo.findOne({ where: { id: messageId, tenant_id: tenantId } });
    if (!message) throw new NotFoundException('Mensaje no encontrado');
    if (!message.has_attachment) {
      throw new BadRequestException('El mensaje no tiene un adjunto asociado');
    }

    message.ocr_amount = dto.amount;
    message.ocr_date = new Date(dto.date);
    message.ocr_reference = dto.reference ?? message.ocr_reference;
    const saved = await this.messageRepo.save(message);
    return this.toMessageResponse(saved);
  }

  // RN-081: clasificador regex de primera capa. RN-080: si no hay match regex se
  // delega a una "segunda capa" de IA — aquí simulada de forma determinista porque
  // este proyecto todavía no integra un proveedor GPT real.
  private classify(body: string, hasAttachment: boolean): { intent: string | null; confidence: number; method: MessageMethod } {
    for (const { intent, pattern, confidence } of REGEX_INTENTS) {
      if (pattern.test(body)) {
        return { intent, confidence, method: 'regex' };
      }
    }

    if (hasAttachment) {
      return { intent: 'RECEIPT_ATTACHMENT', confidence: 100, method: 'regex' };
    }

    return this.simulateAiClassification(body);
  }

  private simulateAiClassification(body: string): { intent: string | null; confidence: number; method: MessageMethod } {
    const trimmed = body.trim();
    if (!trimmed) return { intent: null, confidence: 0, method: 'ai' };
    // Heurística placeholder: mensajes cortos y ambiguos obtienen baja confianza
    // y se marcan para revisión humana, tal como RN-080 exige cuando la IA < 70%.
    const confidence = Math.min(85, 40 + trimmed.split(/\s+/).length * 6);
    return { intent: 'UNKNOWN', confidence, method: 'ai' };
  }

  private buildAutoReply(intent: string, client: Client): string | null {
    if (intent === 'BALANCE_INQUIRY') {
      const amount = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(Number(client.current_debt));
      return `Tu saldo pendiente actual es de ${amount}. Puedes realizar tu pago cuando gustes.`;
    }
    return AUTO_REPLIES[intent] ?? null;
  }

  private toConversationSummary(c: Conversation, lastMessage: Message | null) {
    const client = c.client;
    return {
      id: c.id,
      clientId: c.client_id,
      clientName: client ? `${client.first_name} ${client.last_name}` : '',
      channel: c.channel,
      status: c.status,
      lastMessage: lastMessage?.body ?? '',
      intent: lastMessage?.intent ?? null,
      confidence: lastMessage?.confidence !== null && lastMessage?.confidence !== undefined ? Number(lastMessage.confidence) : null,
      method: lastMessage?.method ?? null,
      hasAttachment: lastMessage?.has_attachment ?? false,
      timestamp: c.last_message_at ?? c.created_at,
    };
  }

  private toMessageResponse(m: Message) {
    return {
      id: m.id,
      conversationId: m.conversation_id,
      direction: m.direction,
      channel: m.channel,
      body: m.body,
      intent: m.intent,
      confidence: m.confidence !== null && m.confidence !== undefined ? Number(m.confidence) : null,
      method: m.method,
      hasAttachment: m.has_attachment,
      ocr: m.has_attachment
        ? {
            amount: m.ocr_amount !== null && m.ocr_amount !== undefined ? Number(m.ocr_amount) : null,
            date: m.ocr_date,
            reference: m.ocr_reference,
          }
        : null,
      autoGenerated: m.auto_generated,
      providerStatus: m.provider_status,
      providerError: m.provider_error,
      createdAt: m.created_at,
    };
  }
}
