-- Stage 1 of the sales journey and customer memory: fixes to the first schema, plus what both journeys need.

ALTER TYPE approval_type ADD VALUE 'payment_instructions';
ALTER TYPE approval_status ADD VALUE 'cancelled';
ALTER TYPE payment_status ADD VALUE 'abandoned';
ALTER TYPE payment_status ADD VALUE 'review';
ALTER TYPE follow_up_status ADD VALUE 'paused';
CREATE TYPE customer_event_kind AS ENUM ('birthday', 'anniversary', 'payday', 'other');
CREATE TYPE outbound_kind AS ENUM ('chat_reply', 'customer_notice', 'approval_request', 'approval_reminder', 'fulfilment_alert', 'follow_up');
CREATE TYPE outbound_channel AS ENUM ('web', 'whatsapp', 'instagram', 'email');
CREATE TYPE outbound_status AS ENUM ('queued', 'sending', 'sent', 'delivered', 'read', 'failed', 'unknown', 'cancelled');
CREATE TYPE reservation_status AS ENUM ('active', 'sold', 'released');

-- Customers ---------------------------------------------------------------
ALTER TABLE customers
  ADD COLUMN email text,
  ADD COLUMN marketing_consent_at timestamptz,
  ADD COLUMN marketing_consent_source text,
  ADD COLUMN erased_at timestamptz,
  ADD CONSTRAINT customers_consent_has_source CHECK (marketing_consent_at IS NULL OR marketing_consent_source IS NOT NULL);

-- Dates that repeat every year. The year is optional: many people share only the day and month.
CREATE TABLE customer_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  kind customer_event_kind NOT NULL,
  label text,
  month smallint NOT NULL CHECK (month BETWEEN 1 AND 12),
  day smallint NOT NULL,
  year smallint CHECK (year BETWEEN 1900 AND 2200),
  -- Set only when the customer confirms the date. Nothing is scheduled before that.
  confirmed_at timestamptz,
  source_message_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, source_message_id) REFERENCES messages (workspace_id, id) ON DELETE SET NULL (source_message_id),
  UNIQUE (workspace_id, id),
  CONSTRAINT customer_events_real_day CHECK (
    day BETWEEN 1 AND CASE WHEN month = 2 THEN 29 WHEN month IN (4, 6, 9, 11) THEN 30 ELSE 31 END)
);
CREATE UNIQUE INDEX customer_events_one_birthday ON customer_events (customer_id) WHERE kind = 'birthday';
CREATE INDEX customer_events_calendar ON customer_events (workspace_id, month, day);

INSERT INTO customer_events (workspace_id, customer_id, kind, label, month, day, source_message_id)
  SELECT workspace_id, customer_id, 'other', value, extract(month FROM date), extract(day FROM date), source_message_id
  FROM customer_facts WHERE type = 'key_date' AND date IS NOT NULL;
DELETE FROM customer_facts WHERE type = 'key_date' AND date IS NOT NULL;
UPDATE customer_facts SET type = 'preference' WHERE type = 'key_date';
ALTER TABLE customer_facts
  DROP COLUMN date,
  DROP CONSTRAINT customer_facts_type_check,
  ADD CONSTRAINT customer_facts_type_check CHECK (type IN ('size', 'preference', 'interest', 'budget', 'objection'));

-- Products and stock --------------------------------------------------------
-- NULL means the store-wide limit in workspaces.money_rules applies.
ALTER TABLE products ADD COLUMN discount_limit jsonb;

