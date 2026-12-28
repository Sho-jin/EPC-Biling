import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  UseGuards,
} from '@nestjs/common';
import { ApprovalsService, CreateReviewCommentDto } from './approvals.service';
import { RevisionsService } from '../revisions/revisions.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@epc-billflow/shared';
import { TokenPayload } from '../auth/auth.service';

@Controller('approvals')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ApprovalsController {
  constructor(
    private readonly approvalsService: ApprovalsService,
    private readonly revisionsService: RevisionsService
  ) {}

  @Get('queue')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.ACCOUNTS_EXECUTIVE, UserRole.HQ_APPROVER, UserRole.COMPANY_ADMIN)
  async getQueue(@CurrentUser() user: TokenPayload) {
    return this.approvalsService.getApprovalQueue(user);
  }

  @Get(':revId/comments')
  async getComments(@Param('revId') revId: string, @CurrentUser() user: TokenPayload) {
    return this.approvalsService.getComments(revId, user);
  }

  @Post(':revId/comments')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.ACCOUNTS_EXECUTIVE, UserRole.HQ_APPROVER, UserRole.PROJECT_MANAGER)
  async addComment(
    @Param('revId') revId: string,
    @Body() dto: CreateReviewCommentDto,
    @CurrentUser() user: TokenPayload
  ) {
    return this.approvalsService.addComment(revId, dto, user);
  }

  @Post(':revId/approve')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HQ_APPROVER, UserRole.COMPANY_ADMIN)
  async approve(
    @Param('revId') revId: string,
    @CurrentUser() user: TokenPayload
  ) {
    return this.approvalsService.approveBill(revId, user);
  }

  @Post(':revId/return')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.ACCOUNTS_EXECUTIVE, UserRole.HQ_APPROVER, UserRole.COMPANY_ADMIN)
  async returnBill(
    @Param('revId') revId: string,
    @Body('returnNote') returnNote: string,
    @CurrentUser() user: TokenPayload
  ) {
    return this.approvalsService.returnBill(revId, returnNote, user);
  }

  @Post(':revId/reject')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HQ_APPROVER, UserRole.COMPANY_ADMIN)
  async rejectBill(
    @Param('revId') revId: string,
    @Body('reason') reason: string,
    @CurrentUser() user: TokenPayload
  ) {
    return this.approvalsService.rejectBill(revId, reason, user);
  }

  @Get(':revIdA/diff/:revIdB')
  async diffRevisions(
    @Param('revIdA') revIdA: string,
    @Param('revIdB') revIdB: string,
    @CurrentUser() user: TokenPayload
  ) {
    await this.approvalsService.assertRevisionAccess(revIdA, user);
    await this.approvalsService.assertRevisionAccess(revIdB, user);
    return this.revisionsService.diffRevisions(revIdA, revIdB);
  }
}
