import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  Headers,
  UseGuards,
} from '@nestjs/common';
import { BillsService, CreateBillDto } from './bills.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@epc-billflow/shared';
import { TokenPayload } from '../auth/auth.service';

@Controller('bills')
@UseGuards(JwtAuthGuard, RolesGuard)
export class BillsController {
  constructor(private readonly billsService: BillsService) {}

  @Post()
  @Roles(UserRole.SITE_ENGINEER, UserRole.PROJECT_MANAGER, UserRole.COMPANY_ADMIN)
  async createDraft(
    @Body() dto: CreateBillDto,
    @CurrentUser() user: TokenPayload
  ) {
    return this.billsService.createDraftBill(dto, user);
  }

  @Get(':id')
  async getBill(@Param('id') id: string) {
    return this.billsService.getBillDetails(id);
  }

  @Post(':id/submit')
  @Roles(UserRole.SITE_ENGINEER, UserRole.PROJECT_MANAGER, UserRole.COMPANY_ADMIN)
  async submitBill(
    @Param('id') billId: string,
    @Headers('idempotency-key') idempotencyKey?: string,
    @CurrentUser() user?: TokenPayload
  ) {
    return this.billsService.submitBill(billId, idempotencyKey, user);
  }
}
