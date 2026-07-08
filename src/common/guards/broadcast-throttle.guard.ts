import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThan, Repository } from 'typeorm';

import { CollectionHistory } from '../../modules/collections/collection-history.entity';

/**
 * Defaults usados si no se definen las env vars.
 * Ajustables vía:
 *   COLLECTIONS_COOLDOWN_MS  → ms entre envíos (default 30 min)
 *   COLLECTIONS_HOUR_START   → hora local de inicio (default 7)
 *   COLLECTIONS_HOUR_END     → hora local de fin exclusivo (default 22)
 */
const DEFAULT_COOLDOWN_MS = 30 * 60 * 1000;
const DEFAULT_START_HOUR  = 7;
const DEFAULT_END_HOUR    = 22;

interface BroadcastErrorBody {
  error: 'CooldownActive' | 'OutOfHours';
  message: string;
  retryAt?: string;
  retryAfterSeconds?: number;
  cooldownMs?: number;
  currentHour?: number;
  allowedStart?: number;
  allowedEnd?: number;
}

/**
 * Defensa del lado servidor para el endpoint de "broadcast" (envío masivo de
 * recordatorios de cobranza). Protege contra:
 *  - Spam por usuario: bloquea si el usuario disparó un envío en los últimos
 *    COLLECTIONS_COOLDOWN_MS (consulta collection_history.created_at con
 *    índice parcial por user_id).
 *  - Fuera de horario: bloquea si la hora local está fuera de
 *    [HOUR_START, HOUR_END).
 *
 * Diseño: el límite es POR USUARIO, no por tenant. Esto significa que 10
 * operadores en un mismo tenant pueden disparar 10 envíos en 30 min (uno
 * cada uno) sin bloquearse entre sí. Es más permisivo pero más alineado con
 * el modelo de negocio donde cada operador puede trabajar su propia cola.
 *
 * Para mantenerlo consistente con el resto del backend:
 *  - Sin migración extra: usa collection_history que ya existe; los índices
 *    se crean en la migración 1752000000000-CollectionHistoryIndexes.
 *  - Sin infraestructura adicional: no introduce Redis, throttler externo ni
 *    tablas nuevas. Un solo SELECT al historial.
 */
@Injectable()
export class BroadcastThrottleGuard implements CanActivate {
  constructor(
    private readonly config: ConfigService,
    @InjectRepository(CollectionHistory)
    private readonly historyRepo: Repository<CollectionHistory>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const res = context.switchToHttp().getResponse();
    const userId: string | undefined = req.user?.id;
    const tenantId: string | undefined = req.user?.tenantId;
    if (!userId || !tenantId) {
      throw new UnauthorizedException('Usuario no autenticado');
    }

    const cooldownMs = this.readNumber('COLLECTIONS_COOLDOWN_MS', DEFAULT_COOLDOWN_MS);
    const startHour  = this.readNumber('COLLECTIONS_HOUR_START', DEFAULT_START_HOUR);
    const endHour    = this.readNumber('COLLECTIONS_HOUR_END',   DEFAULT_END_HOUR);

    // 1) Ventana horaria — la protección más barata (sin DB).
    const hourNow = new Date().getHours();
    if (hourNow < startHour || hourNow >= endHour) {
      throw new HttpException(this.buildOutOfHoursBody(hourNow, startHour, endHour), HttpStatus.UNPROCESSABLE_ENTITY);
    }

    // 2) Cooldown por usuario: ¿hubo algún 'automated' suyo en la ventana?
    const since = new Date(Date.now() - cooldownMs);
    const last = await this.historyRepo.findOne({
      where: {
        user_id: userId,
        action: 'automated',
        created_at: MoreThan(since),
      },
      order: { created_at: 'DESC' },
    });
    if (last) {
      const body = this.buildCooldownBody(last.created_at, cooldownMs);
      // Cabecera extra: timestamp ISO del momento en que se libera el cooldown.
      // Permite al front sincronizar su contador sin parsear el body.
      if (body.retryAt) res.setHeader('X-Cobranza-Cooldown-Reset', body.retryAt);
      throw new HttpException(body, HttpStatus.TOO_MANY_REQUESTS);
    }

    return true;
  }

  private readNumber(key: string, fallback: number): number {
    const raw = this.config.get<string>(key);
    if (raw === undefined || raw === null || raw === '') return fallback;
    const n = Number(raw);
    return Number.isFinite(n) ? n : fallback;
  }

  private buildCooldownBody(lastAt: Date, cooldownMs: number): BroadcastErrorBody & { statusCode: number } {
    const retryAt = new Date(lastAt.getTime() + cooldownMs);
    const retryAfterSeconds = Math.max(1, Math.ceil((retryAt.getTime() - Date.now()) / 1000));
    return {
      statusCode: HttpStatus.TOO_MANY_REQUESTS,
      error: 'CooldownActive',
      message: `Debes esperar antes de disparar otro envío masivo de cobranza`,
      retryAt: retryAt.toISOString(),
      retryAfterSeconds,
      cooldownMs,
    };
  }

  private buildOutOfHoursBody(hourNow: number, start: number, end: number): BroadcastErrorBody & { statusCode: number } {
    return {
      statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
      error: 'OutOfHours',
      message: `Estás fuera del horario permitido para envíos masivos (${start}:00–${end}:00)`,
      currentHour: hourNow,
      allowedStart: start,
      allowedEnd: end,
    };
  }
}
