import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AuditAction, AuditLog } from './audit-log.entity';

export interface AuditLogInput {
  tenantId: string;
  action: AuditAction;
  actorUserId?: string | null;
  actorEmail?: string | null;
  targetUserId?: string | null;
  targetSessionId?: string | null;
  metadata?: Record<string, unknown>;
  ip?: string | null;
  userAgent?: string | null;
}

/**
 * Servicio de auditoría. Es fire-and-forget por diseño: nunca debe romper
 * el flujo principal si falla al escribir. Por eso captura errores y los
 * loguea sin propagarlos.
 *
 * Para mantener el rendimiento:
 *  - Una sola query INSERT por evento (no se hacen joins ni lookups).
 *  - `metadata` viaja como jsonb: queries pueden filtrar por campos
 *    específicos si el volumen lo justifica (`metadata->>'reason'`).
 */
@Injectable()
export class AuditService {
  private readonly log = new Logger(AuditService.name);

  constructor(
    @InjectRepository(AuditLog)
    private readonly repo: Repository<AuditLog>,
  ) {}

  async record(input: AuditLogInput): Promise<void> {
    try {
      await this.repo.insert(
        this.repo.create({
          tenant_id: input.tenantId,
          action: input.action,
          actor_user_id: input.actorUserId ?? null,
          actor_email: input.actorEmail ?? null,
          target_user_id: input.targetUserId ?? null,
          target_session_id: input.targetSessionId ?? null,
          metadata: input.metadata ? JSON.stringify(input.metadata) : null,
          ip: input.ip ?? null,
          user_agent: input.userAgent ?? null,
        }),
      );
    } catch (err) {
      this.log.error(
        `No se pudo escribir audit log (action=${input.action}, tenant=${input.tenantId}):`,
        err as Error,
      );
    }
  }

  /**
   * Listado paginado para que un admin consulte los eventos recientes de
   * su tenant. Filtros opcionales por action y por actor.
   */
  async list(
    tenantId: string,
    opts: { action?: AuditAction; actorUserId?: string; limit?: number; offset?: number } = {},
  ): Promise<{ data: AuditLog[]; total: number; limit: number; offset: number }> {
    const limit  = Math.min(Math.max(opts.limit  ?? 50, 1), 200);
    const offset = Math.max(opts.offset ?? 0, 0);
    const where: Record<string, unknown> = { tenant_id: tenantId };
    if (opts.action) where.action = opts.action;
    if (opts.actorUserId) where.actor_user_id = opts.actorUserId;

    const [data, total] = await this.repo.findAndCount({
      where,
      order: { created_at: 'DESC' },
      take: limit,
      skip: offset,
    });
    return { data, total, limit, offset };
  }
}
