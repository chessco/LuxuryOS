import { Body, Controller, Get, Headers, Param, Post, Put, Request, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { LoyaltyAdjustmentDto, UpdateLoyaltyProgramDto } from './dto/loyalty.dto';
import { LoyaltyService } from './loyalty.service';

@Controller('commerce/loyalty')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.TENANT_ADMIN, Role.SYSTEM_ADMIN)
export class LoyaltyController {
  constructor(private readonly loyalty: LoyaltyService) {}
  @Get() getProgram(@Request() req: any) { return this.loyalty.getAdminProgram(req.user); }
  @Put() updateProgram(@Request() req: any, @Body() body: UpdateLoyaltyProgramDto, @Headers('idempotency-key') key?: string) { return this.loyalty.updateProgram(req.user, body, key); }
  @Get('members') members(@Request() req: any) { return this.loyalty.listMembers(req.user); }
  @Post('members/:resellerId/adjustments') adjust(@Request() req: any, @Param('resellerId') resellerId: string, @Body() body: LoyaltyAdjustmentDto, @Headers('idempotency-key') key?: string) { return this.loyalty.adjust(req.user, resellerId, body, key); }
}
