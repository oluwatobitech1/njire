-- Njire v1 schema.
-- Money is stored as whole kobo (₦1 = 100 kobo) so totals never suffer rounding errors.
-- Child rows reference (workspace_id, id), so a row can never point at another business's data.

CREATE EXTENSION IF NOT EXISTS vector;

CREATE FUNCTION app_workspace_id() RETURNS uuid LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.workspace_id', true), '')::uuid $$;
CREATE FUNCTION app_user_id() RETURNS uuid LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;

CREATE TYPE member_role AS ENUM ('owner', 'staff');
CREATE TYPE channel_type AS ENUM ('web', 'whatsapp', 'instagram');
CREATE TYPE channel_status AS ENUM ('disconnected', 'connected', 'token_expired');
CREATE TYPE conversation_mode AS ENUM ('ai', 'human', 'waiting_approval');
CREATE TYPE message_direction AS ENUM ('in', 'out');
CREATE TYPE message_sender AS ENUM ('customer', 'agent', 'staff');
CREATE TYPE order_status AS ENUM ('draft', 'awaiting_payment', 'paid', 'in_fulfilment', 'delivered', 'cancelled');
CREATE TYPE payment_method AS ENUM ('paystack', 'bank_transfer');
CREATE TYPE payment_status AS ENUM ('pending', 'confirmed', 'failed');
CREATE TYPE approval_type AS ENUM ('send_bank_details', 'discount', 'custom_price', 'large_order', 'promise');
CREATE TYPE approval_status AS ENUM ('pending', 'approved', 'declined', 'expired');
CREATE TYPE follow_up_status AS ENUM ('scheduled', 'sent', 'replied', 'cancelled', 'failed');

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  name text NOT NULL DEFAULT '',
  phone text,
  phone_verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_unique ON users (lower(email));

CREATE TABLE workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  category text,
  city text,
  address text,
  timezone text NOT NULL DEFAULT 'Africa/Lagos',
  opening_hours jsonb NOT NULL DEFAULT '{}',
  agent_settings jsonb NOT NULL DEFAULT '{}',
  money_rules jsonb NOT NULL DEFAULT '{}',
  onboarding_step smallint NOT NULL DEFAULT 1 CHECK (onboarding_step BETWEEN 1 AND 8),
  live_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE memberships (
  workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  role member_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, user_id)
);
CREATE INDEX memberships_user ON memberships (user_id);

CREATE TABLE contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('approval', 'fulfilment')),
  name text NOT NULL,
  phone text,
  email text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (phone IS NOT NULL OR email IS NOT NULL)
);

CREATE TABLE delivery_zones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
  name text NOT NULL,
  fee_kobo bigint NOT NULL CHECK (fee_kobo >= 0),
  delivery_time text,
  UNIQUE (workspace_id, name)
);

CREATE TABLE bank_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
  details_encrypted text NOT NULL,
  last_four text NOT NULL CHECK (last_four ~ '^[0-9]{4}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE channels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
  type channel_type NOT NULL,
  external_id text NOT NULL,
  token_encrypted text,
  settings jsonb NOT NULL DEFAULT '{}',
  status channel_status NOT NULL DEFAULT 'disconnected',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (type, external_id),
  UNIQUE (workspace_id, id)
);

CREATE TABLE products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  category text,
  price_kobo bigint NOT NULL CHECK (price_kobo > 0),
  min_price_kobo bigint NOT NULL CHECK (min_price_kobo > 0),
  image_url text,
  active boolean NOT NULL DEFAULT true,
  -- No fixed size until the embedding model is chosen.
  embedding vector,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id),
  CONSTRAINT products_floor_below_price CHECK (min_price_kobo <= price_kobo)
);

-- Every product has at least one variant. Stock lives here; NULL means "not tracked".
CREATE TABLE product_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  product_id uuid NOT NULL,
  name text NOT NULL DEFAULT 'Default',
  stock integer CHECK (stock >= 0),
  FOREIGN KEY (workspace_id, product_id) REFERENCES products (workspace_id, id) ON DELETE CASCADE,
  UNIQUE (workspace_id, id),
  UNIQUE (product_id, name)
);

CREATE TABLE knowledge_chunks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
  source_type text NOT NULL CHECK (source_type IN ('faq', 'policy', 'note', 'web')),
  source text NOT NULL,
  text text NOT NULL,
  embedding vector,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX knowledge_chunks_workspace ON knowledge_chunks (workspace_id);

CREATE TABLE customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
  name text,
  phone text,
  location text,
  summary text NOT NULL DEFAULT '',
  opted_out_at timestamptz,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id)
);

