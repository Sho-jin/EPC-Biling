-- Phase 4A: create a dedicated append-only payment ledger and backfill legacy audit entries.
-- Run through `pnpm --filter @epc-billflow/api migration:run`.

CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_id UUID NOT NULL REFERENCES bills(id) ON DELETE RESTRICT,
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  amount NUMERIC(18, 2) NOT NULL CHECK (amount > 0),
  payment_mode TEXT NOT NULL CHECK (length(trim(payment_mode)) > 0),
  reference_no TEXT NOT NULL CHECK (length(trim(reference_no)) > 0),
  payment_date DATE NOT NULL,
  remarks TEXT NOT NULL DEFAULT '',
  recorded_by UUID REFERENCES users(id) ON DELETE RESTRICT,
  idempotency_key VARCHAR(128),
  source_audit_log_id UUID UNIQUE REFERENCES audit_logs(id) ON DELETE RESTRICT,
  legacy_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS idx_payments_bill_created_at
  ON payments (bill_id, created_at, id);
--> statement-breakpoint

CREATE UNIQUE INDEX IF NOT EXISTS payments_idempotency_key_unique
  ON payments (idempotency_key) WHERE idempotency_key IS NOT NULL;
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS payment_reversals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id UUID NOT NULL REFERENCES payments(id) ON DELETE RESTRICT,
  amount NUMERIC(18, 2) NOT NULL CHECK (amount > 0),
  reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  reversed_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  idempotency_key VARCHAR(128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS idx_payment_reversals_payment_created_at
  ON payment_reversals (payment_id, created_at, id);
--> statement-breakpoint

CREATE UNIQUE INDEX IF NOT EXISTS payment_reversals_idempotency_key_unique
  ON payment_reversals (idempotency_key) WHERE idempotency_key IS NOT NULL;
--> statement-breakpoint

-- Fail instead of silently dropping or coercing malformed legacy payment amounts.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM audit_logs al
    WHERE al.table_name = 'bills'
      AND al.action = 'PAYMENT_RECORDED'
      AND COALESCE(al.new_values->>'amount', '') !~ '^[0-9]+([.][0-9]{1,2})?$'
  ) THEN
    RAISE EXCEPTION 'Payment ledger migration stopped: one or more legacy PAYMENT_RECORDED audit entries have invalid amounts';
  END IF;
END;
$$;
--> statement-breakpoint

-- Preserve legacy audit IDs as payment IDs and retain the complete original JSON payload.
INSERT INTO payments (
  id, bill_id, company_id, amount, payment_mode, reference_no, payment_date,
  remarks, recorded_by, source_audit_log_id, legacy_payload, created_at
)
SELECT
  al.id,
  b.id,
  p.company_id,
  (al.new_values->>'amount')::NUMERIC(18, 2),
  COALESCE(NULLIF(al.new_values->>'paymentMode', ''), 'NEFT/RTGS'),
  COALESCE(NULLIF(al.new_values->>'referenceNo', ''), 'LEGACY-' || al.id::text),
  CASE
    WHEN COALESCE(al.new_values->>'paymentDate', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      AND to_char(to_date(al.new_values->>'paymentDate', 'YYYY-MM-DD'), 'YYYY-MM-DD') = al.new_values->>'paymentDate'
    THEN (al.new_values->>'paymentDate')::DATE
    ELSE al.created_at::DATE
  END,
  COALESCE(al.new_values->>'remarks', ''),
  al.user_id,
  al.id,
  COALESCE(al.new_values, '{}'::jsonb),
  al.created_at
FROM audit_logs al
JOIN bills b ON b.id = al.record_id
JOIN projects p ON p.id = b.project_id
WHERE al.table_name = 'bills'
  AND al.action = 'PAYMENT_RECORDED'
ON CONFLICT (source_audit_log_id) DO NOTHING;
--> statement-breakpoint

-- Prevent direct mutation/deletion. Corrections must be represented as reversal rows.
CREATE OR REPLACE FUNCTION prevent_payment_ledger_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'EPC BillFlow Financial Integrity Error: rows in % are append-only; create a reversal instead.', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint

DROP TRIGGER IF EXISTS trg_payments_no_update_delete ON payments;
CREATE TRIGGER trg_payments_no_update_delete
BEFORE UPDATE OR DELETE ON payments
FOR EACH ROW EXECUTE FUNCTION prevent_payment_ledger_mutation();
--> statement-breakpoint

DROP TRIGGER IF EXISTS trg_payment_reversals_no_update_delete ON payment_reversals;
CREATE TRIGGER trg_payment_reversals_no_update_delete
BEFORE UPDATE OR DELETE ON payment_reversals
FOR EACH ROW EXECUTE FUNCTION prevent_payment_ledger_mutation();
