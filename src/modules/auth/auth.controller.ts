import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

import { AuthService, AuthMetadata, ActorContext } from './auth.service';
import { SessionCleanupService } from './session-cleanup.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

interface AuthenticatedUser {
  id: string;
  email: string;
  role: string;
  tenantId: string;
  sid: string;
}

interface AuthRequest extends Express.Request {
  user: AuthenticatedUser;
  headers: { 'user-agent'?: string };
  ip?: string;
  connection?: { remoteAddress?: string };
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly sessionCleanup: SessionCleanupService,
  ) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(@Req() req: AuthRequest, @Body() dto: LoginDto) {
    return this.authService.login(dto, this.extractMeta(req));
  }

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  register(@Req() req: AuthRequest, @Body() dto: RegisterDto) {
    return this.authService.register(dto, this.extractMeta(req));
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  refresh(@Req() req: AuthRequest, @Body('refreshToken') refreshToken: string) {
    if (!refreshToken) return { message: 'refreshToken requerido' };
    return this.authService.refresh(refreshToken, this.extractMeta(req));
  }

  // ── Endpoints autenticados: revocación y listado de sesiones ─────────────

  @UseGuards(AuthGuard('jwt'))
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  logout(@Req() req: AuthRequest) {
    const meta = this.extractMeta(req);
    return this.authService.logout(req.user.id, req.user.sid, meta);
  }

  @UseGuards(AuthGuard('jwt'))
  @Get('sessions')
  listSessions(
    @Req() req: AuthRequest,
    @Query('limit')  limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.authService.listActiveSessions(req.user.id, {
      limit:  limit  ? Number(limit)  : undefined,
      offset: offset ? Number(offset) : undefined,
    });
  }

  @UseGuards(AuthGuard('jwt'))
  @Delete('sessions/:id')
  @HttpCode(HttpStatus.OK)
  revokeOne(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.authService.revokeSession(req.user.id, id, this.actorOf(req));
  }

  @UseGuards(AuthGuard('jwt'))
  @Delete('sessions')
  @HttpCode(HttpStatus.OK)
  revokeAll(@Req() req: AuthRequest) {
    return this.authService.revokeAllSessions(req.user.id, req.user.sid, this.actorOf(req));
  }

  /**
   * Endpoint admin para disparar la limpieza batch manualmente. Útil para
   * cron externo (Kubernetes CronJob, GitHub Actions) o para pruebas.
   * Solo accesible por super_admin.
   */
  @UseGuards(AuthGuard('jwt'))
  @Post('sessions/cleanup')
  @HttpCode(HttpStatus.OK)
  async cleanup(@Req() req: AuthRequest) {
    if (req.user.role !== 'super_admin') {
      return { error: 'forbidden', message: 'Solo super_admin puede ejecutar la limpieza' };
    }
    const result = await this.sessionCleanup.runOnce();
    return result;
  }

  private extractMeta(req: AuthRequest): AuthMetadata {
    return {
      userAgent: req.headers['user-agent']?.slice(0, 255),
      ip: (req.ip ?? req.connection?.remoteAddress)?.slice(0, 64),
    };
  }

  private actorOf(req: AuthRequest): ActorContext {
    const meta = this.extractMeta(req);
    return {
      userId: req.user.id,
      email: req.user.email,
      ip: meta.ip ?? null,
      userAgent: meta.userAgent ?? null,
    };
  }
}