CREATE TABLE customer_identities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  channel_type channel_type NOT NULL,
  external_id text NOT NULL,
  FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id) ON DELETE CASCADE,
  UNIQUE (workspace_id, channel_type, external_id)
);

CREATE TABLE conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  channel_id uuid NOT NULL,
  mode conversation_mode NOT NULL DEFAULT 'ai',
  summary text NOT NULL DEFAULT '',
  last_message_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, channel_id) REFERENCES channels (workspace_id, id) ON DELETE CASCADE,
  UNIQUE (workspace_id, id)
);
CREATE INDEX conversations_inbox ON conversations (workspace_id, last_message_at DESC);

CREATE TABLE messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  conversation_id uuid NOT NULL,
  direction message_direction NOT NULL,
  sender message_sender NOT NULL,
  content text NOT NULL DEFAULT '',
  media jsonb,
  external_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, conversation_id) REFERENCES conversations (workspace_id, id) ON DELETE CASCADE,
  UNIQUE (workspace_id, id),
  -- A channel may deliver the same message twice; it is stored once.
  UNIQUE (conversation_id, external_id),
  CHECK ((direction = 'in') = (sender = 'customer'))
);
CREATE INDEX messages_thread ON messages (conversation_id, created_at);

CREATE TABLE customer_facts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  type text NOT NULL CHECK (type IN ('size', 'preference', 'budget', 'key_date', 'objection')),
  value text NOT NULL,
  date date,
  source_message_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, source_message_id) REFERENCES messages (workspace_id, id) ON DELETE SET NULL (source_message_id)
);

CREATE TABLE orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  number bigint GENERATED ALWAYS AS IDENTITY,
  customer_id uuid NOT NULL,
  conversation_id uuid,
  status order_status NOT NULL DEFAULT 'draft',
  subtotal_kobo bigint NOT NULL CHECK (subtotal_kobo >= 0),
  discount_kobo bigint NOT NULL DEFAULT 0 CHECK (discount_kobo >= 0),
  delivery_kobo bigint NOT NULL DEFAULT 0 CHECK (delivery_kobo >= 0),
  total_kobo bigint NOT NULL CHECK (total_kobo >= 0),
  payment_method payment_method,
  delivery jsonb NOT NULL DEFAULT '{}',
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id),
  FOREIGN KEY (workspace_id, conversation_id) REFERENCES conversations (workspace_id, id),
  UNIQUE (workspace_id, id),
  CONSTRAINT orders_total_adds_up CHECK (total_kobo = subtotal_kobo - discount_kobo + delivery_kobo)
);
CREATE INDEX orders_list ON orders (workspace_id, created_at DESC);

CREATE TABLE order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  order_id uuid NOT NULL,
  variant_id uuid NOT NULL,
  -- Copied at sale time, so later catalogue edits do not rewrite old orders.
  product_name text NOT NULL,
  variant_name text NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price_kobo bigint NOT NULL CHECK (unit_price_kobo > 0),
  FOREIGN KEY (workspace_id, order_id) REFERENCES orders (workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, variant_id) REFERENCES product_variants (workspace_id, id)
);

CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  order_id uuid NOT NULL,
  method payment_method NOT NULL,
  status payment_status NOT NULL DEFAULT 'pending',
  amount_kobo bigint NOT NULL CHECK (amount_kobo > 0),
  provider_reference text UNIQUE,
  confirmed_by uuid REFERENCES users,
  confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, order_id) REFERENCES orders (workspace_id, id),
  -- A bank transfer is only confirmed by a named person.
  CONSTRAINT payments_transfer_needs_person
    CHECK (method <> 'bank_transfer' OR status <> 'confirmed' OR confirmed_by IS NOT NULL)
);

CREATE TABLE approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  conversation_id uuid NOT NULL,
  order_id uuid,
  type approval_type NOT NULL,
  details jsonb NOT NULL,
  status approval_status NOT NULL DEFAULT 'pending',
  expires_at timestamptz NOT NULL,
  decided_by text,
  decided_at timestamptz,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, conversation_id) REFERENCES conversations (workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, order_id) REFERENCES orders (workspace_id, id),
  CHECK (status NOT IN ('approved', 'declined') OR (decided_by IS NOT NULL AND decided_at IS NOT NULL))
);
CREATE INDEX approvals_pending ON approvals (workspace_id, expires_at) WHERE status = 'pending';

