import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { CollectionItem, CollectionPriority } from './collection-item.entity';
import { CollectionHistory } from './collection-history.entity';
import { Loan } from '../loans/loan.entity';
import { Client } from '../clients/client.entity';
import { ContactActionDto } from './dto/contact-action.dto';
import { UpdateStatusDto } from './dto/update-status.dto';
import { WhatsappService } from '../whatsapp/whatsapp.service';
import { PromisesService } from '../promises/promises.service';

const PRIORITY_ORDER: CollectionPriority[] = ['preventive', 'early', 'medium', 'critical'];

const NEXT_ACTION_BY_PRIORITY: Record<CollectionPriority, string> = {
  preventive: 'Recordatorio amigable por WhatsApp',
  early: 'Recordatorios frecuentes y promesa de pago',
  medium: 'Escalamiento y asignación de cobrador',
  critical: 'Negociación intensiva y contacto manual',
};

@Injectable()
export class CollectionsService {
  constructor(
    @InjectRepository(CollectionItem)
    private readonly repo: Repository<CollectionItem>,
    @InjectRepository(CollectionHistory)
    private readonly historyRepo: Repository<CollectionHistory>,
    @InjectRepository(Loan)
    private readonly loanRepo: Repository<Loan>,
    @InjectRepository(Client)
    private readonly clientRepo: Repository<Client>,
    private readonly whatsapp: WhatsappService,
    private readonly promises: PromisesService,
  ) {}

  async findAll(tenantId: string) {
    await this.sync(tenantId);

    const items = await this.repo.find({
      where: { tenant_id: tenantId },
      relations: { loan: { client: true } },
      order: { created_at: 'DESC' },
    });

    const active = items.filter((i) => i.status !== 'resolved');
    const data = active.map((i) => this.toResponse(i));

    const automatedActions = await this.historyRepo.count({
      where: { tenant_id: tenantId, action: 'automated' },
    });

    const stats = {
      preventive: active.filter((i) => i.priority === 'preventive').length,
      early: active.filter((i) => i.priority === 'early').length,
      medium: active.filter((i) => i.priority === 'medium').length,
      critical: active.filter((i) => i.priority === 'critical').length,
      totalDebt: active.reduce((s, i) => s + (i.loan ? Number(i.loan.remaining) : 0), 0),
      automatedActions,
    };

    return { data, stats };
  }

  async findOne(id: string, tenantId: string) {
    const item = await this.repo.findOne({
      where: { id, tenant_id: tenantId },
      relations: { loan: { client: true } },
    });
    if (!item) throw new NotFoundException('Gestión de cobranza no encontrada');

    const history = await this.historyRepo.find({
      where: { item_id: id, tenant_id: tenantId },
      order: { created_at: 'DESC' },
    });

    return {
      ...this.toResponse(item),
      history: history.map((h) => ({
        id: h.id,
        action: h.action,
        channel: h.channel,
        prevStatus: h.prev_status,
        newStatus: h.new_status,
        notes: h.notes,
        createdAt: h.created_at,
      })),
    };
  }

  async registerContact(id: string, dto: ContactActionDto, tenantId: string, userId: string) {
    const item = await this.repo.findOne({
      where: { id, tenant_id: tenantId },
      relations: { loan: { client: true } },
    });
    if (!item) throw new NotFoundException('Gestión de cobranza no encontrada');

    item.attempts += 1;
    item.last_contact_at = new Date();
    if (item.status === 'pending') item.status = 'in_progress';
    const saved = await this.repo.save(item);

    const historyNotes = dto.channel === 'email' && dto.subject
      ? `Asunto: ${dto.subject}${dto.notes ? `\n${dto.notes}` : ''}`
      : dto.notes;

    await this.historyRepo.save(
      this.historyRepo.create({
        tenant_id: tenantId,
        user_id: userId,
        item_id: id,
        action: dto.channel === 'system' ? 'automated' : 'contact',
        channel: dto.channel,
        notes: historyNotes,
      }),
    );

    // Los botones "WhatsApp"/"SMS" de cobranza abren/continúan la conversación real
    // del cliente en ese canal con el mensaje redactado en el compositor (o uno
    // genérico si no se redactó ninguno). El correo no tiene hilo de conversación
    // propio en este proyecto: solo se registra en el historial. Un fallo de
    // mensajería no debe impedir registrar el contacto.
    if ((dto.channel === 'whatsapp' || dto.channel === 'sms') && item.loan?.client) {
      try {
        await this.whatsapp.sendAutomatedMessage(
          item.loan.client,
          dto.channel,
          dto.body?.trim() || this.buildReminderMessage(item.loan),
          tenantId,
        );
      } catch {
        // no bloqueante
      }
    }

    return this.toResponse(saved);
  }

