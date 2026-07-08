import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Automation, AutomationStatus } from './automation.entity';
import { AutomationStep } from './automation-step.entity';
import { Client } from '../clients/client.entity';
import { CreateAutomationDto } from './dto/create-automation.dto';
import { UpdateAutomationStatusDto } from './dto/update-automation-status.dto';

// Transiciones de estado válidas para una automatización.
const ALLOWED_TRANSITIONS: Record<AutomationStatus, AutomationStatus[]> = {
  draft: ['active'],
  active: ['paused', 'finished'],
  paused: ['active', 'finished'],
  finished: [],
};

@Injectable()
export class AutomationsService {
  constructor(
    @InjectRepository(Automation)
    private readonly repo: Repository<Automation>,
    @InjectRepository(AutomationStep)
    private readonly stepRepo: Repository<AutomationStep>,
    @InjectRepository(Client)
    private readonly clientRepo: Repository<Client>,
  ) {}

  async findAll(tenantId: string) {
    const automations = await this.repo.find({
      where: { tenant_id: tenantId },
      relations: { steps: true },
      order: { created_at: 'DESC' },
    });
    return Promise.all(automations.map((a) => this.toResponse(a)));
  }

  async findOne(id: string, tenantId: string) {
    const automation = await this.findEntity(id, tenantId);
    return this.toResponse(automation, true);
  }

  async create(dto: CreateAutomationDto, tenantId: string) {
    const automation = this.repo.create({
      tenant_id: tenantId,
      name: dto.name,
      description: dto.description,
      min_days_overdue: dto.minDaysOverdue,
      max_days_overdue: dto.maxDaysOverdue,
      client_statuses: dto.clientStatuses ?? [],
      min_amount: dto.minAmount,
      max_amount: dto.maxAmount,
      allowed_days: dto.allowedDays ?? ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
      start_hour: dto.startHour ?? 8,
      end_hour: dto.endHour ?? 21,
      frequency_hours: dto.frequencyHours ?? 24,
      stop_on_payment: dto.stopOnPayment ?? true,
      stop_on_agreement: dto.stopOnAgreement ?? true,
      stop_on_client_reply: dto.stopOnClientReply ?? false,
      stop_on_manual_action: dto.stopOnManualAction ?? true,
      action_create_task: dto.actionCreateTask ?? false,
      action_assign_collector: dto.actionAssignCollector,
      action_change_status: dto.actionChangeStatus,
      action_log_followup: dto.actionLogFollowup ?? false,
      status: 'draft',
    });
    const saved = await this.repo.save(automation);
    await this.replaceSteps(saved.id, tenantId, dto.steps);
    return this.findOne(saved.id, tenantId);
  }

  async update(id: string, dto: Partial<CreateAutomationDto>, tenantId: string) {
    const automation = await this.findEntity(id, tenantId);

    if (dto.name !== undefined) automation.name = dto.name;
    if (dto.description !== undefined) automation.description = dto.description;
    if (dto.minDaysOverdue !== undefined) automation.min_days_overdue = dto.minDaysOverdue;
    if (dto.maxDaysOverdue !== undefined) automation.max_days_overdue = dto.maxDaysOverdue;
    if (dto.clientStatuses !== undefined) automation.client_statuses = dto.clientStatuses;
    if (dto.minAmount !== undefined) automation.min_amount = dto.minAmount;
    if (dto.maxAmount !== undefined) automation.max_amount = dto.maxAmount;
    if (dto.allowedDays !== undefined) automation.allowed_days = dto.allowedDays;
    if (dto.startHour !== undefined) automation.start_hour = dto.startHour;
    if (dto.endHour !== undefined) automation.end_hour = dto.endHour;
    if (dto.frequencyHours !== undefined) automation.frequency_hours = dto.frequencyHours;
    if (dto.stopOnPayment !== undefined) automation.stop_on_payment = dto.stopOnPayment;
    if (dto.stopOnAgreement !== undefined) automation.stop_on_agreement = dto.stopOnAgreement;
    if (dto.stopOnClientReply !== undefined) automation.stop_on_client_reply = dto.stopOnClientReply;
    if (dto.stopOnManualAction !== undefined) automation.stop_on_manual_action = dto.stopOnManualAction;
    if (dto.actionCreateTask !== undefined) automation.action_create_task = dto.actionCreateTask;
    if (dto.actionAssignCollector !== undefined) automation.action_assign_collector = dto.actionAssignCollector;
    if (dto.actionChangeStatus !== undefined) automation.action_change_status = dto.actionChangeStatus;
    if (dto.actionLogFollowup !== undefined) automation.action_log_followup = dto.actionLogFollowup;

    await this.repo.save(automation);
    if (dto.steps !== undefined) await this.replaceSteps(id, tenantId, dto.steps);

    return this.findOne(id, tenantId);
  }

