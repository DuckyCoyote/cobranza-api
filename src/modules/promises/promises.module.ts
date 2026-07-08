import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { Client } from '../clients/client.entity';
import { PaymentPromise } from './payment-promise.entity';
import { PromisesService } from './promises.service';
import { PromisesController } from './promises.controller';

@Module({
  imports: [TypeOrmModule.forFeature([PaymentPromise, Client]), AuthModule],
  controllers: [PromisesController],
  providers: [PromisesService],
  exports: [PromisesService],
})
export class PromisesModule {}
