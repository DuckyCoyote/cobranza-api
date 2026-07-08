import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Refuerza el guard BroadcastThrottleGuard:
 *   1) Añade user_id a collection_histories (nullable → respeta historial viejo).
 *   2) Crea índice compuesto (tenant_id, action, created_at) para que el WHERE
 *      de fallback "último envío del tenant" sea un index scan.
 *   3) Crea índice (user_id, action, created_at) parcial (solo filas con
 *      user_id) para que el nuevo WHERE por usuario sea un index scan.
 *   4) Hace nullable el campo temporalmente en la entity, pero después del
 *      primer run las nuevas inserciones lo rellenan siempre (no-null lógico
 *      a nivel aplicación).
 */
export class CollectionHistoryIndexes1752000000000 implements MigrationInterface {
  name = 'CollectionHistoryIndexes1752000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1) Columna
    await queryRunner.query(`ALTER TABLE "collection_histories" ADD COLUMN IF NOT EXISTS "user_id" varchar`);

    // 2) Índice por tenant (defensa en profundidad: aunque el guard ahora
    //    limita por user, poder consultar "último envío del tenant" sigue
    //    siendo útil para reportes y soporte).
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_collection_history_tenant_action_created"
      ON "collection_histories" ("tenant_id", "action", "created_at" DESC)
    `);

    // 3) Índice por usuario (es el que usa el BroadcastThrottleGuard).
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_collection_history_user_action_created"
      ON "collection_histories" ("user_id", "action", "created_at" DESC)
      WHERE "user_id" IS NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_collection_history_user_action_created"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_collection_history_tenant_action_created"`);
    await queryRunner.query(`ALTER TABLE "collection_histories" DROP COLUMN IF EXISTS "user_id"`);
  }
}
