import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { BoqService, ValidatedBoqItem } from './boq.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ProjectScopeGuard } from '../auth/guards/project-scope.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@epc-billflow/shared';
import { UploadFile } from '../../types/declarations';

@Controller('projects/:projectId/contracts/:contractId/boq')
@UseGuards(JwtAuthGuard, RolesGuard, ProjectScopeGuard)
export class BoqController {
  constructor(private readonly boqService: BoqService) {}

  @Post('import/preview')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.COMPANY_ADMIN, UserRole.PROJECT_MANAGER)
  @UseInterceptors(FileInterceptor('file'))
  async previewBoq(
    @Param('contractId') contractId: string,
    @UploadedFile() file?: UploadFile
  ) {
    if (!file || !file.buffer) {
      throw new BadRequestException('Excel file (.xlsx) is required');
    }
    return this.boqService.previewExcel(contractId, file.buffer);
  }

  @Post('import/commit')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.COMPANY_ADMIN, UserRole.PROJECT_MANAGER)
  async commitBoq(
    @Param('contractId') contractId: string,
    @Body() body: { items: ValidatedBoqItem[] }
  ) {
    return this.boqService.commitExcel(contractId, body.items);
  }

  @Get('cumulative-tracking')
  async getCumulativeTracking(@Param('contractId') contractId: string) {
    return this.boqService.getCumulativeTracking(contractId);
  }
}
