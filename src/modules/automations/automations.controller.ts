import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AutomationsService } from './automations.service';
import { CreateAutomationDto } from './dto/create-automation.dto';
import { UpdateAutomationStatusDto } from './dto/update-automation-status.dto';
import { JwtPayload } from '../auth/strategies/jwt.strategy';

interface AuthRequest extends Express.Request {
  user: JwtPayload & { id: string; tenantId: string };
}

@UseGuards(AuthGuard('jwt'))
@Controller('automations')
export class AutomationsController {
  constructor(private readonly service: AutomationsService) {}

  @Get()
  findAll(@Req() req: AuthRequest) {
    return this.service.findAll(req.user.tenantId);
  }

  @Get(':id')
  findOne(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.service.findOne(id, req.user.tenantId);
  }

  @Get(':id/matching-clients')
  matchingClients(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.service.matchingClientsCount(id, req.user.tenantId);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@Req() req: AuthRequest, @Body() dto: CreateAutomationDto) {
    return this.service.create(dto, req.user.tenantId);
  }

  @Patch(':id')
  update(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: Partial<CreateAutomationDto>) {
    return this.service.update(id, dto, req.user.tenantId);
  }

  @Patch(':id/status')
  updateStatus(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: UpdateAutomationStatusDto) {
    return this.service.updateStatus(id, dto, req.user.tenantId);
  }

  @Delete(':id')
  remove(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.service.remove(id, req.user.tenantId);
  }
}