CREATE TABLE stock_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  variant_id uuid NOT NULL,
  order_id uuid NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  status reservation_status NOT NULL DEFAULT 'active',
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, variant_id) REFERENCES product_variants (workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, order_id) REFERENCES orders (workspace_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX stock_reservations_one_active ON stock_reservations (order_id, variant_id) WHERE status = 'active';
CREATE INDEX stock_reservations_held ON stock_reservations (variant_id) WHERE status = 'active';

-- Orders --------------------------------------------------------------------
-- A random reference per order. The old shared counter revealed Njire's total order volume.
CREATE FUNCTION new_order_reference() RETURNS text LANGUAGE sql VOLATILE
  AS $$ SELECT 'NJ-' || upper(left(replace(gen_random_uuid()::text, '-', ''), 10)) $$;
ALTER TABLE orders
  DROP COLUMN number,
  ADD COLUMN reference text NOT NULL DEFAULT new_order_reference() UNIQUE,
  ADD COLUMN expected_delivery_date date;

-- Payments ------------------------------------------------------------------
ALTER TABLE payments
  ADD COLUMN currency text NOT NULL DEFAULT 'NGN' CHECK (currency = 'NGN'),
  ADD COLUMN received_kobo bigint CHECK (received_kobo >= 0),
  ADD COLUMN expires_at timestamptz,
  ADD COLUMN failure_reason text,
  ADD CONSTRAINT payments_confirmed_in_full
    CHECK (status <> 'confirmed' OR (received_kobo IS NOT NULL AND received_kobo = amount_kobo AND confirmed_at IS NOT NULL));
CREATE UNIQUE INDEX payments_one_confirmed ON payments (order_id) WHERE status = 'confirmed';

-- An order becomes paid only when a confirmed payment for its exact total exists.
CREATE FUNCTION guard_order_paid() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status NOT IN ('draft', 'cancelled') THEN RAISE EXCEPTION 'an order must start as a draft'; END IF;
    RETURN NEW;
  END IF;
  IF NEW.status IN ('paid', 'in_fulfilment', 'delivered') AND NOT EXISTS (
    SELECT 1 FROM payments p WHERE p.order_id = NEW.id AND p.status = 'confirmed' AND p.received_kobo = NEW.total_kobo
  ) THEN
    RAISE EXCEPTION 'order has no confirmed payment for its total';
  END IF;
  IF OLD.status IN ('paid', 'in_fulfilment', 'delivered') AND NEW.status IN ('draft', 'awaiting_payment') THEN
    RAISE EXCEPTION 'a paid order cannot go back to unpaid';
  END IF;
  IF OLD.status <> 'draft' AND
     (NEW.subtotal_kobo, NEW.discount_kobo, NEW.delivery_kobo) IS DISTINCT FROM (OLD.subtotal_kobo, OLD.discount_kobo, OLD.delivery_kobo) THEN
    RAISE EXCEPTION 'the price of an order cannot change after payment is requested';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER orders_guard BEFORE INSERT OR UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION guard_order_paid();

-- Approvals -----------------------------------------------------------------
-- expires_at: how long the owner has to answer. offer_expires_at: how long an approved offer can be used.
ALTER TABLE approvals
  ADD COLUMN offer_expires_at timestamptz,
  ADD COLUMN counter_goods_kobo bigint CHECK (counter_goods_kobo > 0),
  ADD COLUMN decided_by_contact_id uuid,
  ADD COLUMN decided_by_user_id uuid,
  ADD CONSTRAINT approvals_counter_only_when_approved CHECK (counter_goods_kobo IS NULL OR status = 'approved'),
  -- History outlives the customer's personal details, so a deleted chat no longer deletes it.
  DROP CONSTRAINT approvals_workspace_id_conversation_id_fkey,
  ADD CONSTRAINT approvals_workspace_id_conversation_id_fkey
    FOREIGN KEY (workspace_id, conversation_id) REFERENCES conversations (workspace_id, id);
CREATE UNIQUE INDEX approvals_one_pending_per_order ON approvals (order_id) WHERE status = 'pending';

CREATE OR REPLACE FUNCTION guard_approval() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' OR NEW.used_at IS NOT NULL OR NEW.offer_expires_at IS NOT NULL THEN
      RAISE EXCEPTION 'an approval must start as pending';
    END IF;
    RETURN NEW;
  END IF;
  IF (NEW.workspace_id, NEW.conversation_id, NEW.type, NEW.details, NEW.expires_at)
     IS DISTINCT FROM (OLD.workspace_id, OLD.conversation_id, OLD.type, OLD.details, OLD.expires_at)
     OR NEW.order_id IS DISTINCT FROM OLD.order_id THEN
    RAISE EXCEPTION 'approval terms cannot change; create a new request';
  END IF;
  IF OLD.status <> 'pending' AND
     (NEW.status, NEW.decided_by, NEW.decided_at, NEW.offer_expires_at, NEW.counter_goods_kobo, NEW.decided_by_contact_id, NEW.decided_by_user_id)
     IS DISTINCT FROM
     (OLD.status, OLD.decided_by, OLD.decided_at, OLD.offer_expires_at, OLD.counter_goods_kobo, OLD.decided_by_contact_id, OLD.decided_by_user_id) THEN
    RAISE EXCEPTION 'approval has already been decided';
  END IF;
  IF OLD.status = 'pending' AND NEW.status = 'approved' THEN
    IF OLD.expires_at <= clock_timestamp() THEN RAISE EXCEPTION 'approval has expired'; END IF;
    IF NEW.offer_expires_at IS NULL THEN RAISE EXCEPTION 'an approved offer needs an expiry'; END IF;
  END IF;
  IF NEW.used_at IS DISTINCT FROM OLD.used_at
     AND (OLD.used_at IS NOT NULL OR OLD.status <> 'approved' OR OLD.offer_expires_at <= clock_timestamp()) THEN
    RAISE EXCEPTION 'approval is not usable';
  END IF;
  RETURN NEW;
END $$;

-- Follow-ups ----------------------------------------------------------------
ALTER TABLE follow_ups
  ADD COLUMN event_id uuid,
  ADD COLUMN channel outbound_channel,
  ADD COLUMN dedupe_key text,
  ADD CONSTRAINT follow_ups_event FOREIGN KEY (workspace_id, event_id)
    REFERENCES customer_events (workspace_id, id) ON DELETE CASCADE,
  ADD CONSTRAINT follow_ups_once UNIQUE (workspace_id, dedupe_key),
  ADD CONSTRAINT follow_ups_workspace_id_id_key UNIQUE (workspace_id, id);

-- One delivery log for everything Njire sends ---------------------------------
CREATE TABLE outbound_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
  kind outbound_kind NOT NULL,
  channel outbound_channel NOT NULL,
  recipient text NOT NULL,
  payload jsonb NOT NULL,
  -- The same message can be asked for twice, but is stored and sent once.
  dedupe_key text NOT NULL,
  status outbound_status NOT NULL DEFAULT 'queued',
  attempts integer NOT NULL DEFAULT 0,
  provider_message_id text,
  error text,
  customer_id uuid,
  order_id uuid,
  approval_id uuid REFERENCES approvals ON DELETE CASCADE,
  follow_up_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  delivered_at timestamptz,
  FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, order_id) REFERENCES orders (workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, follow_up_id) REFERENCES follow_ups (workspace_id, id) ON DELETE CASCADE,
  UNIQUE (workspace_id, dedupe_key)
);
CREATE INDEX outbound_messages_provider ON outbound_messages (provider_message_id) WHERE provider_message_id IS NOT NULL;
CREATE INDEX outbound_messages_recent ON outbound_messages (workspace_id, created_at DESC);

-- Data separation and permissions ---------------------------------------------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['customer_events', 'stock_reservations', 'outbound_messages'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY workspace_isolation ON %I USING (workspace_id = app_workspace_id()) WITH CHECK (workspace_id = app_workspace_id())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO njire_app', t);
  END LOOP;
END $$;
-- Financial records are never deleted. Personal details are erased instead (src/services/customers.ts).
REVOKE DELETE ON customers, conversations, orders FROM njire_app;
