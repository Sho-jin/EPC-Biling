import { z } from 'zod';
import { MeasurementSign } from '../enums';

export const MeasurementRowSchema = z.object({
  id: z.string().uuid().optional(),
  billItemId: z.string().uuid(),
  sign: z.nativeEnum(MeasurementSign).default(MeasurementSign.ADD),
  description: z.string().max(500).optional().nullable(),
  chainageOrLocation: z.string().max(120).optional().nullable(),
  numberUnits: z.number().default(1),
  length: z.number().nullable().optional(),
  width: z.number().nullable().optional(),
  heightOrDepth: z.number().nullable().optional(),
  calculatedQty: z.number(),
  formulaTemplate: z.string().max(60).optional().nullable(),
  rowVersion: z.number().int().min(1).default(1),
});

export type MeasurementRow = z.infer<typeof MeasurementRowSchema>;

export const CreateMeasurementDtoSchema = MeasurementRowSchema.omit({
  id: true,
  calculatedQty: true,
  rowVersion: true,
});

export type CreateMeasurementDto = z.infer<typeof CreateMeasurementDtoSchema>;

export const UpdateMeasurementDtoSchema = MeasurementRowSchema.partial().extend({
  rowVersion: z.number().int().min(1),
});

export type UpdateMeasurementDto = z.infer<typeof UpdateMeasurementDtoSchema>;
