import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { Campaign, CampaignStatus } from './campaign.entity';
import { CampaignRecipient, RecipientStatus } from './campaign-recipient.entity';
import { Client } from '../clients/client.entity';
import { WhatsappService } from '../whatsapp/whatsapp.service';
import { CreateCampaignDto } from './dto/create-campaign.dto';
import { PreviewCampaignDto } from './dto/preview-campaign.dto';
import { TestSendDto } from './dto/test-send.dto';

interface ClientFilters {
  filterStatuses?: string[];
  filterMinDaysOverdue?: number;
  filterMaxDaysOverdue?: number;
  filterMinDebt?: number;
  filterMaxDebt?: number;
}

// Distribución simulada de resultados por mensaje (no hay proveedor real de
// WhatsApp/SMS/Email en este proyecto): mayormente entregado, con una porción
// que responde, otra que se queda solo en "enviado" y una tasa de fallo.
const OUTCOME_WEIGHTS: { status: RecipientStatus; weight: number }[] = [
  { status: 'delivered', weight: 55 },
  { status: 'sent', weight: 20 },
  { status: 'replied', weight: 15 },
  { status: 'failed', weight: 10 },
];
// El SMS usa una cuenta de Twilio compartida entre todos los tenants, así que
// las respuestas entrantes no se pueden atribuir de forma confiable: el canal
// es solo de salida y nunca debe simular el resultado "replied".
const SMS_OUTCOME_WEIGHTS: { status: RecipientStatus; weight: number }[] = [
  { status: 'delivered', weight: 65 },
  { status: 'sent', weight: 25 },
  { status: 'failed', weight: 10 },
];
const BATCH_SIZE = 3;
const TICK_MS = 1500;

@Injectable()
export class CampaignsService {
  private readonly runningIntervals = new Map<string, NodeJS.Timeout>();

  constructor(
    @InjectRepository(Campaign)
    private readonly repo: Repository<Campaign>,
    @InjectRepository(CampaignRecipient)
    private readonly recipientRepo: Repository<CampaignRecipient>,
    @InjectRepository(Client)
    private readonly clientRepo: Repository<Client>,
    private readonly whatsapp: WhatsappService,
  ) {}

  async findAll(tenantId: string) {
    const campaigns = await this.repo.find({ where: { tenant_id: tenantId }, order: { created_at: 'DESC' } });
    return campaigns.map((c) => this.toResponse(c));
  }

  async findOne(id: string, tenantId: string) {
    const campaign = await this.findEntity(id, tenantId);
    const recipients = await this.recipientRepo.find({
      where: { campaign_id: id, tenant_id: tenantId },
      relations: { client: true },
      order: { created_at: 'ASC' },
    });
    return {
      ...this.toResponse(campaign),
      recipients: recipients.map((r) => ({
        id: r.id,
        clientId: r.client_id,
        clientName: r.client ? `${r.client.first_name} ${r.client.last_name}` : '',
        status: r.status,
        error: r.error,
        processedAt: r.processed_at,
      })),
    };
  }

  async preview(dto: PreviewCampaignDto, tenantId: string) {
    const clients = await this.matchingClients(dto, tenantId);
    const eligible = clients.filter((c) => (dto.channel === 'email' ? !!c.email : !!c.phone));
    const warnings: string[] = [];

    const missing = clients.length - eligible.length;
    if (missing > 0) {
      warnings.push(
        dto.channel === 'email'
          ? `${missing} cliente(s) sin correo registrado serán omitidos.`
          : `${missing} cliente(s) sin teléfono registrado serán omitidos.`,
      );
    }
    if (eligible.length === 0) {
      warnings.push('Ningún cliente coincide con los filtros seleccionados.');
    }

    return {
      totalMatched: clients.length,
      count: eligible.length,
      warnings,
      sample: eligible.slice(0, 5).map((c) => ({
        id: c.id,
        name: `${c.first_name} ${c.last_name}`,
        to: dto.channel === 'email' ? c.email : c.phone,
        preview: dto.body ? this.renderTemplate(dto.body, c) : null,
      })),
    };
  }

  async create(dto: CreateCampaignDto, tenantId: string) {
    const clients = await this.matchingClients(dto, tenantId);
    const eligible = clients.filter((c) => (dto.channel === 'email' ? !!c.email : !!c.phone));

    const scheduledDate = dto.scheduledAt ? new Date(dto.scheduledAt) : null;
    const status: CampaignStatus = scheduledDate && scheduledDate.getTime() > Date.now() ? 'scheduled' : 'draft';

    const campaign = await this.repo.save(
      this.repo.create({
        tenant_id: tenantId,
        name: dto.name,
        description: dto.description,
        channel: dto.channel,
        template_id: dto.templateId,
        body: dto.body,
        subject: dto.subject,
        filter_statuses: dto.filterStatuses ?? [],
        filter_min_days_overdue: dto.filterMinDaysOverdue,
        filter_max_days_overdue: dto.filterMaxDaysOverdue,
        filter_min_debt: dto.filterMinDebt,
        filter_max_debt: dto.filterMaxDebt,
        scheduled_at: scheduledDate ?? undefined,
        send_start_hour: dto.sendStartHour ?? 8,
        send_end_hour: dto.sendEndHour ?? 21,
        rate_limit_per_minute: dto.rateLimitPerMinute ?? 20,
        status,
        stats_pending: eligible.length,
      }),
    );

    for (const c of eligible) {
      await this.recipientRepo.save(
        this.recipientRepo.create({ tenant_id: tenantId, campaign_id: campaign.id, client_id: c.id, status: 'pending' }),
      );
    }

    return this.findOne(campaign.id, tenantId);
  }

