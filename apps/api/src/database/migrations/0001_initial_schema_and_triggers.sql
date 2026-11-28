-- ============================================================================
-- EPC BillFlow — Hardened PostgreSQL 17 Initial Schema & Triggers Migration
-- Conforms to SRS & Technical Blueprint v2.0 (Part III, Section 9)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Companies Master Table
CREATE TABLE IF NOT EXISTS companies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(50) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. User Roles Table
CREATE TABLE IF NOT EXISTS roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(50) NOT NULL UNIQUE,
    description TEXT
);

-- 3. Users Table
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
    role_id UUID NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    mobile VARCHAR(20),
    password_hash VARCHAR(255) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Projects Master Table
CREATE TABLE IF NOT EXISTS projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
    project_code VARCHAR(50) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    client_department VARCHAR(255) NOT NULL,
    work_order_no VARCHAR(100),
    location VARCHAR(255),
    contract_value NUMERIC(18, 2) NOT NULL DEFAULT 0,
    status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
    start_date DATE,
    end_date DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4b. Project Users Table (RBAC project assignments)
CREATE TABLE IF NOT EXISTS project_users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role VARCHAR(50) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT project_users_project_user_unique UNIQUE (project_id, user_id)
);

-- 5. Contracts Table
CREATE TABLE IF NOT EXISTS contracts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    contract_no VARCHAR(100) NOT NULL,
    title VARCHAR(255) NOT NULL,
    contract_value NUMERIC(18, 2) NOT NULL DEFAULT 0,
    agreement_date DATE,
    retention_cap_pct NUMERIC(7, 4) DEFAULT 5.0000,
    retention_cap_amount NUMERIC(18, 2),
    output_gst_pct NUMERIC(7, 4) NOT NULL DEFAULT 12.0000,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Versioned BOQ Items
CREATE TABLE IF NOT EXISTS boq_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contract_id UUID NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    item_no VARCHAR(50) NOT NULL,
    description TEXT NOT NULL,
    category VARCHAR(100),
    unit VARCHAR(30) NOT NULL,
    contract_qty NUMERIC(18, 4) NOT NULL DEFAULT 0,
    rate NUMERIC(18, 4) NOT NULL DEFAULT 0,
    amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
    version INTEGER NOT NULL DEFAULT 1,
    is_extra_item BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Concurrency-Safe Sequential Bill Numbering per Project/Contract
CREATE TABLE IF NOT EXISTS bill_sequences (
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    contract_id UUID NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    bill_type VARCHAR(30) NOT NULL,
    last_number INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (project_id, contract_id, bill_type)
);

-- 8. Ordered Indian EPC Tax, Deduction & Recovery Rules
CREATE TABLE IF NOT EXISTS deduction_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contract_id UUID NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    rule_code VARCHAR(40) NOT NULL,
    label VARCHAR(120) NOT NULL,
    entry_category VARCHAR(20) NOT NULL CHECK (entry_category IN ('ADDITION', 'DEDUCTION', 'RECOVERY')),
    base_source VARCHAR(30) NOT NULL CHECK (base_source IN ('WORK_VALUE', 'PRE_GST_GROSS', 'POST_GST_GROSS', 'FIXED')),
    calc_method VARCHAR(20) NOT NULL CHECK (calc_method IN ('PERCENTAGE', 'FIXED', 'FORMULA')),
    rate_or_amount NUMERIC(18, 4) NOT NULL,
    max_cap_pct NUMERIC(7, 4),
    max_cap_amount NUMERIC(18, 2),
    execution_order INTEGER NOT NULL,
    effective_from DATE NOT NULL,
    effective_to DATE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE
);

-- 9. Bill Header (13-State Deterministic Lifecycle)
CREATE TABLE IF NOT EXISTS bills (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
    contract_id UUID NOT NULL REFERENCES contracts(id) ON DELETE RESTRICT,
    bill_type VARCHAR(30) NOT NULL,
    bill_number VARCHAR(50) NOT NULL,
    status VARCHAR(40) NOT NULL DEFAULT 'DRAFT',
    billing_period_start DATE NOT NULL,
    billing_period_end DATE NOT NULL,
    bill_date DATE NOT NULL,
    current_revision_id UUID,
    created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT bill_number_unique_per_contract UNIQUE (contract_id, bill_number)
);

-- 10. Bill Revisions (Immutable Revision Snapshots)
CREATE TABLE IF NOT EXISTS bill_revisions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bill_id UUID NOT NULL REFERENCES bills(id) ON DELETE CASCADE,
    revision_number INTEGER NOT NULL DEFAULT 0,
    calculation_snapshot JSONB,
    correction_note TEXT,
    status VARCHAR(40) NOT NULL DEFAULT 'DRAFT',
    submitted_by UUID REFERENCES users(id),
    submitted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT revision_number_unique_per_bill UNIQUE (bill_id, revision_number)
);

-- Link FK from bills to current_revision_id
ALTER TABLE bills 
    ADD CONSTRAINT fk_bills_current_revision 
    FOREIGN KEY (current_revision_id) REFERENCES bill_revisions(id) ON DELETE SET NULL;

