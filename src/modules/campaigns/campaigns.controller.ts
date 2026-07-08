import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CampaignsService } from './campaigns.service';
import { CreateCampaignDto } from './dto/create-campaign.dto';
import { PreviewCampaignDto } from './dto/preview-campaign.dto';
import { TestSendDto } from './dto/test-send.dto';
import { JwtPayload } from '../auth/strategies/jwt.strategy';

interface AuthRequest extends Express.Request {
  user: JwtPayload & { id: string; tenantId: string };
}

@UseGuards(AuthGuard('jwt'))
@Controller('campaigns')
export class CampaignsController {
  constructor(private readonly service: CampaignsService) {}

  @Get()
  findAll(@Req() req: AuthRequest) {
    return this.service.findAll(req.user.tenantId);
  }

  @Get(':id')
  findOne(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.service.findOne(id, req.user.tenantId);
  }

  @Post('preview')
  @HttpCode(HttpStatus.OK)
  preview(@Req() req: AuthRequest, @Body() dto: PreviewCampaignDto) {
    return this.service.preview(dto, req.user.tenantId);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@Req() req: AuthRequest, @Body() dto: CreateCampaignDto) {
    return this.service.create(dto, req.user.tenantId);
  }

  @Post(':id/test-send')
  @HttpCode(HttpStatus.OK)
  testSend(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: TestSendDto) {
    return this.service.testSend(id, dto, req.user.tenantId);
  }

  @Post(':id/start')
  @HttpCode(HttpStatus.OK)
  start(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.service.start(id, req.user.tenantId);
  }

  @Post(':id/pause')
  @HttpCode(HttpStatus.OK)
  pause(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.service.pause(id, req.user.tenantId);
  }

  @Post(':id/resume')
  @HttpCode(HttpStatus.OK)
  resume(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.service.start(id, req.user.tenantId);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  cancel(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.service.cancel(id, req.user.tenantId);
  }
}
