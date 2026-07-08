import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
  ManyToOne,
  JoinColumn,
} from 'typeorm';

import { User } from '../users/user.entity';

/**
 * Sesión de autenticación server-side. Se crea en login/register y se valida
 * en cada request (a través del `sessionId`/jti en el access token).
 *
 * Persistencia:
 *  - `refresh_token_hash` (no el token en claro) para que un dump de la tabla
 *    no permita refresh con tokens vivos.
 *  - `revoked_at` nullable → la sesión "muere" cuando se hace logout o cuando
 *    el usuario cambia contraseña / se desactiva.
 *  - `expires_at` refleja la expiración del refresh token; pasado eso, el
 *    refresh falla aunque la fila siga ahí (limpieza posterior en batch).
 */
@Entity('user_sessions')
@Index('idx_user_sessions_user', ['user_id', 'revoked_at'])
@Index('idx_user_sessions_active', ['user_id'], { where: '"revoked_at" IS NULL' })
export class UserSession {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  tenant_id!: string;

  @Column()
  user_id!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  /** SHA-256 hex del refresh token. Nunca el token en claro. */
  @Column({ type: 'varchar', length: 64 })
  refresh_token_hash!: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  user_agent!: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  ip!: string | null;

  @CreateDateColumn()
  created_at!: Date;

  @Column({ type: 'timestamp', nullable: true })
  last_used_at!: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  revoked_at!: Date | null;

  @Column({ type: 'timestamp' })
  expires_at!: Date;

  /**
   * Grace period para rotación de refresh tokens: cuando un refresh rota,
   * la sesión anterior NO se revoca inmediatamente; se marca con
   * `replaced_at` y `replaced_by` apuntando a la nueva sesión. Durante
   * los siguientes N segundos (configurable, default 5s) la sesión
   * anterior sigue permitiendo refresh para tolerar retries legítimos
   * (ej. dos requests paralelos que ganaron el mismo refresh al tiempo).
   * Pasado el grace, `replaced_at` se convierte en `revoked_at` lógicamente
   * y el refresh falla.
   */
  @Column({ type: 'timestamp', nullable: true })
  replaced_at!: Date | null;

  @Column({ type: 'uuid', nullable: true })
  replaced_by!: string | null;
}
