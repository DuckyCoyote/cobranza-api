import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SmsModule } from '../sms/sms.module';
import { SettingsController } from './settings.controller';

@Module({
  imports: [AuthModule, SmsModule],
  controllers: [SettingsController],
})
export class SettingsModule {}
