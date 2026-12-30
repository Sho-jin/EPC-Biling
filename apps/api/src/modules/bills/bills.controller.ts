import {
  Controller,
  Post,
  Patch,
  Get,
  Param,
  Body,
  Query,
  Headers,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { BillsService, CreateBillDto } from './bills.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@epc-billflow/shared';
import { TokenPayload } from '../auth/auth.service';
import { BillScopeGuard } from '../auth/guards/bill-scope.guard';

@Controller('bills')
@UseGuards(JwtAuthGuard, RolesGuard, BillScopeGuard)
export class BillsController {
  constructor(private readonly billsService: BillsService) {}

  @Get()
  async listBills(
    @Query('status') status: string | undefined,
    @CurrentUser() user: TokenPayload
  ) {
    return this.billsService.listBills(status, user);
  }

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

  @Get(':id/revisions')
  async getRevisions(@Param('id') id: string) {
    return this.billsService.getBillRevisions(id);
  }

  @Patch(':id/items/:billItemId')
  @Roles(UserRole.SITE_ENGINEER, UserRole.PROJECT_MANAGER, UserRole.COMPANY_ADMIN)
  async updateBillItemPartRate(
    @Param('id') billId: string,
    @Param('billItemId') billItemId: string,
    @Body('partRatePct') partRatePct: number,
    @CurrentUser() user: TokenPayload
  ) {
    return this.billsService.updateBillItemPartRate(billId, billItemId, partRatePct, user);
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

  @Get(':id/export/excel')
  async exportExcel(@Param('id') id: string, @Res() res: Response) {
    const { buffer, filename } = await this.billsService.exportBillExcel(id);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  }

  @Get(':id/export/pdf')
  async exportPdf(@Param('id') id: string, @Res() res: Response) {
    const { buffer, filename } = await this.billsService.exportBillPdf(id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  }

  @Get(':id/payments')
  async getPayments(@Param('id') id: string) {
    return this.billsService.getBillPayments(id);
  }

  @Post(':id/payments')
  @Roles(UserRole.ACCOUNTS_EXECUTIVE, UserRole.HQ_APPROVER, UserRole.COMPANY_ADMIN, UserRole.MANAGEMENT)
  async recordPayment(
    @Param('id') id: string,
    @Body() body: { amount: number | string; paymentMode?: string; referenceNo?: string; paymentDate?: string; remarks?: string },
    @Headers('idempotency-key') idempotencyKey: string,
    @CurrentUser() user: TokenPayload
  ) {
    return this.billsService.recordPayment(id, body, user, idempotencyKey);
  }

  @Post(':id/payments/:paymentId/reversals')
  @Roles(UserRole.ACCOUNTS_EXECUTIVE, UserRole.HQ_APPROVER, UserRole.COMPANY_ADMIN, UserRole.MANAGEMENT)
  async reversePayment(
    @Param('id') id: string,
    @Param('paymentId') paymentId: string,
    @Body() body: { amount: number | string; reason: string },
    @Headers('idempotency-key') idempotencyKey: string,
    @CurrentUser() user: TokenPayload
  ) {
    return this.billsService.reversePayment(id, paymentId, body, user, idempotencyKey);
  }
}
