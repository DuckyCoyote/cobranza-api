import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { Loan } from '../loans/loan.entity';
import { Client } from '../clients/client.entity';
import { WhatsappModule } from '../whatsapp/whatsapp.module';
import { PromisesModule } from '../promises/promises.module';
import { CollectionItem } from './collection-item.entity';
import { CollectionHistory } from './collection-history.entity';
import { CollectionsService } from './collections.service';
import { CollectionsController } from './collections.controller';
import { BroadcastThrottleGuard } from '../../common/guards/broadcast-throttle.guard';

@Module({
  imports: [TypeOrmModule.forFeature([CollectionItem, CollectionHistory, Loan, Client]), AuthModule, WhatsappModule, PromisesModule],
  controllers: [CollectionsController],
  providers: [CollectionsService, BroadcastThrottleGuard],
  exports: [CollectionsService],
})
export class CollectionsModule {}
