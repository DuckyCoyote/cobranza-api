import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Not, Repository, DataSource } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import * as bcrypt from 'bcrypt';

import { User } from '../users/user.entity';
import { Tenant } from '../tenants/tenant.entity';
import { UserSession } from './user-session.entity';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { AuditService } from '../audit/audit.service';

const SALT_ROUNDS = 12;
const DEFAULT_GRACE_MS = 5_000; // 5s de tolerancia para refresh concurrente

export interface AuthMetadata {
  userAgent?: string;
  ip?: string;
}

export interface ActorContext {
  userId: string;
  email?: string | null;
  ip?: string | null;
  userAgent?: string | null;
}

@Injectable()
export class AuthService {
  private readonly graceMs: number;

  constructor(
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(Tenant)
    private readonly tenantRepo: Repository<Tenant>,
    @InjectRepository(UserSession)
    private readonly sessionRepo: Repository<UserSession>,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {
    this.graceMs = Number(this.config.get('REFRESH_GRACE_MS') ?? DEFAULT_GRACE_MS);
  }

  // ─── Login ───────────────────────────────────────────────────────────────

  async login(dto: LoginDto, meta: AuthMetadata = {}, actor?: ActorContext) {
    try {
      const user = await this.userRepo.findOne({
        where: { email: dto.email.toLowerCase(), deleted_at: undefined },
        select: {
          id: true, first_name: true, last_name: true, email: true,
          role: true, tenant_id: true, password_hash: true, is_active: true,
        },
      });

      if (!user) throw new UnauthorizedException('Credenciales inválidas');
      if (!user.is_active) {
        throw new UnauthorizedException('Cuenta desactivada. Contacta al administrador');
      }

      const passwordValid = await bcrypt.compare(dto.password, user.password_hash);
      if (!passwordValid) throw new UnauthorizedException('Credenciales inválidas');

      const result = await this.issueTokens(user, meta);
      await this.audit.record({
        tenantId: user.tenant_id,
        action: 'auth.login',
        actorUserId: user.id,
        actorEmail: user.email,
        targetSessionId: result.sessionId,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { role: user.role },
      });
      return result;
    } catch (err) {
      if (err instanceof UnauthorizedException) throw err;
      console.log(err);
      throw new BadRequestException('Error al iniciar sesión');
    }
  }

  // ─── Register ────────────────────────────────────────────────────────────

  async register(dto: RegisterDto, meta: AuthMetadata = {}) {
    const existing = await this.userRepo.findOne({
      where: { email: dto.email.toLowerCase() },
    });
    if (existing) throw new ConflictException('Este correo ya está registrado');

    const nameParts = dto.fullName.trim().split(/\s+/);
    const firstName = nameParts[0];
    const lastName = nameParts.slice(1).join(' ') || '-';

    const passwordHash = await bcrypt.hash(dto.password, SALT_ROUNDS);

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const tenant = queryRunner.manager.create(Tenant, {
        company_name: dto.companyName,
        company_size: dto.companySize,
        location: dto.location,
        status: 'active',
      });
      await queryRunner.manager.save(tenant);

      const user = queryRunner.manager.create(User, {
        tenant_id: tenant.id,
        first_name: firstName,
        last_name: lastName,
        email: dto.email.toLowerCase(),
        phone: dto.phone,
        password_hash: passwordHash,
        role: 'tenant_admin',
        is_active: true,
      });
      await queryRunner.manager.save(user);

      await queryRunner.commitTransaction();

      const result = await this.issueTokens(user, meta);
      await this.audit.record({
        tenantId: tenant.id,
        action: 'auth.login',
        actorUserId: user.id,
        actorEmail: user.email,
        targetSessionId: result.sessionId,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { via: 'register', role: user.role },
      });
      return result;
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  // ─── Refresh token (rotación con grace period) ──────────────────────────

  async refresh(refreshToken: string, meta: AuthMetadata = {}) {
    let payload: { sub: string; type: string; sid?: string };
    try {
      payload = this.jwtService.verify(refreshToken, {
        secret: this.config.get<string>('REFRESH_JWT_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Refresh token inválido o expirado');
    }

    if (payload.type !== 'refresh' || !payload.sid) {
      throw new UnauthorizedException('Token inválido');
    }

    const tokenHash = this.hashToken(refreshToken);
    const session = await this.sessionRepo.findOne({
      where: { id: payload.sid, user_id: payload.sub },
    });
    if (!session) {
      throw new UnauthorizedException('Sesión inexistente');
    }

    // Reglas de rechazo:
    //  1) Ya revocada explícitamente
    //  2) Expirada
    //  3) Reemplazada y fuera del grace period
    if (session.revoked_at) {
      throw new UnauthorizedException('Sesión revocada');
    }
    if (session.expires_at.getTime() <= Date.now()) {
      throw new UnauthorizedException('Sesión expirada');
    }
    if (session.replaced_at && !session.replaced_by) {
      // marcada como reemplazada pero sin nueva sesión (carrera rara)
      throw new UnauthorizedException('Sesión reemplazada');
    }
    if (session.replaced_at && session.replaced_by) {
      const elapsed = Date.now() - session.replaced_at.getTime();
      if (elapsed > this.graceMs) {
        // Pasado el grace period, esta sesión ya no puede refrescar.
        throw new UnauthorizedException('Refresh token ya utilizado (fuera de grace period)');
      }
      // Dentro del grace: continuar (otro refresh concurrente legítimo).
    }

    // Validar hash: si el token presentado no coincide con el registrado,
    // es señal de reuso/robo. Revocamos la sesión por seguridad.
    if (session.refresh_token_hash !== tokenHash) {
      await this.sessionRepo.update(session.id, {
        revoked_at: new Date(),
        replaced_at: new Date(),
      });
      await this.audit.record({
        tenantId: session.tenant_id,
        action: 'auth.refresh',
        actorUserId: session.user_id,
        targetSessionId: session.id,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { reason: 'token_hash_mismatch', revoked: true },
      });
      throw new UnauthorizedException('Refresh token inválido para esta sesión');
    }

    const user = await this.userRepo.findOne({
      where: { id: payload.sub, deleted_at: undefined },
      select: {
        id: true, first_name: true, last_name: true, email: true,
        role: true, tenant_id: true, is_active: true,
      },
    });
    if (!user || !user.is_active) {
      throw new UnauthorizedException('Usuario no encontrado o desactivado');
    }

    // Marcar la sesión actual como reemplazada (sin revocar todavía) y
    // emitir tokens nuevos. La nueva sesión apunta a la anterior con
    // `replaced_by` para que la lógica del grace period funcione en
    // ambas direcciones.
    await this.sessionRepo.update(session.id, { replaced_at: new Date() });

    const result = await this.issueTokens(user, meta, session.id);
    await this.audit.record({
      tenantId: user.tenant_id,
      action: 'auth.refresh',
      actorUserId: user.id,
      actorEmail: user.email,
      targetSessionId: result.sessionId,
      ip: meta.ip,
      userAgent: meta.userAgent,
      metadata: {
        previousSessionId: session.id,
        graceMs: this.graceMs,
      },
    });
    return result;
  }

  // ─── Logout / revocación ─────────────────────────────────────────────────

  async logout(userId: string, sessionId: string, meta: AuthMetadata = {}) {
    const result = await this.sessionRepo.update(
      { id: sessionId, user_id: userId, revoked_at: IsNull() },
      { revoked_at: new Date() },
    );
    const revoked = (result.affected ?? 0) > 0;
    await this.audit.record({
      tenantId: '',
      action: 'auth.logout',
      actorUserId: userId,
      targetUserId: userId,
      targetSessionId: sessionId,
      ip: meta.ip,
      userAgent: meta.userAgent,
      metadata: { revoked },
    });
    return { revoked };
  }

  async revokeSession(userId: string, sessionId: string, actor: ActorContext) {
    const target = await this.sessionRepo.findOne({
      where: { id: sessionId },
      select: { id: true, user_id: true, tenant_id: true },
    });
    if (!target || target.user_id !== userId) {
      return { revoked: false };
    }
    const result = await this.sessionRepo.update(
      { id: sessionId, user_id: userId, revoked_at: IsNull() },
      { revoked_at: new Date() },
    );
    const revoked = (result.affected ?? 0) > 0;
    await this.audit.record({
      tenantId: target.tenant_id,
      action: 'auth.revoke_session',
      actorUserId: actor.userId,
      actorEmail: actor.email,
      targetUserId: userId,
      targetSessionId: sessionId,
      ip: actor.ip,
      userAgent: actor.userAgent,
      metadata: { revoked, self: actor.userId === userId },
    });
    return { revoked };
  }

  async revokeAllSessions(userId: string, exceptId: string | undefined, actor: ActorContext) {
    const qb = this.sessionRepo
      .createQueryBuilder()
      .update(UserSession)
      .set({ revoked_at: new Date() })
      .where('user_id = :userId AND revoked_at IS NULL', { userId });
    if (exceptId) qb.andWhere('id != :exceptId', { exceptId });
    const result = await qb.execute();
    await this.audit.record({
      tenantId: '',
      action: 'auth.revoke_all_sessions',
      actorUserId: actor.userId,
      actorEmail: actor.email,
      targetUserId: userId,
      ip: actor.ip,
      userAgent: actor.userAgent,
      metadata: {
        revoked: result.affected ?? 0,
        exceptId: exceptId ?? null,
      },
    });
    return { revoked: result.affected ?? 0 };
  }

  /**
   * Lista las sesiones activas del usuario con paginación. Por defecto 25
   * por página, máximo 100. Incluye tanto sesiones activas (no revocadas,
   * no reemplazadas) como las reemplazadas dentro del grace period (para
   * que el usuario vea "este dispositivo" incluso si acaba de refrescar).
   */
  async listActiveSessions(
    userId: string,
    opts: { limit?: number; offset?: number } = {},
  ): Promise<{ data: UserSession[]; total: number; limit: number; offset: number }> {
    const limit  = Math.min(Math.max(opts.limit  ?? 25, 1), 100);
    const offset = Math.max(opts.offset ?? 0, 0);

    const [data, total] = await this.sessionRepo.findAndCount({
      where: [
        { user_id: userId, revoked_at: IsNull(), replaced_at: IsNull() },
        // dentro del grace period: siguen apareciendo como "este dispositivo"
        { user_id: userId, revoked_at: IsNull(), replaced_at: Not(IsNull()) },
      ],
      order: { created_at: 'DESC' },
      take: limit,
      skip: offset,
      select: {
        id: true, user_agent: true, ip: true, created_at: true,
        last_used_at: true, expires_at: true,
      },
    });
    return { data, total, limit, offset };
  }

  // ─── Validación de sesión (lo usa JwtStrategy en cada request) ──────────

  async assertSessionActive(userId: string, sessionId: string): Promise<UserSession> {
    const session = await this.sessionRepo.findOne({
      where: { id: sessionId, user_id: userId, revoked_at: IsNull() },
    });
    if (!session) throw new UnauthorizedException('Sesión revocada');
    if (session.expires_at.getTime() <= Date.now()) {
      throw new UnauthorizedException('Sesión expirada');
    }
    return session;
  }

  // ─── Helpers ─────────────────────────────────────────────────────────────

  private async issueTokens(user: User, meta: AuthMetadata, replacedFromId?: string) {
    const refreshExpiryStr = this.config.get<string>('REFRESH_JWT_EXPIRY') ?? '7d';
    const expiresAt = this.parseExpiry(refreshExpiryStr);

    const session = this.sessionRepo.create({
      tenant_id: user.tenant_id,
      user_id: user.id,
      refresh_token_hash: '',
      user_agent: meta.userAgent ?? null,
      ip: meta.ip ?? null,
      expires_at: expiresAt,
    });
    const saved = await this.sessionRepo.save(session);
    if (replacedFromId) {
      await this.sessionRepo.update(replacedFromId, { replaced_by: saved.id });
    }

    const accessToken = this.jwtService.sign(
      { sub: user.id, email: user.email, role: user.role, tenantId: user.tenant_id, sid: saved.id },
      {
        secret: this.config.get<string>('JWT_SECRET'),
        expiresIn: (this.config.get<string>('JWT_EXPIRY') ?? '15m') as `${number}${'s'|'m'|'h'|'d'}`,
      },
    );

    const refreshToken = this.jwtService.sign(
      { sub: user.id, type: 'refresh', sid: saved.id },
      {
        secret: this.config.get<string>('REFRESH_JWT_SECRET'),
        expiresIn: refreshExpiryStr as `${number}${'s'|'m'|'h'|'d'}`,
      },
    );

    saved.refresh_token_hash = this.hashToken(refreshToken);
    await this.sessionRepo.save(saved);

    return {
      accessToken,
      refreshToken,
      sessionId: saved.id,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.first_name,
        lastName: user.last_name,
        role: user.role,
        tenantId: user.tenant_id,
      },
    };
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private parseExpiry(s: string): Date {
    const m = /^(\d+)([smhd])$/.exec(s.trim());
    if (!m) return new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const n = Number(m[1]);
    const mult = { s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 }[m[2] as 's' | 'm' | 'h' | 'd'];
    return new Date(Date.now() + n * mult);
  }
}
