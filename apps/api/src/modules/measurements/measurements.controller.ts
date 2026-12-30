import {
  Controller,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  MeasurementsService,
  CreateMeasurementDto,
  UpdateMeasurementDto,
} from './measurements.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '@epc-billflow/shared';
import { TokenPayload } from '../auth/auth.service';

@Controller('bill-items/:billItemId/measurements')
@UseGuards(JwtAuthGuard, RolesGuard)
export class MeasurementsController {
  constructor(private readonly measurementsService: MeasurementsService) {}

  @Post()
  @Roles(UserRole.SITE_SUPERVISOR, UserRole.SITE_ENGINEER, UserRole.PROJECT_MANAGER)
  async createMeasurement(
    @Param('billItemId') billItemId: string,
    @Body() dto: CreateMeasurementDto,
    @CurrentUser() user: TokenPayload
  ) {
    return this.measurementsService.createMeasurement(billItemId, dto, user);
  }

  @Patch(':id')
  @Roles(UserRole.SITE_SUPERVISOR, UserRole.SITE_ENGINEER, UserRole.PROJECT_MANAGER)
  async updateMeasurement(
    @Param('id') id: string,
    @Body() dto: UpdateMeasurementDto,
    @CurrentUser() user: TokenPayload
  ) {
    return this.measurementsService.updateMeasurement(id, dto, user);
  }

  @Delete(':id')
  @Roles(UserRole.SITE_SUPERVISOR, UserRole.SITE_ENGINEER, UserRole.PROJECT_MANAGER)
  async deleteMeasurement(
    @Param('id') id: string,
    @Query('rowVersion') rowVersion: string,
    @CurrentUser() user: TokenPayload
  ) {
    return this.measurementsService.deleteMeasurement(id, Number(rowVersion), user);
  }
}
