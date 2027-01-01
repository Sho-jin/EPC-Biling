import {
  pgTable,
  uuid,
  varchar,
  text,
  numeric,
  integer,
  smallint,
  boolean,
  date,
  timestamp,
  jsonb,
  primaryKey,
  unique,
  uniqueIndex,
  index,
  check,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

// 1. Companies
export const companies = pgTable('companies', {
  id: uuid('id').primaryKey().defaultRandom(),
  code: varchar('code', { length: 50 }).notNull().unique(),
  name: varchar('name', { length: 255 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// 2. Roles
export const roles = pgTable('roles', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 50 }).notNull().unique(),
  description: text('description'),
});

// 3. Users
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  roleId: uuid('role_id').notNull().references(() => roles.id),
  fullName: varchar('full_name', { length: 150 }).notNull(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  mobile: varchar('mobile', { length: 20 }),
  passwordHash: varchar('password_hash', { length: 255 }).notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// 4. Projects
export const projects = pgTable('projects', {
  id: uuid('id').primaryKey().defaultRandom(),
  companyId: uuid('company_id').notNull().references(() => companies.id),
  projectCode: varchar('project_code', { length: 50 }).notNull().unique(),
  name: varchar('name', { length: 255 }).notNull(),
  clientDepartment: varchar('client_department', { length: 255 }).notNull(),
  workOrderNo: varchar('work_order_no', { length: 100 }),
  location: varchar('location', { length: 255 }),
  contractValue: numeric('contract_value', { precision: 18, scale: 2 }).notNull().default('0'),
  status: varchar('status', { length: 30 }).notNull().default('ACTIVE'),
  startDate: date('start_date'),
  endDate: date('end_date'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// 4b. Project Users (Scoping table for RBAC project-assignment checks)
export const projectUsers = pgTable(
  'project_users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    projectId: uuid('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    role: varchar('role', { length: 50 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('project_users_project_user_unique').on(table.projectId, table.userId),
  ]
);

// 5. Contracts
export const contracts = pgTable('contracts', {
  id: uuid('id').primaryKey().defaultRandom(),
  projectId: uuid('project_id').notNull().references(() => projects.id),
  contractNo: varchar('contract_no', { length: 100 }).notNull(),
  title: varchar('title', { length: 255 }).notNull(),
  contractValue: numeric('contract_value', { precision: 18, scale: 2 }).notNull().default('0'),
  agreementDate: date('agreement_date'),
  retentionCapPct: numeric('retention_cap_pct', { precision: 7, scale: 4 }).default('5.0000'),
  retentionCapAmount: numeric('retention_cap_amount', { precision: 18, scale: 2 }),
  outputGstPct: numeric('output_gst_pct', { precision: 7, scale: 4 }).notNull().default('12.0000'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// 6. BOQ Items
export const boqItems = pgTable('boq_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  contractId: uuid('contract_id').notNull().references(() => contracts.id),
  itemNo: varchar('item_no', { length: 50 }).notNull(),
  description: text('description').notNull(),
  category: varchar('category', { length: 100 }),
  unit: varchar('unit', { length: 30 }).notNull(),
  contractQty: numeric('contract_qty', { precision: 18, scale: 4 }).notNull().default('0'),
  rate: numeric('rate', { precision: 18, scale: 4 }).notNull().default('0'),
  amount: numeric('amount', { precision: 18, scale: 2 }).notNull().default('0'),
  version: integer('version').notNull().default(1),
  isExtraItem: boolean('is_extra_item').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// 7. Bill Sequences (Composite-keyed lock counter)
export const billSequences = pgTable(
  'bill_sequences',
  {
    projectId: uuid('project_id').notNull().references(() => projects.id),
    contractId: uuid('contract_id').notNull().references(() => contracts.id),
    billType: varchar('bill_type', { length: 30 }).notNull(),
    lastNumber: integer('last_number').notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.contractId, table.billType] }),
  ]
);

// 8. Deduction Rules (Ordered Indian EPC tax, deduction & recovery rules)
export const deductionRules = pgTable(
  'deduction_rules',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    contractId: uuid('contract_id').notNull().references(() => contracts.id),
    ruleCode: varchar('rule_code', { length: 40 }).notNull(),
    label: varchar('label', { length: 120 }).notNull(),
    entryCategory: varchar('entry_category', { length: 20 }).notNull(),
    baseSource: varchar('base_source', { length: 30 }).notNull(),
    calcMethod: varchar('calc_method', { length: 20 }).notNull(),
    rateOrAmount: numeric('rate_or_amount', { precision: 18, scale: 4 }).notNull(),
    maxCapPct: numeric('max_cap_pct', { precision: 7, scale: 4 }),
    maxCapAmount: numeric('max_cap_amount', { precision: 18, scale: 2 }),
    executionOrder: integer('execution_order').notNull(),
    effectiveFrom: date('effective_from').notNull(),
    effectiveTo: date('effective_to'),
    isActive: boolean('is_active').notNull().default(true),
  },
  (table) => [
    check(
      'entry_category_check',
      sql`${table.entryCategory} IN ('ADDITION', 'DEDUCTION', 'RECOVERY')`
    ),
    check(
      'base_source_check',
      sql`${table.baseSource} IN ('WORK_VALUE', 'PRE_GST_GROSS', 'POST_GST_GROSS', 'FIXED')`
    ),
    check(
      'calc_method_check',
      sql`${table.calcMethod} IN ('PERCENTAGE', 'FIXED', 'FORMULA')`
    ),
  ]
);

// 9. Bills Header
export const bills = pgTable('bills', {
  id: uuid('id').primaryKey().defaultRandom(),
  projectId: uuid('project_id').notNull().references(() => projects.id),
  contractId: uuid('contract_id').notNull().references(() => contracts.id),
  billType: varchar('bill_type', { length: 30 }).notNull(),
  billNumber: varchar('bill_number', { length: 50 }).notNull(),
  status: varchar('status', { length: 40 }).notNull().default('DRAFT'),
  // Exact workflow state to restore when all payments are reversed. Null for legacy payments.
  paymentOriginStatus: varchar('payment_origin_status', { length: 40 }),
  billingPeriodStart: date('billing_period_start').notNull(),
  billingPeriodEnd: date('billing_period_end').notNull(),
  billDate: date('bill_date').notNull(),
  currentRevisionId: uuid('current_revision_id'),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// 10. Bill Revisions
export const billRevisions = pgTable('bill_revisions', {
  id: uuid('id').primaryKey().defaultRandom(),
  billId: uuid('bill_id').notNull().references(() => bills.id),
  revisionNumber: integer('revision_number').notNull().default(0),
  calculationSnapshot: jsonb('calculation_snapshot'),
  correctionNote: text('correction_note'),
  status: varchar('status', { length: 40 }).notNull().default('DRAFT'),
  submittedBy: uuid('submitted_by').references(() => users.id),
  submittedAt: timestamp('submitted_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// 11. Bill Items (Revision-scoped BOQ item snapshots with part-rate certification)
export const billItems = pgTable(
  'bill_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    billRevisionId: uuid('bill_revision_id').notNull().references(() => billRevisions.id),
    boqItemId: uuid('boq_item_id').notNull().references(() => boqItems.id),
    snapshotItemNo: varchar('snapshot_item_no', { length: 50 }).notNull(),
    snapshotDesc: text('snapshot_desc').notNull(),
    snapshotUnit: varchar('snapshot_unit', { length: 30 }).notNull(),
    contractRate: numeric('contract_rate', { precision: 18, scale: 4 }).notNull(),
    partRatePct: numeric('part_rate_pct', { precision: 7, scale: 4 }).notNull().default('100.0000'),
    certifiedRate: numeric('certified_rate', { precision: 18, scale: 4 }).notNull(),
    previousQty: numeric('previous_qty', { precision: 18, scale: 4 }).notNull().default('0'),
    currentQty: numeric('current_qty', { precision: 18, scale: 4 }).notNull().default('0'),
    cumulativeQty: numeric('cumulative_qty', { precision: 18, scale: 4 }).notNull().default('0'),
    currentAmount: numeric('current_amount', { precision: 18, scale: 2 }).notNull().default('0'),
  },
  (table) => [
    unique('bill_items_revision_boq_unique').on(table.billRevisionId, table.boqItemId),
  ]
);

// 12. Measurements (MB rows with Add/Deduct sign & optimistic locking)
export const measurements = pgTable(
  'measurements',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    billItemId: uuid('bill_item_id').notNull().references(() => billItems.id, { onDelete: 'cascade' }),
    sign: smallint('sign').notNull().default(1),
    description: text('description'),
    chainageOrLocation: varchar('chainage_or_location', { length: 120 }),
    numberUnits: numeric('number_units', { precision: 12, scale: 4 }).notNull().default('1'),
    length: numeric('length', { precision: 12, scale: 4 }),
    width: numeric('width', { precision: 12, scale: 4 }),
    heightOrDepth: numeric('height_or_depth', { precision: 12, scale: 4 }),
    calculatedQty: numeric('calculated_qty', { precision: 18, scale: 4 }).notNull(),
    formulaTemplate: varchar('formula_template', { length: 60 }),
    rowVersion: integer('row_version').notNull().default(1),
    createdBy: uuid('created_by').notNull().references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('measurement_sign_check', sql`${table.sign} IN (1, -1)`),
  ]
);

// 13. Review Comments (Polymorphic granular review comments)
export const reviewComments = pgTable(
  'review_comments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    billRevisionId: uuid('bill_revision_id').notNull().references(() => billRevisions.id),
    targetType: varchar('target_type', { length: 30 }).notNull(),
    targetId: uuid('target_id'),
    authorId: uuid('author_id').notNull().references(() => users.id),
    comment: text('comment').notNull(),
    status: varchar('status', { length: 20 }).notNull().default('OPEN'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'target_type_check',
      sql`${table.targetType} IN ('BILL', 'BOQ_ITEM', 'MEASUREMENT', 'DOCUMENT')`
    ),
    check(
      'comment_status_check',
      sql`${table.status} IN ('OPEN', 'RESOLVED')`
    ),
  ]
);

// 14. Documents (MinIO Object Storage references & validation status)
export const documents = pgTable('documents', {
  id: uuid('id').primaryKey().defaultRandom(),
  billId: uuid('bill_id').notNull().references(() => bills.id, { onDelete: 'cascade' }),
  billRevisionId: uuid('bill_revision_id').references(() => billRevisions.id, { onDelete: 'cascade' }),
  documentType: varchar('document_type', { length: 50 }).notNull(),
  fileName: varchar('file_name', { length: 255 }).notNull(),
  fileSize: integer('file_size').notNull(),
  mimeType: varchar('mime_type', { length: 100 }).notNull(),
  storageKey: varchar('storage_key', { length: 500 }).notNull(),
  verificationStatus: varchar('verification_status', { length: 40 }).notNull().default('PENDING'),
  uploadedBy: uuid('uploaded_by').notNull().references(() => users.id),
  verifiedBy: uuid('verified_by').references(() => users.id),
  verifiedAt: timestamp('verified_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// 15. Idempotency Keys (Prevent duplicate transactions on flaky mobile networks)
export const idempotencyKeys = pgTable('idempotency_keys', {
  id: uuid('id').primaryKey().defaultRandom(),
  key: varchar('key', { length: 128 }).notNull().unique(),
  userId: uuid('user_id').notNull().references(() => users.id),
  endpoint: varchar('endpoint', { length: 255 }).notNull(),
  responseStatus: integer('response_status').notNull(),
  responseBody: jsonb('response_body').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// 16. Audit Logs (Append-only immutable audit trail)
export const auditLogs = pgTable('audit_logs', {
  id: uuid('id').primaryKey().defaultRandom(),
  tableName: varchar('table_name', { length: 100 }).notNull(),
  recordId: uuid('record_id').notNull(),
  action: varchar('action', { length: 20 }).notNull(),
  oldValues: jsonb('old_values'),
  newValues: jsonb('new_values'),
  userId: uuid('user_id').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});


// 17. Payment Ledger (financial source of truth; audit_logs remains the audit trail)
export const payments = pgTable(
  'payments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    billId: uuid('bill_id').notNull().references(() => bills.id, { onDelete: 'restrict' }),
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
    amount: numeric('amount', { precision: 18, scale: 2 }).notNull(),
    paymentMode: text('payment_mode').notNull(),
    referenceNo: text('reference_no').notNull(),
    paymentDate: date('payment_date').notNull(),
    remarks: text('remarks').notNull().default(''),
    recordedBy: uuid('recorded_by').references(() => users.id, { onDelete: 'restrict' }),
    idempotencyKey: varchar('idempotency_key', { length: 128 }),
    sourceAuditLogId: uuid('source_audit_log_id').unique().references(() => auditLogs.id, { onDelete: 'restrict' }),
    legacyPayload: jsonb('legacy_payload').notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('payments_amount_positive', sql`${table.amount} > 0`),
    check('payments_payment_mode_nonempty', sql`length(trim(${table.paymentMode})) > 0`),
    check('payments_reference_nonempty', sql`length(trim(${table.referenceNo})) > 0`),
    uniqueIndex('payments_idempotency_key_unique')
      .on(table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
  ]
);

// 18. Payment Reversals (append-only compensating transactions)
export const paymentReversals = pgTable(
  'payment_reversals',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    paymentId: uuid('payment_id').notNull().references(() => payments.id, { onDelete: 'restrict' }),
    amount: numeric('amount', { precision: 18, scale: 2 }).notNull(),
    reason: text('reason').notNull(),
    reversedBy: uuid('reversed_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
    idempotencyKey: varchar('idempotency_key', { length: 128 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('payment_reversals_amount_positive', sql`${table.amount} > 0`),
    check('payment_reversals_reason_nonempty', sql`length(trim(${table.reason})) > 0`),
    uniqueIndex('payment_reversals_idempotency_key_unique')
      .on(table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
  ]
);

// 19. Notification Outbox (transactional in-app notification events)
// Business workflows insert an outbox row in the same transaction as the
// business change. A worker later materializes recipient notifications.
export const notificationOutbox = pgTable(
  'notification_outbox',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
    projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    eventType: varchar('event_type', { length: 80 }).notNull(),
    entityType: varchar('entity_type', { length: 40 }).notNull(),
    entityId: uuid('entity_id').notNull(),
    // Includes immutable event facts and recipientUserIds captured at event time.
    payload: jsonb('payload').notNull().default({}),
    dedupeKey: varchar('dedupe_key', { length: 180 }).notNull(),
    status: varchar('status', { length: 20 }).notNull().default('PENDING'),
    attempts: integer('attempts').notNull().default(0),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull().defaultNow(),
    lockedAt: timestamp('locked_at', { withTimezone: true }),
    lastError: text('last_error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
  },
  (table) => [
    unique('notification_outbox_dedupe_key_unique').on(table.dedupeKey),
    check('notification_outbox_status_check', sql`${table.status} IN ('PENDING', 'PROCESSING', 'PROCESSED', 'FAILED')`),
    check('notification_outbox_attempts_check', sql`${table.attempts} >= 0`),
    index('notification_outbox_pending_idx').on(table.status, table.nextAttemptAt, table.createdAt),
    index('notification_outbox_company_created_idx').on(table.companyId, table.createdAt),
  ]
);

// 20. Notifications (durable, per-user in-app inbox)
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    outboxEventId: uuid('outbox_event_id').notNull().references(() => notificationOutbox.id, { onDelete: 'restrict' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
    projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
    eventType: varchar('event_type', { length: 80 }).notNull(),
    title: varchar('title', { length: 180 }).notNull(),
    message: text('message').notNull(),
    entityType: varchar('entity_type', { length: 40 }).notNull(),
    entityId: uuid('entity_id').notNull(),
    actionUrl: varchar('action_url', { length: 500 }),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('notifications_outbox_user_unique').on(table.outboxEventId, table.userId),
    index('notifications_user_created_idx').on(table.userId, table.createdAt),
    index('notifications_company_created_idx').on(table.companyId, table.createdAt),
    index('notifications_project_created_idx').on(table.projectId, table.createdAt),
  ]
);
