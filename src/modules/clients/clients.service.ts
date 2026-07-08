import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull, ILike } from 'typeorm';
import { Client } from './client.entity';
import { CreateClientDto } from './dto/create-client.dto';

@Injectable()
export class ClientsService {
  constructor(
    @InjectRepository(Client)
    private readonly repo: Repository<Client>,
  ) {}

  async findAll(tenantId: string, opts: { search?: string; status?: string; page?: number; limit?: number }) {
    const { search, status, page = 1, limit = 20 } = opts;

    const qb = this.repo.createQueryBuilder('c')
      .where('c.tenant_id = :tenantId', { tenantId })
      .andWhere('c.deleted_at IS NULL');

    if (search) {
      qb.andWhere(
        '(c.first_name ILIKE :s OR c.last_name ILIKE :s OR c.email ILIKE :s OR c.phone ILIKE :s OR c.national_id ILIKE :s)',
        { s: `%${search}%` },
      );
    }

    if (status && status !== 'all') {
      qb.andWhere('c.status = :status', { status });
    }

    qb.orderBy('c.created_at', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [data, total] = await qb.getManyAndCount();

    return {
      data: data.map(this.toResponse),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findOne(id: string, tenantId: string) {
    const client = await this.repo.findOne({
      where: { id, tenant_id: tenantId, deleted_at: IsNull() },
    });
    if (!client) throw new NotFoundException('Cliente no encontrado');
    return this.toResponse(client);
  }

  async create(dto: CreateClientDto, tenantId: string) {
    const client = this.repo.create({
      tenant_id: tenantId,
      first_name: dto.firstName,
      last_name: dto.lastName,
      email: dto.email,
      phone: dto.phone,
      national_id: dto.nationalId,
      address: dto.address,
      city: dto.city,
      notes: dto.notes,
      risk_score: dto.riskScore ?? 50,
      status: dto.status ?? 'active',
      default_channel: dto.defaultChannel ?? 'whatsapp',
      last_activity: new Date(),
    });
    const saved = await this.repo.save(client);
    return this.toResponse(saved);
  }

  async update(id: string, dto: Partial<CreateClientDto>, tenantId: string) {
    const client = await this.repo.findOne({
      where: { id, tenant_id: tenantId, deleted_at: IsNull() },
    });
    if (!client) throw new NotFoundException('Cliente no encontrado');

    if (dto.firstName !== undefined) client.first_name = dto.firstName;
    if (dto.lastName !== undefined) client.last_name = dto.lastName;
    if (dto.email !== undefined) client.email = dto.email ?? '';
    if (dto.phone !== undefined) client.phone = dto.phone ?? '';
    if (dto.nationalId !== undefined) client.national_id = dto.nationalId ?? '';
    if (dto.address !== undefined) client.address = dto.address ?? '';
    if (dto.city !== undefined) client.city = dto.city ?? '';
    if (dto.notes !== undefined) client.notes = dto.notes ?? '';
    if (dto.riskScore !== undefined) client.risk_score = dto.riskScore;
    if (dto.status !== undefined) client.status = dto.status;
    if (dto.defaultChannel !== undefined) client.default_channel = dto.defaultChannel;
    client.last_activity = new Date();

    const saved = await this.repo.save(client);
    return this.toResponse(saved);
  }

  async remove(id: string, tenantId: string) {
    const client = await this.repo.findOne({
      where: { id, tenant_id: tenantId, deleted_at: IsNull() },
    });
    if (!client) throw new NotFoundException('Cliente no encontrado');
    client.deleted_at = new Date();
    await this.repo.save(client);
    return { message: 'Cliente eliminado' };
  }

  private toResponse(c: Client) {
    return {
      id: c.id,
      firstName: c.first_name,
      lastName: c.last_name,
      name: `${c.first_name} ${c.last_name}`,
      email: c.email,
      phone: c.phone,
      nationalId: c.national_id,
      address: c.address,
      city: c.city,
      notes: c.notes,
      riskScore: Number(c.risk_score),
      currentDebt: Number(c.current_debt),
      daysOverdue: c.days_overdue,
      totalLoans: c.total_loans,
      status: c.status,
      defaultChannel: c.default_channel,
      isActive: c.is_active,
      lastActivity: c.last_activity,
      createdAt: c.created_at,
      avatar: `${c.first_name[0]}${c.last_name[0]}`.toUpperCase(),
    };
  }
}
