import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Cierra los 4 follow-ups de la ronda de sesiones:
 *
 * 1) Índice `idx_user_sessions_expires_at` (parcial) para que la limpieza
 *    batch de `expires_at < ...` sea O(log n) y no un seq scan cuando la
 *    tabla crece.
 *
 * 2) Tabla `audit_logs` para registrar eventos de seguridad (revocaciones,
 *    logout, limpieza) con actor + target + metadata. Útil para responder
 *    "¿quién cerró la sesión del operador X?" sin escarbar en logs de
 *    aplicación.
 *
 * 3) Columnas `replaced_at` + `replaced_by` en `user_sessions` para soportar
 *    grace period en refresh: cuando un refresh rota, la sesión anterior no
 *    se revoca al instante, sino que se marca con estas columnas. El grace
 *    period permite que un retry legítimo (dos requests paralelos que
 *    ganaron el mismo refresh token al mismo tiempo) siga funcionando.
 */
export class SessionExpiresIndexAndAuditLogs1752000002000 implements MigrationInterface {
  name = 'SessionExpiresIndexAndAuditLogs1752000002000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1) Índice parcial en expires_at
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_user_sessions_expires_at"
      ON "user_sessions" ("expires_at")
      WHERE "expires_at" IS NOT NULL
    `);

    // 2) Columnas para grace period en user_sessions (idempotente)
    await queryRunner.query(`
      ALTER TABLE "user_sessions"
      ADD COLUMN IF NOT EXISTS "replaced_at" TIMESTAMP
    `);
    await queryRunner.query(`
      ALTER TABLE "user_sessions"
      ADD COLUMN IF NOT EXISTS "replaced_by" uuid
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_user_sessions_replaced_at"
      ON "user_sessions" ("replaced_at")
      WHERE "replaced_at" IS NOT NULL
    `);

    // 3) Tabla audit_logs
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "audit_logs" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar NOT NULL,
        "actor_user_id" uuid,
        "actor_email" varchar(255),
        "action" varchar(64) NOT NULL,
        "target_user_id" uuid,
        "target_session_id" uuid,
        "metadata" jsonb,
        "ip" varchar(64),
        "user_agent" varchar(255),
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_audit_logs" PRIMARY KEY ("id")
      )
    `);

    // Índices para queries frecuentes
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_audit_logs_tenant_created"
      ON "audit_logs" ("tenant_id", "created_at" DESC)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_audit_logs_actor"
      ON "audit_logs" ("actor_user_id", "created_at" DESC)
      WHERE "actor_user_id" IS NOT NULL
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_audit_logs_action"
      ON "audit_logs" ("action", "created_at" DESC)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_audit_logs_action"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_audit_logs_actor"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_audit_logs_tenant_created"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "audit_logs"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_user_sessions_replaced_at"`);
    await queryRunner.query(`ALTER TABLE "user_sessions" DROP COLUMN IF EXISTS "replaced_by"`);
    await queryRunner.query(`ALTER TABLE "user_sessions" DROP COLUMN IF EXISTS "replaced_at"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_user_sessions_expires_at"`);
  }
}
