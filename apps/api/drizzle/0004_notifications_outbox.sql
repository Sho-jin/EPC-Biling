-- Phase 7 Batch A: durable in-app notification inbox and transactional outbox.
-- Outbox events are written in the same transaction as the business workflow.
-- The recipient list is captured in payload.recipientUserIds by the event producer.

CREATE TABLE notification_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  project_id UUID REFERENCES projects(id) ON DELETE SET NULL,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  event_type VARCHAR(80) NOT NULL,
  entity_type VARCHAR(40) NOT NULL,
  entity_id UUID NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  dedupe_key VARCHAR(180) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locked_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ,
  CONSTRAINT notification_outbox_dedupe_key_unique UNIQUE (dedupe_key),
  CONSTRAINT notification_outbox_status_check CHECK (status IN ('PENDING', 'PROCESSING', 'PROCESSED', 'FAILED')),
  CONSTRAINT notification_outbox_attempts_check CHECK (attempts >= 0),
  CONSTRAINT notification_outbox_event_type_nonempty CHECK (length(trim(event_type)) > 0),
  CONSTRAINT notification_outbox_entity_type_nonempty CHECK (length(trim(entity_type)) > 0)
);
--> statement-breakpoint
CREATE INDEX notification_outbox_pending_idx
  ON notification_outbox (status, next_attempt_at, created_at);
--> statement-breakpoint
CREATE INDEX notification_outbox_company_created_idx
  ON notification_outbox (company_id, created_at DESC);
--> statement-breakpoint
CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  outbox_event_id UUID NOT NULL REFERENCES notification_outbox(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  project_id UUID REFERENCES projects(id) ON DELETE SET NULL,
  event_type VARCHAR(80) NOT NULL,
  title VARCHAR(180) NOT NULL,
  message TEXT NOT NULL,
  entity_type VARCHAR(40) NOT NULL,
  entity_id UUID NOT NULL,
  action_url VARCHAR(500),
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT notifications_outbox_user_unique UNIQUE (outbox_event_id, user_id),
  CONSTRAINT notifications_event_type_nonempty CHECK (length(trim(event_type)) > 0),
  CONSTRAINT notifications_title_nonempty CHECK (length(trim(title)) > 0),
  CONSTRAINT notifications_message_nonempty CHECK (length(trim(message)) > 0),
  CONSTRAINT notifications_entity_type_nonempty CHECK (length(trim(entity_type)) > 0)
);
--> statement-breakpoint
CREATE INDEX notifications_user_created_idx
  ON notifications (user_id, created_at DESC);
--> statement-breakpoint
CREATE INDEX notifications_user_unread_idx
  ON notifications (user_id, created_at DESC) WHERE read_at IS NULL;
--> statement-breakpoint
CREATE INDEX notifications_company_created_idx
  ON notifications (company_id, created_at DESC);
--> statement-breakpoint
CREATE INDEX notifications_project_created_idx
  ON notifications (project_id, created_at DESC) WHERE project_id IS NOT NULL;
