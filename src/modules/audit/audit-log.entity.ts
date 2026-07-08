import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';

/**
 * Acciones registradas en `audit_logs`. Mantenemos un set fijo (en vez de
 * string libre) para que los queries/visualizaciones sean confiables.
 */
export type AuditAction =
  | 'auth.login'
  | 'auth.logout'
  | 'auth.refresh'
  | 'auth.revoke_session'
  | 'auth.revoke_all_sessions'
  | 'auth.cleanup_run'
  | 'user.deactivated'
  | 'user.password_reset';

@Entity('audit_logs')
@Index('idx_audit_logs_tenant_created', ['tenant_id', 'created_at'])
@Index('idx_audit_logs_actor', ['actor_user_id', 'created_at'], {
  where: '"actor_user_id" IS NOT NULL',
})
@Index('idx_audit_logs_action', ['action', 'created_at'])
export class AuditLog {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  tenant_id!: string;

  /** Usuario que ejecutó la acción. Nullable para acciones del sistema (cleanup). */
  @Column({ type: 'uuid', nullable: true })
  actor_user_id!: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  actor_email!: string | null;

  @Column({ type: 'varchar', length: 64 })
  action!: AuditAction;

  /** Usuario sobre el que se actuó (ej. al revocar la sesión de otro operador). */
  @Column({ type: 'uuid', nullable: true })
  target_user_id!: string | null;

  @Column({ type: 'uuid', nullable: true })
  target_session_id!: string | null;

  /** Metadata libre serializada como JSON string. Se guarda como text
   *  dentro de la columna jsonb (TypeORM 1.0 se lleva mejor con string
   *  para jsonb que con Record directo). El servicio se encarga de
   *  serializar/deserializar. */
  @Column({ type: 'jsonb', nullable: true })
  metadata!: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  ip!: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  user_agent!: string | null;

  @CreateDateColumn()
  created_at!: Date;
}
