import {
  Body,
  Controller,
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
import { CollectionsService } from './collections.service';
import { ContactActionDto } from './dto/contact-action.dto';
import { UpdateStatusDto } from './dto/update-status.dto';
import type { CollectionPriority } from './collection-item.entity';
import { JwtPayload } from '../auth/strategies/jwt.strategy';
import { BroadcastThrottleGuard } from '../../common/guards/broadcast-throttle.guard';

interface AuthRequest extends Express.Request {
  user: JwtPayload & { id: string; tenantId: string };
}

@UseGuards(AuthGuard('jwt'))
@Controller('collections')
export class CollectionsController {
  constructor(private readonly service: CollectionsService) {}

  @Get()
  findAll(@Req() req: AuthRequest) {
    return this.service.findAll(req.user.tenantId);
  }

  @Get(':id')
  findOne(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.service.findOne(id, req.user.tenantId);
  }

  @Post(':id/contact')
  @HttpCode(HttpStatus.OK)
  registerContact(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() dto: ContactActionDto,
  ) {
    return this.service.registerContact(id, dto, req.user.tenantId, req.user.id);
  }

  @Patch(':id/status')
  updateStatus(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() dto: UpdateStatusDto,
  ) {
    return this.service.updateStatus(id, dto, req.user.tenantId, req.user.id);
  }

  @Post('automate/:priority')
  @UseGuards(BroadcastThrottleGuard)
  @HttpCode(HttpStatus.OK)
  automateQueue(
    @Req() req: AuthRequest,
    @Param('priority') priority: CollectionPriority,
  ) {
    return this.service.automateQueue(priority, req.user.tenantId, req.user.id);
  }
}