  async updateStatus(id: string, dto: UpdateStatusDto, tenantId: string, userId: string) {
    const item = await this.repo.findOne({
      where: { id, tenant_id: tenantId },
      relations: { loan: { client: true } },
    });
    if (!item) throw new NotFoundException('Gestión de cobranza no encontrada');

    const prevStatus = item.status;
    item.status = dto.status;
    item.resolved_at = dto.status === 'resolved' ? new Date() : item.resolved_at;
    if (dto.notes !== undefined) item.notes = dto.notes;
    const saved = await this.repo.save(item);

    await this.historyRepo.save(
      this.historyRepo.create({
        tenant_id: tenantId,
        user_id: userId,
        item_id: id,
        action: 'status_change',
        prev_status: prevStatus,
        new_status: dto.status,
        notes: dto.notes,
      }),
    );

    return this.toResponse(saved);
  }

  async automateQueue(priority: CollectionPriority, tenantId: string, userId: string) {
    const items = await this.repo.find({
      where: { tenant_id: tenantId, priority },
      relations: { loan: { client: true } },
    });
    const targets = items.filter((i) => i.status !== 'resolved');

    for (const item of targets) {
      item.attempts += 1;
      item.last_contact_at = new Date();
      if (item.status === 'pending') item.status = 'in_progress';
      await this.repo.save(item);
      await this.historyRepo.save(
        this.historyRepo.create({
          tenant_id: tenantId,
          user_id: userId,
          item_id: item.id,
          action: 'automated',
          channel: 'system',
          notes: 'Automatización masiva de cola',
        }),
      );

      // El envío automatizado usa el canal predeterminado del cliente (WhatsApp o
      // SMS) y abre/continúa su conversación en ese canal automáticamente.
      if (item.loan?.client) {
        const channel = item.loan.client.default_channel === 'sms' ? 'sms' : 'whatsapp';
        try {
          await this.whatsapp.sendAutomatedMessage(
            item.loan.client,
            channel,
            this.buildReminderMessage(item.loan),
            tenantId,
          );
        } catch {
          // no bloqueante
        }
      }
    }

    return { message: `${targets.length} gestiones automatizadas`, count: targets.length };
  }

  // RN-060/RN-061: no hay cron scheduler en este proyecto todavía, así que la
  // clasificación de mora se recalcula al leer en vez de en un job nocturno.
  private async sync(tenantId: string) {
    const loans = await this.loanRepo.find({
      where: { tenant_id: tenantId, deleted_at: IsNull() },
      relations: { client: true },
    });
    const existing = await this.repo.find({ where: { tenant_id: tenantId } });
    const byLoanId = new Map(existing.map((i) => [i.loan_id, i]));

    // El campo Client.days_overdue no se actualiza en ningún otro lugar del
    // proyecto — aquí es donde ya se calcula el valor real por préstamo, así
    // que se refleja en el cliente (el máximo entre todos sus préstamos) para
    // que otros módulos (Automatizaciones, Campañas) puedan filtrar por él.
    const clientOverdue = new Map<string, { client: Client; days: number }>();

    // RN-062: una promesa de pago vencida sin cumplir escala la mora del cliente
    // un nivel, y se mantiene escalada mientras la promesa siga incumplida (se
    // recalcula en cada sync, igual que la clasificación base). El registro en
    // el historial solo se hace la primera vez que se detecta el incumplimiento.
    const brokenPromises = await this.promises.findBrokenPromises(tenantId);
    const clientsToEscalate = new Set(brokenPromises.map((p) => p.client_id));
    const newlyBroken = brokenPromises.filter((p) => !p.escalation_applied);

    for (const loan of loans) {
      if (loan.client) {
        const days = this.daysOverdueOf(loan);
        const existingOverdue = clientOverdue.get(loan.client_id);
        if (!existingOverdue || days > existingOverdue.days) {
          clientOverdue.set(loan.client_id, { client: loan.client, days });
        }
      }

      let priority = this.classify(loan);
      const current = byLoanId.get(loan.id);
      const shouldEscalate = priority && clientsToEscalate.has(loan.client_id);
      if (priority && shouldEscalate) {
        priority = this.escalatePriority(priority);
      }

      if (!priority) {
        if (current && current.status !== 'resolved') {
          current.status = 'resolved';
          current.resolved_at = new Date();
          current.next_action = 'Sin acción pendiente';
          await this.repo.save(current);
        }
        continue;
      }

      if (!current) {
        const created = this.repo.create({
          tenant_id: tenantId,
          loan_id: loan.id,
          priority,
          status: 'pending',
          assigned_to: loan.assigned_to,
          next_action: NEXT_ACTION_BY_PRIORITY[priority],
          attempts: 0,
        });
        const saved = await this.repo.save(created);
        if (shouldEscalate) await this.logPromiseEscalation(tenantId, saved.id);
        continue;
      }

      const wasResolved = current.status === 'resolved';
      if (wasResolved || current.priority !== priority) {
        current.priority = priority;
        current.next_action = NEXT_ACTION_BY_PRIORITY[priority];
        if (wasResolved) {
          current.status = 'pending';
          current.resolved_at = undefined as unknown as Date;
        }
        await this.repo.save(current);
        if (shouldEscalate) await this.logPromiseEscalation(tenantId, current.id);
      }
    }

    for (const promise of newlyBroken) {
      await this.promises.markEscalated(promise.id);
    }

    for (const { client, days } of clientOverdue.values()) {
      if (client.days_overdue !== days) {
        client.days_overdue = days;
        await this.clientRepo.save(client);
      }
    }
  }

