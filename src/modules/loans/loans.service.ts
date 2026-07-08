import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull } from 'typeorm';
import { Loan } from './loan.entity';
import { Client } from '../clients/client.entity';
import { CreateLoanDto } from './dto/create-loan.dto';

@Injectable()
export class LoansService {
  constructor(
    @InjectRepository(Loan)
    private readonly loanRepo: Repository<Loan>,
    @InjectRepository(Client)
    private readonly clientRepo: Repository<Client>,
  ) {}

  async findAll(tenantId: string, opts: { search?: string; status?: string; clientId?: string; page?: number; limit?: number }) {
    const { search, status, clientId, page = 1, limit = 20 } = opts;

    const qb = this.loanRepo.createQueryBuilder('l')
      .leftJoinAndSelect('l.client', 'c')
      .where('l.tenant_id = :tenantId', { tenantId })
      .andWhere('l.deleted_at IS NULL');

    if (search) {
      qb.andWhere(
        '(c.first_name ILIKE :s OR c.last_name ILIKE :s OR l.type ILIKE :s OR l.id::text ILIKE :s)',
        { s: `%${search}%` },
      );
    }

    if (status && status !== 'all') {
      qb.andWhere('l.status = :status', { status });
    }

    if (clientId) {
      qb.andWhere('l.client_id = :clientId', { clientId });
    }

    qb.orderBy('l.created_at', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [data, total] = await qb.getManyAndCount();

    const loans = data.map(this.toResponse);

    // Aggregate stats
    const allLoans = await this.loanRepo.find({
      where: { tenant_id: tenantId, deleted_at: IsNull() },
    });

    const stats = {
      total: allLoans.length,
      current: allLoans.filter(l => l.status === 'current').length,
      late: allLoans.filter(l => l.status === 'late').length,
      critical: allLoans.filter(l => l.status === 'critical').length,
      totalAmount: allLoans.reduce((s, l) => s + Number(l.amount), 0),
      totalCollected: allLoans.reduce((s, l) => s + Number(l.paid), 0),
    };

    return {
      data: loans,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      stats,
    };
  }

  async findOne(id: string, tenantId: string) {
    const loan = await this.loanRepo.findOne({
      where: { id, tenant_id: tenantId, deleted_at: IsNull() },
      relations: { client: true },
    });
    if (!loan) throw new NotFoundException('Préstamo no encontrado');
    return this.toResponse(loan);
  }

  async create(dto: CreateLoanDto, tenantId: string) {
    const client = await this.clientRepo.findOne({
      where: { id: dto.clientId, tenant_id: tenantId, deleted_at: IsNull() },
    });
    if (!client) throw new NotFoundException('Cliente no encontrado');

    const startDate = dto.startDate ? new Date(dto.startDate) : new Date();

    const loan = this.loanRepo.create({
      tenant_id: tenantId,
      client_id: dto.clientId,
      type: dto.type ?? 'Personal',
      amount: dto.amount,
      remaining: dto.amount,
      interest_scope: dto.interestScope ?? 'global',
      interest_type: dto.interestType ?? 'percentage',
      interest_value: dto.interestValue ?? 0,
      term: dto.term,
      payment_frequency: dto.paymentFrequency ?? 'monthly',
      start_date: startDate,
      next_payment: this.calcNextPayment(startDate, dto.paymentFrequency ?? 'monthly'),
      assigned_to: dto.assignedTo,
      penalty_enabled: dto.penaltyEnabled ?? false,
      penalty_scope: dto.penaltyScope ?? 'global',
      penalty_type: dto.penaltyType ?? 'fixed',
      penalty_value: dto.penaltyValue ?? 0,
      penalty_grace_days: dto.penaltyGraceDays ?? 0,
      status: 'current',
    });

    const saved = await this.loanRepo.save(loan);

    // Update client stats
    client.total_loans += 1;
    client.current_debt = Number(client.current_debt) + dto.amount;
    client.last_activity = new Date();
    await this.clientRepo.save(client);

    return this.toResponse({ ...saved, client });
  }

  async update(id: string, dto: Partial<CreateLoanDto>, tenantId: string) {
    const loan = await this.loanRepo.findOne({
      where: { id, tenant_id: tenantId, deleted_at: IsNull() },
      relations: { client: true },
    });
    if (!loan) throw new NotFoundException('Préstamo no encontrado');

    if (dto.type !== undefined) loan.type = dto.type;
    if (dto.interestScope !== undefined) loan.interest_scope = dto.interestScope;
    if (dto.interestType !== undefined) loan.interest_type = dto.interestType;
    if (dto.interestValue !== undefined) loan.interest_value = dto.interestValue;
    if (dto.penaltyEnabled !== undefined) loan.penalty_enabled = dto.penaltyEnabled;
    if (dto.penaltyScope !== undefined) loan.penalty_scope = dto.penaltyScope;
    if (dto.penaltyType !== undefined) loan.penalty_type = dto.penaltyType;
    if (dto.penaltyValue !== undefined) loan.penalty_value = dto.penaltyValue;
    if (dto.penaltyGraceDays !== undefined) loan.penalty_grace_days = dto.penaltyGraceDays;
    if (dto.assignedTo !== undefined) loan.assigned_to = dto.assignedTo ?? '';

    const saved = await this.loanRepo.save(loan);
    return this.toResponse(saved);
  }

  async remove(id: string, tenantId: string) {
    const loan = await this.loanRepo.findOne({
      where: { id, tenant_id: tenantId, deleted_at: IsNull() },
      relations: { client: true },
    });
    if (!loan) throw new NotFoundException('Préstamo no encontrado');

    // Update client stats
    if (loan.client) {
      loan.client.total_loans = Math.max(0, loan.client.total_loans - 1);
      loan.client.current_debt = Math.max(0, Number(loan.client.current_debt) - Number(loan.remaining));
      await this.clientRepo.save(loan.client);
    }

    loan.deleted_at = new Date();
    await this.loanRepo.save(loan);
    return { message: 'Préstamo eliminado' };
  }

  private calcNextPayment(start: Date, freq: string): Date {
    const d = new Date(start);
    switch (freq) {
      case 'daily': d.setDate(d.getDate() + 1); break;
      case 'weekly': d.setDate(d.getDate() + 7); break;
      case 'biweekly': d.setDate(d.getDate() + 14); break;
      default: d.setMonth(d.getMonth() + 1); break;
    }
    return d;
  }

  private toResponse(l: Loan) {
    const clientName = l.client
      ? `${l.client.first_name} ${l.client.last_name}`
      : '';
    return {
      id: l.id,
      clientId: l.client_id,
      clientName,
      type: l.type,
      amount: Number(l.amount),
      interestScope: l.interest_scope,
      interestType: l.interest_type,
      interest: Number(l.interest_value),
      term: l.term,
      paymentFrequency: l.payment_frequency,
      paid: Number(l.paid),
      remaining: Number(l.remaining),
      nextPayment: l.next_payment,
      startDate: l.start_date,
      status: l.status,
      daysOverdue: l.days_overdue,
      assignedTo: l.assigned_to,
      penaltyEnabled: l.penalty_enabled,
      penaltyScope: l.penalty_scope,
      penaltyType: l.penalty_type,
      penaltyValue: Number(l.penalty_value),
      penaltyGraceDays: l.penalty_grace_days,
      createdAt: l.created_at,
    };
  }
}
