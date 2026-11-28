import { z } from 'zod';
import { BillStatus, BillType, ReviewCommentTargetType, ReviewCommentStatus } from '../enums';

export const BillHeaderSchema = z.object({
  id: z.string().uuid().optional(),
  projectId: z.string().uuid(),
  contractId: z.string().uuid(),
  billType: z.nativeEnum(BillType),
  billNumber: z.string().max(50),
  status: z.nativeEnum(BillStatus).default(BillStatus.DRAFT),
  billingPeriodStart: z.string(),
  billingPeriodEnd: z.string(),
  billDate: z.string(),
  currentRevisionId: z.string().uuid().nullable().optional(),
  createdBy: z.string().uuid(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});

export type BillHeader = z.infer<typeof BillHeaderSchema>;

export const ReviewCommentSchema = z.object({
  id: z.string().uuid().optional(),
  billRevisionId: z.string().uuid(),
  targetType: z.nativeEnum(ReviewCommentTargetType),
  targetId: z.string().uuid().nullable().optional(),
  authorId: z.string().uuid(),
  comment: z.string().min(1).max(2000),
  status: z.nativeEnum(ReviewCommentStatus).default(ReviewCommentStatus.OPEN),
  createdAt: z.string().optional(),
});

export type ReviewComment = z.infer<typeof ReviewCommentSchema>;