  private escalatePriority(priority: CollectionPriority): CollectionPriority {
    const idx = PRIORITY_ORDER.indexOf(priority);
    return PRIORITY_ORDER[Math.min(idx + 1, PRIORITY_ORDER.length - 1)];
  }

  private async logPromiseEscalation(tenantId: string, itemId: string) {
    await this.historyRepo.save(
      this.historyRepo.create({
        tenant_id: tenantId,
        item_id: itemId,
        action: 'automated',
        notes: 'Mora escalada: promesa de pago incumplida',
      }),
    );
  }

  private classify(loan: Loan): CollectionPriority | null {
    if (loan.status === 'paid') return null;

    const daysOverdue = this.daysOverdueOf(loan);
    if (daysOverdue > 30) return 'critical';
    if (daysOverdue >= 8) return 'medium';
    if (daysOverdue >= 1) return 'early';

    if (loan.next_payment) {
      const daysUntilDue = this.daysUntilDueOf(loan);
      if (daysUntilDue >= 0 && daysUntilDue <= 3) return 'preventive';
    }
    return null;
  }

  private daysOverdueOf(loan: Loan): number {
    if (!loan.next_payment) return 0;
    const due = new Date(loan.next_payment);
    due.setHours(0, 0, 0, 0);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const diff = Math.round((today.getTime() - due.getTime()) / 86_400_000);
    return diff > 0 ? diff : 0;
  }

  private daysUntilDueOf(loan: Loan): number {
    const due = new Date(loan.next_payment);
    due.setHours(0, 0, 0, 0);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.round((due.getTime() - today.getTime()) / 86_400_000);
  }

  private buildReminderMessage(loan: Loan): string {
    const amount = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(Number(loan.remaining));
    const daysOverdue = this.daysOverdueOf(loan);
    if (daysOverdue > 0) {
      return `Hola, te recordamos que tienes un pago pendiente de ${amount} con ${daysOverdue} día(s) de atraso. Por favor ponte al corriente para evitar cargos adicionales.`;
    }
    return `Hola, te recordamos tu próximo pago de ${amount}. ¡Gracias por tu puntualidad!`;
  }

  private toResponse(i: CollectionItem) {
    const loan = i.loan;
    const client = loan?.client;
    const clientName = client ? `${client.first_name} ${client.last_name}` : '';

    return {
      id: i.id,
      loanId: i.loan_id,
      clientId: loan?.client_id ?? null,
      clientName,
      phone: client?.phone ?? null,
      email: client?.email ?? null,
      amount: loan ? Number(loan.remaining) : 0,
      daysOverdue: loan ? this.daysOverdueOf(loan) : 0,
      priority: i.priority,
      status: i.status,
      lastContact: i.last_contact_at,
      attempts: i.attempts,
      assignedTo: i.assigned_to,
      nextAction: i.next_action,
      notes: i.notes,
      createdAt: i.created_at,
      updatedAt: i.updated_at,
    };
  }
}
