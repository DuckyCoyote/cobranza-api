import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';

import { UserSession } from './user-session.entity';
import { AuditService } from '../audit/audit.service';

/**
 * Limpieza batch de la tabla `user_sessions`.
 *
 * Política de retención (configurable vía env):
 *  - SESSIONS_REVOKED_TTL_DAYS   → días a mantener sesiones revocadas (default 30)
 *  - SESSIONS_EXPIRED_TTL_DAYS   → días extra después de expirar antes de borrar (default 7)
 *  - SESSIONS_CLEANUP_INTERVAL_MS → cada cuánto corre la limpieza (default 24h)
 *
 * Por qué existe este servicio:
 *  - `user_sessions` solo crece. Un usuario que entra/sale 5 veces al día
 *    durante un año genera ~1.8k filas. La tabla también guarda el
 *    refresh_token_hash, que conviene podar por compliance (GDPR etc).
 *  - El sistema no usa `@nestjs/schedule` (ver comentario en
 *    `collections.service.ts`), así que esta limpieza corre con `setInterval`.
 *  - Para que un cron externo también pueda dispararla (Kubernetes
 *    CronJob, GitHub Actions, etc.), expongo `runOnce()` y un endpoint
 *    protegido por rol super_admin.
 */
@Injectable()
export class SessionCleanupService implements OnModuleInit {
  private readonly log = new Logger(SessionCleanupService.name);
  private interval: ReturnType<typeof setInterval> | null = null;

  private readonly revokedTtlDays: number;
  private readonly expiredTtlDays: number;
  private readonly intervalMs: number;

  constructor(
    @InjectRepository(UserSession)
    private readonly sessionRepo: Repository<UserSession>,
    private readonly audit: AuditService,
    config: ConfigService,
  ) {
    this.revokedTtlDays = Number(config.get('SESSIONS_REVOKED_TTL_DAYS') ?? 30);
    this.expiredTtlDays = Number(config.get('SESSIONS_EXPIRED_TTL_DAYS') ?? 7);
    this.intervalMs     = Number(config.get('SESSIONS_CLEANUP_INTERVAL_MS') ?? 24 * 60 * 60 * 1000);
  }

  onModuleInit() {
    // Primera pasada: inmediata al boot, así si la tabla creció porque
    // el proceso estuvo caído, se limpia al arrancar.
    this.runOnce().catch(err => this.log.error('Cleanup inicial falló', err));

    // Pasada periódica. `unref()` permite que el proceso termine aunque el
    // setInterval siga programado (importante en tests).
    this.interval = setInterval(() => {
      this.runOnce().catch(err => this.log.error('Cleanup periódico falló', err));
    }, this.intervalMs);
    this.interval.unref?.();
  }

  /**
   * Borra:
   *  1) sesiones revocadas hace más de `revokedTtlDays`
   *  2) sesiones expiradas (expires_at < now - expiredTtlDays)
   * Devuelve el total de filas borradas para logs / respuesta del endpoint.
   */
  async runOnce(): Promise<{ revoked: number; expired: number; total: number }> {
    const revokedCutoff = new Date(Date.now() - this.revokedTtlDays * 86_400_000);
    const expiredCutoff = new Date(Date.now() - this.expiredTtlDays * 86_400_000);

    const revokedResult = await this.sessionRepo.delete({
      revoked_at: LessThan(revokedCutoff),
    });
    const expiredResult = await this.sessionRepo.delete({
      expires_at: LessThan(expiredCutoff),
    });

    const revoked = revokedResult.affected ?? 0;
    const expired = expiredResult.affected ?? 0;
    const total = revoked + expired;
    if (total > 0) {
      this.log.log(`Cleanup: ${revoked} revocadas + ${expired} expiradas = ${total} filas eliminadas`);
      // Auditar como acción del sistema (sin actor humano).
      await this.audit.record({
        tenantId: '__system__',
        action: 'auth.cleanup_run',
        actorUserId: null,
        actorEmail: null,
        metadata: { revoked, expired, total, revokedTtlDays: this.revokedTtlDays, expiredTtlDays: this.expiredTtlDays },
      });
    }
    return { revoked, expired, total };
  }

  onModuleDestroy() {
    if (this.interval) clearInterval(this.interval);
  }
}
