import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Tabla `user_sessions` para revocación real de tokens.
 *
 * Hasta ahora el sistema firmaba JWT sin guardarlos en ningún lado, así que
 * un token emitido no se podía revocar hasta que expirara (access: 15 min,
 * refresh: 7 días). Con esta tabla:
 *  - Cada login/register crea una fila y devuelve el access token con jti=id.
 *  - El JwtStrategy valida la sesión en cada request (existe, no revocada,
 *    no expirada). Falla → 401.
 *  - Endpoints /auth/logout, /auth/sessions y DELETE /auth/sessions/:id
 *    actualizan revoked_at.
 *  - El refresh rota la sesión (revoca la anterior, crea nueva), así un
 *    refresh token filtrado queda invalidado al primer refresh legítimo.
 */
export class UserSessions1752000001000 implements MigrationInterface {
  name = 'UserSessions1752000001000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Idempotente: synchronize puede haber creado la tabla antes de que
    // existiera la migración, así que solo creamos si falta.
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "user_sessions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tenant_id" varchar NOT NULL,
        "user_id" uuid NOT NULL,
        "refresh_token_hash" varchar(64) NOT NULL,
        "user_agent" varchar(255),
        "ip" varchar(64),
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "last_used_at" TIMESTAMP,
        "revoked_at" TIMESTAMP,
        "expires_at" TIMESTAMP NOT NULL,
        CONSTRAINT "PK_user_sessions" PRIMARY KEY ("id")
      )
    `);

    // FK: puede faltar si la tabla la creó synchronize sin FK. Verificamos
    // contra information_schema antes de añadirla para no romper el run.
    const fkExists = await queryRunner.query(`
      SELECT 1 FROM information_schema.table_constraints
      WHERE constraint_name = 'FK_user_sessions_user'
        AND table_name = 'user_sessions'
    `);
    if (fkExists.length === 0) {
      await queryRunner.query(`
        ALTER TABLE "user_sessions"
        ADD CONSTRAINT "FK_user_sessions_user"
        FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
      `);
    }

    // Índices idempotentes
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_user_sessions_user"
      ON "user_sessions" ("user_id", "revoked_at")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_user_sessions_active"
      ON "user_sessions" ("user_id")
      WHERE "revoked_at" IS NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_user_sessions_active"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_user_sessions_user"`);
    await queryRunner.query(`ALTER TABLE "user_sessions" DROP CONSTRAINT IF EXISTS "FK_user_sessions_user"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "user_sessions"`);
  }
}
