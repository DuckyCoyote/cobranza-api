import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './modules/auth/auth.module';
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
import { ClientsModule } from './modules/clients/clients.module';
import { LoansModule } from './modules/loans/loans.module';
import { CollectionsModule } from './modules/collections/collections.module';
import { WhatsappModule } from './modules/whatsapp/whatsapp.module';
import { MessagingModule } from './modules/messaging/messaging.module';
import { PromisesModule } from './modules/promises/promises.module';
import { TemplatesModule } from './modules/templates/templates.module';
import { AutomationsModule } from './modules/automations/automations.module';
import { CampaignsModule } from './modules/campaigns/campaigns.module';
import { SmsModule } from './modules/sms/sms.module';
import { SettingsModule } from './modules/settings/settings.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { AuditModule } from './modules/audit/audit.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get<string>('DB_HOST', 'localhost'),
        port: config.get<number>('DB_PORT', 5432),
        database: config.get<string>('DB_NAME', 'cobranza_core'),
        username: config.get<string>('DB_USER', 'postgres'),
        password: config.get<string>('DB_PASSWORD', ''),
        entities: [
          User, Tenant, UserSession, AuditLog, Client, Loan, CollectionItem, CollectionHistory, Conversation, Message, PaymentPromise,
          MessageTemplate, Automation, AutomationStep, Campaign, CampaignRecipient, Payment,
        ],
        migrations: [__dirname + '/migrations/*.{ts,js}'],
        migrationsRun: config.get<string>('AUTO_RUN_MIGRATIONS') === 'true',
        synchronize: config.get<string>('NODE_ENV') !== 'production',
        logging: config.get<string>('NODE_ENV') === 'development',
        invalidWhereValuesBehavior: {
          undefined: 'ignore',
          null: 'ignore',
        },
      }),
    }),
    AuthModule,
    AuditModule,
    ClientsModule,
    LoansModule,
    CollectionsModule,
    WhatsappModule,
    MessagingModule,
    PromisesModule,
    TemplatesModule,
    AutomationsModule,
    CampaignsModule,
    SmsModule,
    SettingsModule,
    PaymentsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}

