export * from '../enums';
export * from '../schemas/calculation.schema';
export * from '../schemas/measurement.schema';
export * from '../schemas/deduction.schema';
export * from '../schemas/bill.schema';

export interface AuditLogEntry {
  id: string;
  tableName: string;
  recordId: string;
  action: 'INSERT' | 'UPDATE' | 'DELETE';
  oldValues: Record<string, unknown> | null;
  newValues: Record<string, unknown> | null;
  userId: string;
  createdAt: string;
}
