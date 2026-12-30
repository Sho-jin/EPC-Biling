-- Preserve the exact bill workflow state before its first net payment.
-- Legacy payment history cannot reliably reveal the pre-payment state, so leave NULL.
ALTER TABLE bills
  ADD COLUMN IF NOT EXISTS payment_origin_status VARCHAR(40);
--> statement-breakpoint

ALTER TABLE bills
  ADD CONSTRAINT bills_payment_origin_status_check
  CHECK (payment_origin_status IS NULL OR payment_origin_status IN (
    'APPROVED',
    'READY_FOR_SUBMISSION',
    'SUBMITTED_TO_DEPARTMENT',
    'PAYMENT_PENDING',
    'PARTIALLY_PAID'
  ));
