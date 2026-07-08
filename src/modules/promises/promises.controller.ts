import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { PromisesService } from './promises.service';
import { CreatePromiseDto } from './dto/create-promise.dto';
import { FulfillPromiseDto } from './dto/fulfill-promise.dto';
import { JwtPayload } from '../auth/strategies/jwt.strategy';

interface AuthRequest extends Express.Request {
  user: JwtPayload & { id: string; tenantId: string };
}

@UseGuards(AuthGuard('jwt'))
@Controller('promises')
export class PromisesController {
  constructor(private readonly service: PromisesService) {}

  @Get()
  findByClient(@Req() req: AuthRequest, @Query('clientId') clientId: string) {
    return this.service.findByClient(clientId, req.user.tenantId);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@Req() req: AuthRequest, @Body() dto: CreatePromiseDto) {
    return this.service.create(dto, req.user.tenantId);
  }

  @Patch(':id/fulfill')
  fulfill(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: FulfillPromiseDto) {
    return this.service.fulfill(id, dto, req.user.tenantId);
  }
}
