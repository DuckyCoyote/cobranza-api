import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { SmsProviderService } from '../sms/sms-provider.service';
import { TestSmsDto } from './dto/test-sms.dto';
import { JwtPayload } from '../auth/strategies/jwt.strategy';

interface AuthRequest extends Express.Request {
  user: JwtPayload & { id: string; tenantId: string };
}

@UseGuards(AuthGuard('jwt'))
@Controller('settings')
export class SettingsController {
  constructor(private readonly sms: SmsProviderService) {}

  @Get('sms')
  getSmsConfig() {
    return this.sms.getConfigStatus();
  }

  @Post('sms/test')
  @HttpCode(HttpStatus.OK)
  testSms(@Req() req: AuthRequest, @Body() dto: TestSmsDto) {
    return this.sms.testSend(dto.to);
  }
}