-- The database itself protects approvals: fixed terms, one decision, one use.
CREATE FUNCTION guard_approval() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' OR NEW.used_at IS NOT NULL THEN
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
     (NEW.status, NEW.decided_by, NEW.decided_at) IS DISTINCT FROM (OLD.status, OLD.decided_by, OLD.decided_at) THEN
    RAISE EXCEPTION 'approval has already been decided';
  END IF;
  IF OLD.status = 'pending' AND NEW.status = 'approved' AND OLD.expires_at <= now() THEN
    RAISE EXCEPTION 'approval has expired';
  END IF;
  IF NEW.used_at IS DISTINCT FROM OLD.used_at
     AND (OLD.used_at IS NOT NULL OR OLD.status <> 'approved' OR OLD.expires_at <= now()) THEN
    RAISE EXCEPTION 'approval is not usable';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER approvals_guard BEFORE INSERT OR UPDATE ON approvals
  FOR EACH ROW EXECUTE FUNCTION guard_approval();

CREATE TABLE follow_ups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  run_at timestamptz NOT NULL,
  reason text NOT NULL,
  draft text NOT NULL,
  status follow_up_status NOT NULL DEFAULT 'scheduled',
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX follow_ups_due ON follow_ups (run_at) WHERE status = 'scheduled';

CREATE TABLE agent_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  conversation_id uuid NOT NULL,
  model text NOT NULL,
  tool_calls jsonb NOT NULL DEFAULT '[]',
  input_tokens integer NOT NULL DEFAULT 0,
  output_tokens integer NOT NULL DEFAULT 0,
  cost_kobo numeric(14, 4) NOT NULL DEFAULT 0,
  latency_ms integer,
  outcome text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, conversation_id) REFERENCES conversations (workspace_id, id) ON DELETE CASCADE
);

CREATE TABLE usage_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
  type text NOT NULL,
  count integer NOT NULL DEFAULT 1,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX usage_events_period ON usage_events (workspace_id, type, occurred_at);

CREATE TABLE subscriptions (
  workspace_id uuid PRIMARY KEY REFERENCES workspaces ON DELETE CASCADE,
  plan text NOT NULL DEFAULT 'trial' CHECK (plan IN ('trial', 'starter', 'growth', 'pro')),
  trial_ends_at timestamptz NOT NULL DEFAULT now() + interval '14 days',
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Meta and Paystack can send the same event twice. The unique key makes each count once.
CREATE TABLE webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
  provider text NOT NULL,
  event_id text NOT NULL,
  payload jsonb NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  UNIQUE (workspace_id, provider, event_id)
);

CREATE TABLE audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
  actor text NOT NULL,
  action text NOT NULL,
  target text,
  details jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_recent ON audit_log (workspace_id, created_at DESC);

-- Row-level security: without a workspace in context, the app sees no rows at all.
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT c.table_name FROM information_schema.columns c
           JOIN information_schema.tables b USING (table_schema, table_name)
           WHERE c.table_schema = 'public' AND c.column_name = 'workspace_id' AND b.table_type = 'BASE TABLE'
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY workspace_isolation ON %I USING (workspace_id = app_workspace_id()) WITH CHECK (workspace_id = app_workspace_id())', t);
  END LOOP;
END $$;

-- A signed-in user can list their own memberships before choosing a business.
CREATE POLICY own_memberships ON memberships FOR SELECT USING (user_id = app_user_id());

ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
CREATE POLICY current_workspace ON workspaces
  USING (id = app_workspace_id()) WITH CHECK (id = app_workspace_id());
CREATE POLICY own_workspaces ON workspaces FOR SELECT
  USING (EXISTS (SELECT 1 FROM memberships m WHERE m.workspace_id = workspaces.id AND m.user_id = app_user_id()));

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
CREATE POLICY self ON users USING (id = app_user_id()) WITH CHECK (id = app_user_id());
CREATE POLICY colleagues ON users FOR SELECT
  USING (EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = users.id AND m.workspace_id = app_workspace_id()));

-- Incoming webhooks know a channel's external ID, not the business. This returns only the IDs.
CREATE FUNCTION resolve_channel(p_type channel_type, p_external_id text)
  RETURNS TABLE (workspace_id uuid, channel_id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp
  AS $$ SELECT c.workspace_id, c.id FROM public.channels c WHERE c.type = p_type AND c.external_id = p_external_id $$;
REVOKE ALL ON FUNCTION resolve_channel(channel_type, text) FROM PUBLIC;

GRANT USAGE ON SCHEMA public TO njire_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO njire_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO njire_app;
GRANT EXECUTE ON FUNCTION resolve_channel(channel_type, text) TO njire_app;
-- History can be added to and read, never rewritten.
REVOKE UPDATE, DELETE ON audit_log FROM njire_app;
REVOKE DELETE ON approvals, payments FROM njire_app;
