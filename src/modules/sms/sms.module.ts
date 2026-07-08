import { Module } from '@nestjs/common';
import { SmsProviderService } from './sms-provider.service';

@Module({
  providers: [SmsProviderService],
  exports: [SmsProviderService],
})
export class SmsModule {}
