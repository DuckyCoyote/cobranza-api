import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { ConfigService } from '@nestjs/config';

import { User } from './modules/users/user.entity';
import { Tenant } from './modules/tenants/tenant.entity';
import { UserSession } from './modules/auth/user-session.entity';
import { AuditLog } from './modules/audit/audit-log.entity';
import { Client } from './modules/clients/client.entity';
import { Loan } from './modules/loans/loan.entity';
import { CollectionItem } from './modules/collections/collection-item.entity';
import { CollectionHistory } from './modules/collections/collection-history.entity';
import { Conversation } from './modules/whatsapp/conversation.entity';
import { Message } from './modules/whatsapp/message.entity';
import { PaymentPromise } from './modules/promises/payment-promise.entity';
import { MessageTemplate } from './modules/templates/message-template.entity';
import { Automation } from './modules/automations/automation.entity';
import { AutomationStep } from './modules/automations/automation-step.entity';
import { Campaign } from './modules/campaigns/campaign.entity';
import { CampaignRecipient } from './modules/campaigns/campaign-recipient.entity';
import { Payment } from './modules/payments/payment.entity';

/**
 * DataSource usado por la CLI de TypeORM (`npm run migration:run`,
 * `migration:revert`, `migration:generate`). Mantiene la misma lista de
 * entidades que TypeOrmModule.forRootAsync en app.module.ts, y los .env se
 * leen con dotenv para no depender de que NestJS haya cargado ConfigModule.
 */
const config = new ConfigService();

export const AppDataSource = new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST ?? config.get<string>('DB_HOST', 'localhost'),
  port: Number(process.env.DB_PORT ?? config.get<number>('DB_PORT', 5432)),
  database: process.env.DB_NAME ?? config.get<string>('DB_NAME', 'cobranza_core'),
  username: process.env.DB_USER ?? config.get<string>('DB_USER', 'postgres'),
  password: process.env.DB_PASSWORD ?? config.get<string>('DB_PASSWORD', ''),
  entities: [
    User, Tenant, UserSession, AuditLog, Client, Loan, CollectionItem, CollectionHistory,
    Conversation, Message, PaymentPromise, MessageTemplate, Automation,
    AutomationStep, Campaign, CampaignRecipient, Payment,
  ],
  migrations: [__dirname + '/migrations/*.{ts,js}'],
  synchronize: false, // la CLI nunca sincroniza; usamos migraciones explícitas
  logging: ['error', 'warn', 'migration'],
});
