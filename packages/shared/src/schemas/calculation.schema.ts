import { z } from 'zod';
import { DeductionEntryCategory, DeductionBaseSource, DeductionCalcMethod } from '../enums';

export const BoqItemCalculationInputSchema = z.object({
  id: z.string().uuid().optional(),
  itemNo: z.string().min(1),
  description: z.string().optional(),
  unit: z.string().min(1),
  contractRate: z.number().positive(),
  partRatePct: z.number().min(0).max(100).optional().default(100),
  measurementsTotalQty: z.number(),
  previousCumulativeQty: z.number().min(0).optional().default(0),
});

export type BoqItemCalculationInput = z.input<typeof BoqItemCalculationInputSchema>;

export const DeductionRuleInputSchema = z.object({
  id: z.string().uuid().optional(),
  ruleCode: z.string().min(1),
  label: z.string().min(1),
  entryCategory: z.nativeEnum(DeductionEntryCategory),
  baseSource: z.nativeEnum(DeductionBaseSource),
  calcMethod: z.nativeEnum(DeductionCalcMethod),
  rateOrAmount: z.number(),
  maxCapPct: z.number().nullable().optional(),
  maxCapAmount: z.number().nullable().optional(),
  cumulativePreviousDeduction: z.number().min(0).optional().default(0),
  executionOrder: z.number().int(),
  isActive: z.boolean().optional().default(true),
});

export type DeductionRuleInput = z.input<typeof DeductionRuleInputSchema>;

export const CalculationRequestSchema = z.object({
  billId: z.string().uuid().optional(),
  billType: z.string(),
  items: z.array(BoqItemCalculationInputSchema),
  deductionRules: z.array(DeductionRuleInputSchema),
  approvedExtraItemsAmount: z.number().optional().default(0),
  preTaxAdjustmentsAmount: z.number().optional().default(0),
});

export type CalculationRequest = z.input<typeof CalculationRequestSchema>;

export const CalculatedItemOutputSchema = z.object({
  boqItemId: z.string().optional(),
  itemNo: z.string(),
  unit: z.string(),
  contractRate: z.string(), // Exact decimal string
  partRatePct: z.string(),
  certifiedRate: z.string(),
  currentQty: z.string(),
  previousQty: z.string(),
  cumulativeQty: z.string(),
  currentAmount: z.string(),
});

export type CalculatedItemOutput = z.infer<typeof CalculatedItemOutputSchema>;

export const CalculatedDeductionLineSchema = z.object({
  ruleCode: z.string(),
  label: z.string(),
  category: z.nativeEnum(DeductionEntryCategory),
  baseSource: z.nativeEnum(DeductionBaseSource),
  baseAmount: z.string(),
  rateOrAmount: z.string(),
  calculatedAmount: z.string(),
  appliedAmount: z.string(),
  capped: z.boolean(),
  capAmount: z.string().nullable().optional(),
});

export type CalculatedDeductionLine = z.infer<typeof CalculatedDeductionLineSchema>;

export const CalculationResultSchema = z.object({
  items: z.array(CalculatedItemOutputSchema),
  workValuePreGst: z.string(), // Stage 3: Wcurr
  outputGstAmount: z.string(), // Stage 4: Output Works Contract GST
  gstPercentage: z.string(),
  grossBillAmount: z.string(), // Stage 5: Gpost = Wcurr + GST
  stage6StatutoryDeductions: z.array(CalculatedDeductionLineSchema), // IT-TDS, GST-TDS, Cess
  totalStage6Deductions: z.string(),
  stage7Recoveries: z.array(CalculatedDeductionLineSchema), // Retention/SD, Advance, Penalties
  totalStage7Recoveries: z.string(),
  totalDeductions: z.string(), // Stage 6 + 7
  netPayableAmount: z.string(), // Stage 8: Gpost - Total Deductions
});

export type CalculationResult = z.infer<typeof CalculationResultSchema>;
