import { z } from 'zod';
import { DeductionEntryCategory, DeductionBaseSource, DeductionCalcMethod } from '../enums';

export const DeductionRuleSchema = z.object({
  id: z.string().uuid().optional(),
  contractId: z.string().uuid(),
  ruleCode: z.string().max(40),
  label: z.string().max(120),
  entryCategory: z.nativeEnum(DeductionEntryCategory),
  baseSource: z.nativeEnum(DeductionBaseSource),
  calcMethod: z.nativeEnum(DeductionCalcMethod),
  rateOrAmount: z.number(),
  maxCapPct: z.number().min(0).max(100).nullable().optional(),
  maxCapAmount: z.number().min(0).nullable().optional(),
  executionOrder: z.number().int(),
  effectiveFrom: z.string(), // ISO Date string
  effectiveTo: z.string().nullable().optional(),
  isActive: z.boolean().default(true),
});

export type DeductionRule = z.infer<typeof DeductionRuleSchema>;
