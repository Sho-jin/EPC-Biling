import { Body, Controller, Post, UseGuards, UsePipes } from '@nestjs/common';
import { CalculationsService } from './calculations.service';
import { CalculationRequest, CalculationRequestSchema, CalculationResult } from '@epc-billflow/shared';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';

@Controller('calculations')
@UseGuards(JwtAuthGuard)
export class CalculationsController {
  constructor(private readonly calculationsService: CalculationsService) {}
  @Post('preview')
  @UsePipes(new ZodValidationPipe(CalculationRequestSchema))
  calculatePreview(@Body() request: CalculationRequest): CalculationResult {
    return this.calculationsService.calculateBill(request);
  }
}