  async testSend(id: string, dto: TestSendDto, tenantId: string) {
    const campaign = await this.findEntity(id, tenantId);

    let client: Client | null = null;
    if (dto.clientId) {
      client = await this.clientRepo.findOne({ where: { id: dto.clientId, tenant_id: tenantId } });
    }
    if (!client) {
      client = await this.clientRepo.findOne({ where: { tenant_id: tenantId, deleted_at: IsNull() } });
    }
    if (!client) throw new BadRequestException('No hay clientes disponibles para enviar una prueba');

    const body = this.renderTemplate(campaign.body, client);
    if (campaign.channel === 'whatsapp' || campaign.channel === 'sms') {
      try {
        await this.whatsapp.sendAutomatedMessage(client, campaign.channel, `[PRUEBA] ${body}`, tenantId);
      } catch {
        // no bloqueante
      }
    }

    return {
      message: 'Mensaje de prueba enviado',
      to: campaign.channel === 'email' ? client.email : client.phone,
      preview: body,
    };
  }

  async start(id: string, tenantId: string) {
    const campaign = await this.findEntity(id, tenantId);
    if (!['draft', 'scheduled', 'paused'].includes(campaign.status)) {
      throw new BadRequestException('La campaña no se puede iniciar desde su estado actual');
    }
    campaign.status = 'running';
    if (!campaign.started_at) campaign.started_at = new Date();
    await this.repo.save(campaign);
    this.beginProcessing(id, tenantId);
    return this.findOne(id, tenantId);
  }

  async pause(id: string, tenantId: string) {
    const campaign = await this.findEntity(id, tenantId);
    if (campaign.status !== 'running') {
      throw new BadRequestException('Solo se puede pausar una campaña en ejecución');
    }
    this.stopProcessing(id);
    campaign.status = 'paused';
    await this.repo.save(campaign);
    return this.findOne(id, tenantId);
  }

  async cancel(id: string, tenantId: string) {
    const campaign = await this.findEntity(id, tenantId);
    if (!['draft', 'scheduled', 'running', 'paused'].includes(campaign.status)) {
      throw new BadRequestException('La campaña no se puede cancelar desde su estado actual');
    }
    this.stopProcessing(id);
    await this.recipientRepo.update(
      { campaign_id: id, tenant_id: tenantId, status: 'pending' },
      { status: 'cancelled' },
    );
    await this.finalizeStats(id, tenantId, 'cancelled');
    return this.findOne(id, tenantId);
  }

  private beginProcessing(campaignId: string, tenantId: string) {
    if (this.runningIntervals.has(campaignId)) return;

    const interval = setInterval(async () => {
      const campaign = await this.repo.findOne({ where: { id: campaignId, tenant_id: tenantId } });
      if (!campaign || campaign.status !== 'running') {
        this.stopProcessing(campaignId);
        return;
      }

      const batch = await this.recipientRepo.find({
        where: { campaign_id: campaignId, tenant_id: tenantId, status: 'pending' },
        relations: { client: true },
        take: BATCH_SIZE,
      });

      if (batch.length === 0) {
        this.stopProcessing(campaignId);
        await this.finalizeStats(campaignId, tenantId, 'completed');
        return;
      }

      for (const recipient of batch) {
        const outcome = this.simulateOutcome(campaign.channel);
        recipient.status = outcome;
        recipient.processed_at = new Date();
        if (outcome === 'failed') recipient.error = 'No se pudo entregar el mensaje (simulado)';
        await this.recipientRepo.save(recipient);

        if ((campaign.channel === 'whatsapp' || campaign.channel === 'sms') && outcome !== 'failed' && recipient.client) {
          try {
            const body = this.renderTemplate(campaign.body, recipient.client);
            await this.whatsapp.sendAutomatedMessage(recipient.client, campaign.channel, body, tenantId);
          } catch {
            // no bloqueante
          }
        }
      }

      await this.updateStatsOnly(campaignId, tenantId);
    }, TICK_MS);

    this.runningIntervals.set(campaignId, interval);
  }

  private stopProcessing(campaignId: string) {
    const interval = this.runningIntervals.get(campaignId);
    if (interval) {
      clearInterval(interval);
      this.runningIntervals.delete(campaignId);
    }
  }

  private simulateOutcome(channel: Campaign['channel']): RecipientStatus {
    const weights = channel === 'sms' ? SMS_OUTCOME_WEIGHTS : OUTCOME_WEIGHTS;
    const total = weights.reduce((s, o) => s + o.weight, 0);
    let roll = Math.random() * total;
    for (const o of weights) {
      if (roll < o.weight) return o.status;
      roll -= o.weight;
    }
    return 'delivered';
  }

