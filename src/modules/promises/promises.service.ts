import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, LessThan, Repository } from 'typeorm';
import { PaymentPromise } from './payment-promise.entity';
import { Client } from '../clients/client.entity';
import { CreatePromiseDto } from './dto/create-promise.dto';
import { FulfillPromiseDto } from './dto/fulfill-promise.dto';

@Injectable()
export class PromisesService {
  constructor(
    @InjectRepository(PaymentPromise)
    private readonly repo: Repository<PaymentPromise>,
    @InjectRepository(Client)
    private readonly clientRepo: Repository<Client>,
  ) {}

  // Se usa desde Mensajes, Clientes y Cobranza: las tres secciones comparten el
  // mismo registro de promesas por cliente.
  async findByClient(clientId: string, tenantId: string) {
    const promises = await this.repo.find({
      where: { tenant_id: tenantId, client_id: clientId },
      order: { promised_date: 'DESC' },
    });
    return promises.map((p) => this.toResponse(p));
  }

  async create(dto: CreatePromiseDto, tenantId: string) {
    const client = await this.clientRepo.findOne({
      where: { id: dto.clientId, tenant_id: tenantId, deleted_at: IsNull() },
    });
    if (!client) throw new NotFoundException('Cliente no encontrado');

    // RN-062: máximo 2 promesas de pago activas (no cumplidas) por cliente.
    const activeCount = await this.repo.count({
      where: { tenant_id: tenantId, client_id: dto.clientId, fulfilled: false },
    });
    if (activeCount >= 2) {
      throw new BadRequestException('El cliente ya tiene 2 promesas de pago activas');
    }

    const promise = await this.repo.save(
      this.repo.create({
        tenant_id: tenantId,
        client_id: dto.clientId,
        conversation_id: dto.conversationId,
        promised_amount: dto.promisedAmount,
        promised_date: new Date(dto.promisedDate),
        notes: dto.notes,
      }),
    );

    return this.toResponse(promise);
  }

  async fulfill(id: string, dto: FulfillPromiseDto, tenantId: string) {
    const promise = await this.repo.findOne({ where: { id, tenant_id: tenantId } });
    if (!promise) throw new NotFoundException('Promesa de pago no encontrada');

    promise.fulfilled = true;
    promise.fulfilled_at = new Date();
    if (dto.notes !== undefined) promise.notes = dto.notes;
    const saved = await this.repo.save(promise);
    return this.toResponse(saved);
  }

  // RN-062: promesas vencidas (fecha comprometida ya pasada) y no cumplidas.
  // CollectionsService la usa en CADA sincronización para mantener la mora
  // escalada mientras la promesa siga incumplida (no solo la primera vez).
  async findBrokenPromises(tenantId: string): Promise<PaymentPromise[]> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return this.repo.find({
      where: { tenant_id: tenantId, fulfilled: false, promised_date: LessThan(today) },
    });
  }

  async markEscalated(id: string) {
    await this.repo.update({ id }, { escalation_applied: true });
  }

  private toResponse(p: PaymentPromise) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const isOverdue = !p.fulfilled && new Date(p.promised_date) < today;

    return {
      id: p.id,
      clientId: p.client_id,
      conversationId: p.conversation_id,
      promisedAmount: Number(p.promised_amount),
      promisedDate: p.promised_date,
      fulfilled: p.fulfilled,
      fulfilledAt: p.fulfilled_at,
      notes: p.notes,
      status: p.fulfilled ? 'fulfilled' : isOverdue ? 'broken' : 'pending',
      createdAt: p.created_at,
    };
  }
}
