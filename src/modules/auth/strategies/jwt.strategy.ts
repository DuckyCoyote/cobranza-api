import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';

import { AuthService } from '../auth.service';

export interface JwtPayload {
  sub: string;
  email: string;
  role: string;
  tenantId: string;
  sid: string; // session id
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    config: ConfigService,
    private readonly authService: AuthService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('JWT_SECRET') ?? '',
    });
  }

  /**
   * Passport llama a validate() después de verificar la firma y la expiración
   * del JWT. Aquí añadimos la verificación contra DB:
   *  - La sesión existe
   *  - No está revocada
   *  - No está expirada
   *
   * Cualquier fallo → 401. Esto cierra la ventana de "usuario desactivado
   * pero access token vigente" que tenía el sistema.
   */
  async validate(payload: JwtPayload) {
    if (!payload.sid) {
      throw new UnauthorizedException('Token sin sesión');
    }
    await this.authService.assertSessionActive(payload.sub, payload.sid);

    return {
      id: payload.sub,
      email: payload.email,
      role: payload.role,
      tenantId: payload.tenantId,
      sid: payload.sid,
    };
  }
}