  private async getStatusCounts(campaignId: string) {
    const rows = await this.recipientRepo
      .createQueryBuilder('r')
      .select('r.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .where('r.campaign_id = :campaignId', { campaignId })
      .groupBy('r.status')
      .getRawMany<{ status: RecipientStatus; count: string }>();

    const map: Record<RecipientStatus, number> = { pending: 0, sent: 0, delivered: 0, replied: 0, failed: 0, cancelled: 0 };
    for (const row of rows) map[row.status] = parseInt(row.count, 10);
    return map;
  }

  private async updateStatsOnly(campaignId: string, tenantId: string) {
    const campaign = await this.repo.findOne({ where: { id: campaignId, tenant_id: tenantId } });
    if (!campaign) return;
    const counts = await this.getStatusCounts(campaignId);
    campaign.stats_pending = counts.pending;
    campaign.stats_sent = counts.sent;
    campaign.stats_delivered = counts.delivered;
    campaign.stats_replied = counts.replied;
    campaign.stats_failed = counts.failed;
    campaign.stats_cancelled = counts.cancelled;
    await this.repo.save(campaign);
  }

  private async finalizeStats(campaignId: string, tenantId: string, status: CampaignStatus) {
    const campaign = await this.repo.findOne({ where: { id: campaignId, tenant_id: tenantId } });
    if (!campaign) return;
    const counts = await this.getStatusCounts(campaignId);
    campaign.stats_pending = counts.pending;
    campaign.stats_sent = counts.sent;
    campaign.stats_delivered = counts.delivered;
    campaign.stats_replied = counts.replied;
    campaign.stats_failed = counts.failed;
    campaign.stats_cancelled = counts.cancelled;
    campaign.status = status;
    campaign.completed_at = new Date();
    await this.repo.save(campaign);
  }

  private async matchingClients(filters: ClientFilters & { channel?: string }, tenantId: string): Promise<Client[]> {
    const qb = this.clientRepo.createQueryBuilder('c')
      .where('c.tenant_id = :tenantId', { tenantId })
      .andWhere('c.deleted_at IS NULL');

    if (filters.filterStatuses?.length) {
      qb.andWhere('c.status IN (:...statuses)', { statuses: filters.filterStatuses });
    }
    if (filters.filterMinDaysOverdue !== undefined) {
      qb.andWhere('c.days_overdue >= :minDays', { minDays: filters.filterMinDaysOverdue });
    }
    if (filters.filterMaxDaysOverdue !== undefined) {
      qb.andWhere('c.days_overdue <= :maxDays', { maxDays: filters.filterMaxDaysOverdue });
    }
    if (filters.filterMinDebt !== undefined) {
      qb.andWhere('c.current_debt >= :minDebt', { minDebt: filters.filterMinDebt });
    }
    if (filters.filterMaxDebt !== undefined) {
      qb.andWhere('c.current_debt <= :maxDebt', { maxDebt: filters.filterMaxDebt });
    }

    return qb.getMany();
  }

  private renderTemplate(body: string, client: Client): string {
    const amount = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(Number(client.current_debt));
    return body
      .replace(/\{\{\s*clientName\s*\}\}/g, `${client.first_name} ${client.last_name}`)
      .replace(/\{\{\s*amount\s*\}\}/g, amount)
      .replace(/\{\{\s*daysOverdue\s*\}\}/g, String(client.days_overdue));
  }

  private async findEntity(id: string, tenantId: string): Promise<Campaign> {
    const campaign = await this.repo.findOne({ where: { id, tenant_id: tenantId } });
    if (!campaign) throw new NotFoundException('Campaña no encontrada');
    return campaign;
  }

  private toResponse(c: Campaign) {
    return {
      id: c.id,
      name: c.name,
      description: c.description,
      channel: c.channel,
      templateId: c.template_id,
      body: c.body,
      subject: c.subject,
      filterStatuses: c.filter_statuses ?? [],
      filterMinDaysOverdue: c.filter_min_days_overdue,
      filterMaxDaysOverdue: c.filter_max_days_overdue,
      filterMinDebt: c.filter_min_debt !== null && c.filter_min_debt !== undefined ? Number(c.filter_min_debt) : null,
      filterMaxDebt: c.filter_max_debt !== null && c.filter_max_debt !== undefined ? Number(c.filter_max_debt) : null,
      scheduledAt: c.scheduled_at,
      sendStartHour: c.send_start_hour,
      sendEndHour: c.send_end_hour,
      rateLimitPerMinute: c.rate_limit_per_minute,
      status: c.status,
      stats: {
        pending: c.stats_pending,
        sent: c.stats_sent,
        delivered: c.stats_delivered,
        replied: c.stats_replied,
        failed: c.stats_failed,
        cancelled: c.stats_cancelled,
        total: c.stats_pending + c.stats_sent + c.stats_delivered + c.stats_replied + c.stats_failed + c.stats_cancelled,
      },
      createdAt: c.created_at,
      startedAt: c.started_at,
      completedAt: c.completed_at,
    };
  }
}
