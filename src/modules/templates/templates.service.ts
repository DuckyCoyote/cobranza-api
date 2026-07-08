import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { MessageTemplate } from './message-template.entity';
import { CreateTemplateDto } from './dto/create-template.dto';

// RN-071: conjunto de plantillas predeterminadas listas para usar, una por
// rango de mora, sobre el canal principal (WhatsApp). El usuario puede
// editarlas, duplicarlas a otros canales o eliminarlas.
const DEFAULT_TEMPLATES: (Omit<CreateTemplateDto, 'moraRanges'> & { moraRanges: MessageTemplate['mora_ranges'] })[] = [
  {
    name: 'Recordatorio preventivo',
    channel: 'whatsapp',
    body: 'Hola {{clientName}}, te recordamos que tu próximo pago de {{amount}} está por vencer. ¡Gracias por tu puntualidad!',
    moraRanges: [],
  },
  {
    name: 'Mora temprana (1-7 días)',
    channel: 'whatsapp',
    body: 'Hola {{clientName}}, notamos que tienes un pago pendiente de {{amount}} con {{daysOverdue}} día(s) de atraso. ¿Podemos ayudarte a resolverlo hoy?',
    moraRanges: ['1-7'],
  },
  {
    name: 'Mora media (8-30 días)',
    channel: 'whatsapp',
    body: 'Hola {{clientName}}, tu cuenta presenta {{daysOverdue}} días de atraso por un monto de {{amount}}. Contáctanos para revisar opciones de pago y evitar cargos adicionales.',
    moraRanges: ['8-30'],
  },
  {
    name: 'Mora avanzada (31-60 días)',
    channel: 'whatsapp',
    body: 'Hola {{clientName}}, tu deuda de {{amount}} lleva {{daysOverdue}} días sin regularizarse. Es importante que te pongas en contacto con nosotros a la brevedad.',
    moraRanges: ['31-60'],
  },
  {
    name: 'Mora crítica (61-90 días)',
    channel: 'whatsapp',
    body: 'Hola {{clientName}}, tu saldo pendiente de {{amount}} tiene {{daysOverdue}} días de atraso. Comunícate con un asesor para negociar un plan de pago.',
    moraRanges: ['61-90'],
  },
  {
    name: 'Mora extrema (más de 90 días)',
    channel: 'whatsapp',
    body: 'Hola {{clientName}}, tu cuenta tiene más de 90 días de atraso por {{amount}}. Un asesor se pondrá en contacto contigo para definir los siguientes pasos.',
    moraRanges: ['90+'],
  },
];

@Injectable()
export class TemplatesService {
  constructor(
    @InjectRepository(MessageTemplate)
    private readonly repo: Repository<MessageTemplate>,
  ) {}

  async findAll(tenantId: string) {
    await this.ensureDefaults(tenantId);
    const templates = await this.repo.find({
      where: { tenant_id: tenantId, deleted_at: IsNull() },
      order: { is_default: 'DESC', created_at: 'ASC' },
    });
    return templates.map((t) => this.toResponse(t));
  }

  async findOne(id: string, tenantId: string) {
    const template = await this.repo.findOne({ where: { id, tenant_id: tenantId, deleted_at: IsNull() } });
    if (!template) throw new NotFoundException('Plantilla no encontrada');
    return this.toResponse(template);
  }

  async create(dto: CreateTemplateDto, tenantId: string) {
    const template = await this.repo.save(
      this.repo.create({
        tenant_id: tenantId,
        name: dto.name,
        channel: dto.channel,
        subject: dto.subject,
        body: dto.body,
        mora_ranges: dto.moraRanges,
      }),
    );
    return this.toResponse(template);
  }

  async update(id: string, dto: Partial<CreateTemplateDto>, tenantId: string) {
    const template = await this.repo.findOne({ where: { id, tenant_id: tenantId, deleted_at: IsNull() } });
    if (!template) throw new NotFoundException('Plantilla no encontrada');

    if (dto.name !== undefined) template.name = dto.name;
    if (dto.channel !== undefined) template.channel = dto.channel;
    if (dto.subject !== undefined) template.subject = dto.subject;
    if (dto.body !== undefined) {
      template.body = dto.body;
      template.legal_status = null; // el contenido cambió: se invalida la última revisión legal
    }
    if (dto.moraRanges !== undefined) template.mora_ranges = dto.moraRanges;

    const saved = await this.repo.save(template);
    return this.toResponse(saved);
  }

  async duplicate(id: string, tenantId: string) {
    const template = await this.repo.findOne({ where: { id, tenant_id: tenantId, deleted_at: IsNull() } });
    if (!template) throw new NotFoundException('Plantilla no encontrada');

    const copy = await this.repo.save(
      this.repo.create({
        tenant_id: tenantId,
        name: `${template.name} (copia)`,
        channel: template.channel,
        subject: template.subject,
        body: template.body,
        mora_ranges: template.mora_ranges,
        is_default: false,
      }),
    );
    return this.toResponse(copy);
  }

  async remove(id: string, tenantId: string) {
    const template = await this.repo.findOne({ where: { id, tenant_id: tenantId, deleted_at: IsNull() } });
    if (!template) throw new NotFoundException('Plantilla no encontrada');
    template.deleted_at = new Date();
    await this.repo.save(template);
    return { message: 'Plantilla eliminada' };
  }

  async setLegalStatus(id: string, tenantId: string, status: 'ok' | 'warning' | 'blocked') {
    await this.repo.update({ id, tenant_id: tenantId }, { legal_status: status });
  }

  private async ensureDefaults(tenantId: string) {
    const count = await this.repo.count({ where: { tenant_id: tenantId } });
    if (count > 0) return;

    for (const tpl of DEFAULT_TEMPLATES) {
      await this.repo.save(
        this.repo.create({
          tenant_id: tenantId,
          name: tpl.name,
          channel: tpl.channel,
          body: tpl.body,
          mora_ranges: tpl.moraRanges,
          is_default: true,
        }),
      );
    }
  }

  private toResponse(t: MessageTemplate) {
    return {
      id: t.id,
      name: t.name,
      channel: t.channel,
      subject: t.subject,
      body: t.body,
      moraRanges: t.mora_ranges ?? [],
      isDefault: t.is_default,
      legalStatus: t.legal_status,
      createdAt: t.created_at,
      updatedAt: t.updated_at,
    };
  }
}
