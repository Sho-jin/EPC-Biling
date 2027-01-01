import { z } from 'zod';
import { DeductionEntryCategory, DeductionBaseSource, DeductionCalcMethod } from '../enums';

export const BoqItemCalculationInputSchema = z.object({
  id: z.string().uuid().optional(),
  itemNo: z.string().min(1).max(100),
  description: z.string().max(2000).optional(),
  unit: z.string().min(1).max(50),
  contractRate: z.number().finite().positive(),
  partRatePct: z.number().finite().min(0).max(100).optional().default(100),
  measurementsTotalQty: z.number().finite(),
  previousCumulativeQty: z.number().finite().min(0).optional().default(0),
});
export type BoqItemCalculationInput = z.input<typeof BoqItemCalculationInputSchema>;

export const DeductionRuleInputSchema = z.object({
  id: z.string().uuid().optional(),
  ruleCode: z.string().min(1).max(100),
  label: z.string().min(1).max(500),
  entryCategory: z.nativeEnum(DeductionEntryCategory),
  baseSource: z.nativeEnum(DeductionBaseSource),
  calcMethod: z.nativeEnum(DeductionCalcMethod),
  rateOrAmount: z.number().finite(),
  maxCapPct: z.number().finite().nullable().optional(),
  maxCapAmount: z.number().finite().nullable().optional(),
  cumulativePreviousDeduction: z.number().finite().min(0).optional().default(0),
  executionOrder: z.number().int(),
  isActive: z.boolean().optional().default(true),
});
export type DeductionRuleInput = z.input<typeof DeductionRuleInputSchema>;

export const CalculationRequestSchema = z.object({
  billId: z.string().uuid().optional(),
  billType: z.string().min(1).max(100),
  items: z.array(BoqItemCalculationInputSchema).min(1).max(5000),
  deductionRules: z.array(DeductionRuleInputSchema).max(500),
  approvedExtraItemsAmount: z.number().finite().optional().default(0),
  preTaxAdjustmentsAmount: z.number().finite().optional().default(0),
});
export type CalculationRequest = z.input<typeof CalculationRequestSchema>;

export const CalculatedItemOutputSchema = z.object({
  boqItemId: z.string().optional(), itemNo: z.string(), unit: z.string(),
  contractRate: z.string(), partRatePct: z.string(), certifiedRate: z.string(),
  currentQty: z.string(), previousQty: z.string(), cumulativeQty: z.string(), currentAmount: z.string(),
});
export type CalculatedItemOutput = z.infer<typeof CalculatedItemOutputSchema>;

export const CalculatedDeductionLineSchema = z.object({
  ruleCode: z.string(), label: z.string(),
  category: z.nativeEnum(DeductionEntryCategory), baseSource: z.nativeEnum(DeductionBaseSource),
  baseAmount: z.string(), rateOrAmount: z.string(), calculatedAmount: z.string(),
  appliedAmount: z.string(), capped: z.boolean(), capAmount: z.string().nullable().optional(),
});
export type CalculatedDeductionLine = z.infer<typeof CalculatedDeductionLineSchema>;

export const CalculationResultSchema = z.object({
  items: z.array(CalculatedItemOutputSchema),
  workValuePreGst: z.string(), outputGstAmount: z.string(), gstPercentage: z.string(),
  grossBillAmount: z.string(), stage6StatutoryDeductions: z.array(CalculatedDeductionLineSchema),
  totalStage6Deductions: z.string(), stage7Recoveries: z.array(CalculatedDeductionLineSchema),
  totalStage7Recoveries: z.string(), totalDeductions: z.string(), netPayableAmount: z.string(),
});
export type CalculationResult = z.infer<typeof CalculationResultSchema>;