  async updateStatus(id: string, dto: UpdateAutomationStatusDto, tenantId: string) {
    const automation = await this.findEntity(id, tenantId);
    if (automation.status === dto.status) return this.toResponse(automation, true);

    const allowed = ALLOWED_TRANSITIONS[automation.status];
    if (!allowed.includes(dto.status)) {
      throw new BadRequestException(`No se puede pasar de "${automation.status}" a "${dto.status}"`);
    }
    if (dto.status === 'active' && automation.steps?.length === 0) {
      throw new BadRequestException('La automatización necesita al menos un paso para activarse');
    }

    automation.status = dto.status;
    await this.repo.save(automation);
    return this.findOne(id, tenantId);
  }

  async remove(id: string, tenantId: string) {
    const automation = await this.findEntity(id, tenantId);
    await this.repo.remove(automation);
    return { message: 'Automatización eliminada' };
  }

  // Cuántos clientes del tenant cumplen hoy las condiciones de entrada — ayuda
  // a dimensionar la automatización antes de activarla.
  async matchingClientsCount(id: string, tenantId: string) {
    const automation = await this.findEntity(id, tenantId);
    const count = await this.countMatchingClients(automation, tenantId);
    return { count };
  }

  private async countMatchingClients(automation: Automation, tenantId: string): Promise<number> {
    const qb = this.clientRepo.createQueryBuilder('c')
      .where('c.tenant_id = :tenantId', { tenantId })
      .andWhere('c.deleted_at IS NULL');

    if (automation.min_days_overdue !== null && automation.min_days_overdue !== undefined) {
      qb.andWhere('c.days_overdue >= :minDays', { minDays: automation.min_days_overdue });
    }
    if (automation.max_days_overdue !== null && automation.max_days_overdue !== undefined) {
      qb.andWhere('c.days_overdue <= :maxDays', { maxDays: automation.max_days_overdue });
    }
    if (automation.client_statuses?.length) {
      qb.andWhere('c.status IN (:...statuses)', { statuses: automation.client_statuses });
    }
    if (automation.min_amount !== null && automation.min_amount !== undefined) {
      qb.andWhere('c.current_debt >= :minAmount', { minAmount: automation.min_amount });
    }
    if (automation.max_amount !== null && automation.max_amount !== undefined) {
      qb.andWhere('c.current_debt <= :maxAmount', { maxAmount: automation.max_amount });
    }

    return qb.getCount();
  }

  private async replaceSteps(automationId: string, tenantId: string, steps: CreateAutomationDto['steps']) {
    await this.stepRepo.delete({ automation_id: automationId, tenant_id: tenantId });
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i];
      await this.stepRepo.save(
        this.stepRepo.create({
          tenant_id: tenantId,
          automation_id: automationId,
          step_order: i,
          channel: s.channel,
          template_id: s.templateId,
          wait_hours: s.waitHours,
        }),
      );
    }
  }

  private async findEntity(id: string, tenantId: string): Promise<Automation> {
    const automation = await this.repo.findOne({
      where: { id, tenant_id: tenantId },
      relations: { steps: { template: true } },
      order: { steps: { step_order: 'ASC' } },
    });
    if (!automation) throw new NotFoundException('Automatización no encontrada');
    return automation;
  }

  private async toResponse(a: Automation, withMatching = false) {
    const base = {
      id: a.id,
      name: a.name,
      description: a.description,
      status: a.status,
      minDaysOverdue: a.min_days_overdue,
      maxDaysOverdue: a.max_days_overdue,
      clientStatuses: a.client_statuses ?? [],
      minAmount: a.min_amount !== null && a.min_amount !== undefined ? Number(a.min_amount) : null,
      maxAmount: a.max_amount !== null && a.max_amount !== undefined ? Number(a.max_amount) : null,
      allowedDays: a.allowed_days ?? [],
      startHour: a.start_hour,
      endHour: a.end_hour,
      frequencyHours: a.frequency_hours,
      stopOnPayment: a.stop_on_payment,
      stopOnAgreement: a.stop_on_agreement,
      stopOnClientReply: a.stop_on_client_reply,
      stopOnManualAction: a.stop_on_manual_action,
      actionCreateTask: a.action_create_task,
      actionAssignCollector: a.action_assign_collector,
      actionChangeStatus: a.action_change_status,
      actionLogFollowup: a.action_log_followup,
      steps: (a.steps ?? [])
        .sort((x, y) => x.step_order - y.step_order)
        .map((s) => ({
          id: s.id,
          order: s.step_order,
          channel: s.channel,
          templateId: s.template_id,
          templateName: s.template?.name ?? null,
          waitHours: s.wait_hours,
        })),
      createdAt: a.created_at,
      updatedAt: a.updated_at,
    };

    if (!withMatching) return base;
    const matchingClients = await this.countMatchingClients(a, a.tenant_id);
    return { ...base, matchingClients };
  }
}
