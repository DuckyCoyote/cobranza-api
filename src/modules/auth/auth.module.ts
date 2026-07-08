import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';

import { User } from '../users/user.entity';
import { Tenant } from '../tenants/tenant.entity';
import { UserSession } from './user-session.entity';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { SessionCleanupService } from './session-cleanup.service';
import { JwtStrategy } from './strategies/jwt.strategy';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, Tenant, UserSession]),
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.register({}), // Los secretos se inyectan dinámicamente en el servicio
    // AuditModule es el que provee AuditService, que AuthService necesita
    // para registrar eventos (login, refresh, revocaciones, etc.).
    AuditModule,
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, SessionCleanupService],
  exports: [AuthService, JwtModule, PassportModule],
})
export class AuthModule {}