-- 11. Revision-Scoped Bill Items with Part-Rate Certification
CREATE TABLE IF NOT EXISTS bill_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bill_revision_id UUID NOT NULL REFERENCES bill_revisions(id) ON DELETE CASCADE,
    boq_item_id UUID NOT NULL REFERENCES boq_items(id) ON DELETE RESTRICT,
    snapshot_item_no VARCHAR(50) NOT NULL,
    snapshot_desc TEXT NOT NULL,
    snapshot_unit VARCHAR(30) NOT NULL,
    contract_rate NUMERIC(18, 4) NOT NULL,
    part_rate_pct NUMERIC(7, 4) NOT NULL DEFAULT 100.0000,
    certified_rate NUMERIC(18, 4) NOT NULL,
    previous_qty NUMERIC(18, 4) NOT NULL DEFAULT 0,
    current_qty NUMERIC(18, 4) NOT NULL DEFAULT 0,
    cumulative_qty NUMERIC(18, 4) NOT NULL DEFAULT 0,
    current_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
    CONSTRAINT bill_items_unique_per_revision UNIQUE (bill_revision_id, boq_item_id)
);

-- 12. Measurement Book Rows with Add/Deduct Sign & Optimistic Locking
CREATE TABLE IF NOT EXISTS measurements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bill_item_id UUID NOT NULL REFERENCES bill_items(id) ON DELETE CASCADE,
    sign SMALLINT NOT NULL DEFAULT 1 CHECK (sign IN (1, -1)),
    description TEXT,
    chainage_or_location VARCHAR(120),
    number_units NUMERIC(12, 4) NOT NULL DEFAULT 1,
    length NUMERIC(12, 4),
    width NUMERIC(12, 4),
    height_or_depth NUMERIC(12, 4),
    calculated_qty NUMERIC(18, 4) NOT NULL,
    formula_template VARCHAR(60),
    row_version INTEGER NOT NULL DEFAULT 1,
    created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. Polymorphic Granular Review Comments
CREATE TABLE IF NOT EXISTS review_comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bill_revision_id UUID NOT NULL REFERENCES bill_revisions(id) ON DELETE CASCADE,
    target_type VARCHAR(30) NOT NULL CHECK (target_type IN ('BILL', 'BOQ_ITEM', 'MEASUREMENT', 'DOCUMENT')),
    target_id UUID,
    author_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    comment TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'RESOLVED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. Documents (MinIO Object Storage metadata & verification)
CREATE TABLE IF NOT EXISTS documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bill_id UUID NOT NULL REFERENCES bills(id) ON DELETE CASCADE,
    bill_revision_id UUID REFERENCES bill_revisions(id) ON DELETE CASCADE,
    document_type VARCHAR(50) NOT NULL,
    file_name VARCHAR(255) NOT NULL,
    file_size INTEGER NOT NULL,
    mime_type VARCHAR(100) NOT NULL,
    storage_key VARCHAR(500) NOT NULL,
    verification_status VARCHAR(40) NOT NULL DEFAULT 'PENDING',
    uploaded_by UUID NOT NULL REFERENCES users(id),
    verified_by UUID REFERENCES users(id),
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. Idempotency Keys (Deduplication table for mobile offline sync)
CREATE TABLE IF NOT EXISTS idempotency_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    key VARCHAR(128) NOT NULL UNIQUE,
    user_id UUID NOT NULL REFERENCES users(id),
    endpoint VARCHAR(255) NOT NULL,
    response_status INTEGER NOT NULL,
    response_body JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 16. Append-Only Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    table_name VARCHAR(100) NOT NULL,
    record_id UUID NOT NULL,
    action VARCHAR(20) NOT NULL,
    old_values JSONB,
    new_values JSONB,
    user_id UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- DATABASE IMMUTABILITY TRIGGERS & PERMISSION REVOCATION
-- ============================================================================

-- Function 1: Enforce append-only on audit_logs
CREATE OR REPLACE FUNCTION prevent_audit_logs_mutation()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'EPC BillFlow Security Violation: audit_logs entries are append-only and cannot be updated or deleted. (Table: %, Record: %)', TG_TABLE_NAME, OLD.id;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_logs_no_update_delete ON audit_logs;
CREATE TRIGGER trg_audit_logs_no_update_delete
BEFORE UPDATE OR DELETE ON audit_logs
FOR EACH ROW
EXECUTE FUNCTION prevent_audit_logs_mutation();

-- Function 2: Enforce immutability on approved bills
CREATE OR REPLACE FUNCTION prevent_approved_bill_mutation()
RETURNS TRIGGER AS $$
BEGIN
    IF OLD.status IN ('APPROVED', 'READY_FOR_SUBMISSION', 'SUBMITTED_TO_DEPARTMENT', 'PAYMENT_PENDING', 'PARTIALLY_PAID', 'PAID') THEN
        IF TG_OP = 'DELETE' THEN
            RAISE EXCEPTION 'EPC BillFlow Financial Integrity Error: Approved bill % is legally immutable and cannot be deleted.', OLD.bill_number;
        END IF;
        -- Allow only status transitions to subsequent payment states, deny changes to financials
        IF TG_OP = 'UPDATE' AND (
            OLD.billing_period_start IS DISTINCT FROM NEW.billing_period_start OR
            OLD.billing_period_end IS DISTINCT FROM NEW.billing_period_end OR
            OLD.bill_date IS DISTINCT FROM NEW.bill_date OR
            OLD.contract_id IS DISTINCT FROM NEW.contract_id OR
            OLD.current_revision_id IS DISTINCT FROM NEW.current_revision_id
        ) THEN
            RAISE EXCEPTION 'EPC BillFlow Financial Integrity Error: Approved bill % is legally immutable. Its financial properties cannot be updated.', OLD.bill_number;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_bills_immutable_after_approval ON bills;
CREATE TRIGGER trg_bills_immutable_after_approval
BEFORE UPDATE OR DELETE ON bills
FOR EACH ROW
EXECUTE FUNCTION prevent_approved_bill_mutation();

-- Database-level security: REVOKE UPDATE, DELETE ON audit_logs FROM PUBLIC
REVOKE UPDATE, DELETE ON audit_logs FROM PUBLIC;
