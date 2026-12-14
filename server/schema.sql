CREATE TABLE IF NOT EXISTS stores (
  id text PRIMARY KEY,
  document jsonb NOT NULL CHECK (jsonb_typeof(document) = 'object')
);

CREATE TABLE IF NOT EXISTS accounts (
  id text PRIMARY KEY,
  document jsonb NOT NULL CHECK (jsonb_typeof(document) = 'object'),
  store_id text GENERATED ALWAYS AS (document->>'storeId') STORED
);
CREATE INDEX IF NOT EXISTS accounts_store_idx ON accounts (store_id);

CREATE TABLE IF NOT EXISTS subscription_requests (
  type text NOT NULL CHECK (type IN ('trial', 'enterprise')),
  email text NOT NULL,
  company text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (type, email)
);
CREATE INDEX IF NOT EXISTS subscription_requests_recent_idx ON subscription_requests (created_at DESC, type, email);

CREATE TABLE IF NOT EXISTS subscription_orders (
  id uuid PRIMARY KEY,
  email text NOT NULL UNIQUE,
  company text NOT NULL,
  manager_name text NOT NULL,
  credentials jsonb,
  selection jsonb NOT NULL,
  seats integer NOT NULL CHECK (seats > 0),
  amount_kurus integer NOT NULL CHECK (amount_kurus > 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  approved_at timestamptz,
  approved_by text,
  payment_reference text UNIQUE,
  expires_at timestamptz
);
CREATE TABLE IF NOT EXISTS subscription_stores (
  store_id text PRIMARY KEY REFERENCES stores(id),
  order_id uuid NOT NULL REFERENCES subscription_orders(id)
);
CREATE INDEX IF NOT EXISTS subscription_stores_order_idx ON subscription_stores (order_id);
ALTER TABLE subscription_orders ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'paid';
ALTER TABLE subscription_orders ADD COLUMN IF NOT EXISTS requested_selection jsonb;
CREATE TABLE IF NOT EXISTS subscription_payments (
  id uuid PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES subscription_orders(id),
  amount_kurus integer NOT NULL CHECK (amount_kurus > 0),
  reference text NOT NULL UNIQUE,
  period text NOT NULL,
  paid_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  recorded_by text NOT NULL
);
CREATE INDEX IF NOT EXISTS subscription_payments_order_idx ON subscription_payments (order_id);
CREATE INDEX IF NOT EXISTS subscription_payments_paid_idx ON subscription_payments (paid_at);
-- Payments recorded before the payments ledger existed.
INSERT INTO subscription_payments (id, order_id, amount_kurus, reference, period, paid_at, recorded_by)
  SELECT id, id, amount_kurus, payment_reference, selection->>'period', approved_at, COALESCE(approved_by, '')
  FROM subscription_orders WHERE payment_reference IS NOT NULL AND approved_at IS NOT NULL
ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS business_expenses (
  id uuid PRIMARY KEY,
  spent_on date NOT NULL,
  category text NOT NULL,
  description text NOT NULL,
  amount_kurus integer NOT NULL CHECK (amount_kurus > 0),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS business_expenses_spent_idx ON business_expenses (spent_on);

CREATE TABLE IF NOT EXISTS store_operation_settings (
  store_id text PRIMARY KEY,
  document jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(document) = 'object')
);

CREATE TABLE IF NOT EXISTS store_operation_records (
  id uuid PRIMARY KEY,
  store_id text NOT NULL,
  module_id text NOT NULL,
  actor text NOT NULL,
  created_at timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
  fields jsonb NOT NULL CHECK (jsonb_typeof(fields) = 'object'),
  checklist jsonb NOT NULL CHECK (jsonb_typeof(checklist) = 'array'),
  note text NOT NULL,
  observation jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  review jsonb,
  progress_log jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(progress_log) = 'array'),
  CHECK ((status = 'pending' AND review IS NULL) OR (status <> 'pending' AND review IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS store_operation_history_idx ON store_operation_records (store_id, module_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS store_operation_staff_idx ON store_operation_records (store_id, module_id, actor, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS store_operation_pending_idx ON store_operation_records (store_id, module_id, created_at DESC, id DESC)
  WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS store_operation_temperature_idx ON store_operation_records (store_id, (fields->>'area'), created_at DESC, id DESC)
  WHERE module_id = 'temperature';

-- MuLabel requests and MuShelfCount counts: barcode lists that the branch manager decides on.
CREATE TABLE IF NOT EXISTS shelf_lists (
  id uuid PRIMARY KEY,
  store_id text NOT NULL,
  module_id text NOT NULL CHECK (module_id IN ('label', 'shelf-count')),
  actor text NOT NULL,
  created_at timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'reviewing', 'approved', 'printed', 'completed', 'rejected', 'recount', 'recounted')),
  items jsonb NOT NULL CHECK (jsonb_typeof(items) = 'array'),
  note text NOT NULL,
  department text,
  shelf text,
  count_type text,
  payload jsonb NOT NULL,
  log jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(log) = 'array')
);
CREATE INDEX IF NOT EXISTS shelf_lists_history_idx ON shelf_lists (store_id, module_id, created_at DESC, id DESC);

-- Quantities of one shelf. They are never filled from the total store stock.
CREATE TABLE IF NOT EXISTS shelf_quantities (
  store_id text NOT NULL,
  shelf text NOT NULL,
  barcode text NOT NULL,
  name text NOT NULL,
  target integer CHECK (target >= 0),
  verified integer CHECK (verified >= 0),
  counted_at timestamptz(3),
  PRIMARY KEY (store_id, shelf, barcode)
);

CREATE TABLE IF NOT EXISTS account_password_overrides (
  id text PRIMARY KEY,
  document jsonb NOT NULL CHECK (jsonb_typeof(document) = 'object')
);

CREATE TABLE IF NOT EXISTS system_settings (
  id text PRIMARY KEY,
  document jsonb NOT NULL CHECK (jsonb_typeof(document) = 'object')
);

CREATE TABLE IF NOT EXISTS department_options (
  id text PRIMARY KEY,
  document jsonb NOT NULL CHECK (jsonb_typeof(document) = 'object')
);

CREATE TABLE IF NOT EXISTS products (
  id text PRIMARY KEY CHECK (id ~ '^[0-9a-f]{24}$'),
  document jsonb NOT NULL CHECK (jsonb_typeof(document) = 'object'),
  store_id text GENERATED ALWAYS AS (document->>'storeId') STORED,
  barcode text GENERATED ALWAYS AS (document->>'code') STORED,
  lot text GENERATED ALWAYS AS (document->>'lot') STORED,
  CHECK (NOT (document ? 'decisions') OR jsonb_typeof(document->'decisions') = 'array')
);
CREATE INDEX IF NOT EXISTS products_store_barcode_lot_idx ON products (store_id, barcode, lot);

CREATE TABLE IF NOT EXISTS pilot_catalog (
  id text PRIMARY KEY,
  document jsonb NOT NULL CHECK (jsonb_typeof(document) = 'object')
);
CREATE INDEX IF NOT EXISTS pilot_catalog_product_code_idx ON pilot_catalog ((document->>'storeId'), (document->>'productCode'));

CREATE TABLE IF NOT EXISTS inventory_snapshots (
  store_id text NOT NULL,
  barcode text NOT NULL,
  warehouse_code text NOT NULL,
  quantity integer NOT NULL,
  source_updated_at timestamptz NOT NULL,
  imported_by text NOT NULL,
  imported_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (store_id, barcode, warehouse_code)
);

CREATE TABLE IF NOT EXISTS product_evidence (
  id text PRIMARY KEY CHECK (id ~ '^[0-9a-f]{24}$'),
  product_id text NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  actor text NOT NULL,
  photo bytea NOT NULL CHECK (octet_length(photo) BETWEEN 4 AND 524288)
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  account_key text NOT NULL,
  expires_at timestamptz NOT NULL,
  credential_tag text NOT NULL,
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object')
);
CREATE INDEX IF NOT EXISTS sessions_account_idx ON sessions (account_key);
CREATE INDEX IF NOT EXISTS sessions_expiration_idx ON sessions (expires_at);

CREATE TABLE IF NOT EXISTS login_challenges (
  id text PRIMARY KEY,
  code text NOT NULL,
  image bytea NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS login_challenges_expiration_idx ON login_challenges (expires_at);

CREATE TABLE IF NOT EXISTS login_limits (
  key text PRIMARY KEY,
  attempts integer NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS login_limits_expiration_idx ON login_limits (expires_at);

CREATE INDEX IF NOT EXISTS products_trace_barcode_idx ON products (barcode, store_id, lot);
CREATE INDEX IF NOT EXISTS products_trace_product_code_idx ON products ((document->>'productCode'));

CREATE TABLE IF NOT EXISTS trace_events (
  id uuid PRIMARY KEY,
  store_id text NOT NULL,
  barcode text NOT NULL,
  lot text NOT NULL,
  product_name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('movement', 'recall_opened', 'recall_closed')),
  actor text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  note text NOT NULL CHECK (char_length(note) BETWEEN 1 AND 1000),
  stage text CHECK (stage IN ('production', 'processing', 'storage', 'logistics', 'store', 'consumer')),
  origin text,
  location text,
  quantity integer CHECK (quantity > 0),
  recall_id uuid REFERENCES trace_events(id),
  CHECK (
    (kind = 'movement' AND stage IS NOT NULL AND location IS NOT NULL AND recall_id IS NULL)
    OR (kind = 'recall_opened' AND stage IS NULL AND origin IS NULL AND location IS NULL AND quantity IS NULL AND recall_id IS NULL)
    OR (kind = 'recall_closed' AND stage IS NULL AND origin IS NULL AND location IS NULL AND quantity IS NULL AND recall_id IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS trace_events_lookup_idx ON trace_events (barcode, store_id, lot, occurred_at DESC);
CREATE INDEX IF NOT EXISTS trace_events_store_idx ON trace_events (store_id, kind, occurred_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS trace_events_one_recall_close_idx ON trace_events (recall_id) WHERE recall_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS trace_tenants (
  id text PRIMARY KEY,
  name text NOT NULL,
  expiry_warning_days integer NOT NULL DEFAULT 7 CHECK (expiry_warning_days BETWEEN 0 AND 90)
);
INSERT INTO trace_tenants (id, name) VALUES ('pilot', 'FİLE Market · Pilot') ON CONFLICT DO NOTHING;
INSERT INTO trace_tenants (id, name) VALUES
  ('migros', 'Migros'),
  ('macrocenter', 'Macrocenter')
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS trace_stores (
  store_id text PRIMARY KEY,
  tenant_id text NOT NULL REFERENCES trace_tenants(id)
);
ALTER TABLE trace_stores ADD COLUMN IF NOT EXISTS name text;
INSERT INTO trace_stores (store_id, tenant_id) VALUES ('pilot', 'pilot') ON CONFLICT DO NOTHING;
INSERT INTO stores (id, document) VALUES ('f373', jsonb_build_object(
  'name', 'F373 · FİLE Market · Fethiye / Muğla',
  'province', 'Muğla', 'district', 'Fethiye'
)) ON CONFLICT DO NOTHING;
INSERT INTO trace_stores (store_id, tenant_id) VALUES ('f373', 'pilot') ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS trace_platform_settings (
  id boolean PRIMARY KEY CHECK (id),
  default_warning_days integer NOT NULL DEFAULT 7 CHECK (default_warning_days BETWEEN 0 AND 90)
);
INSERT INTO trace_platform_settings (id) VALUES (true) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS trace_warehouses (
  id text PRIMARY KEY,
  store_id text NOT NULL REFERENCES trace_stores(store_id),
  name text NOT NULL
);
INSERT INTO trace_warehouses VALUES ('pilot-depo', 'pilot', 'Pilot Depo') ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS trace_warehouse_lots (
  warehouse_id text NOT NULL REFERENCES trace_warehouses(id),
  barcode text NOT NULL,
  lot text NOT NULL,
  PRIMARY KEY (warehouse_id, barcode, lot)
);
ALTER TABLE trace_events ADD COLUMN IF NOT EXISTS warehouse_id text REFERENCES trace_warehouses(id);

CREATE TABLE IF NOT EXISTS trace_users (
  email text PRIMARY KEY,
  document jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS trace_controls (
  id uuid PRIMARY KEY,
  store_id text NOT NULL,
  warehouse_id text REFERENCES trace_warehouses(id),
  product_id text NOT NULL,
  barcode text NOT NULL,
  lot text NOT NULL,
  product_name text NOT NULL,
  actor text NOT NULL,
  location text NOT NULL,
  checked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  checks jsonb NOT NULL,
  choice text NOT NULL,
  note text NOT NULL,
  followup_of uuid UNIQUE REFERENCES trace_controls(id)
);
CREATE INDEX IF NOT EXISTS trace_controls_lot_idx ON trace_controls (store_id, barcode, lot, checked_at DESC);

CREATE TABLE IF NOT EXISTS trace_reviews (
  control_id uuid PRIMARY KEY REFERENCES trace_controls(id),
  actor text NOT NULL,
  reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  outcome text NOT NULL CHECK (outcome IN ('approve', 'reject', 'recheck')),
  note text NOT NULL
);

CREATE TABLE IF NOT EXISTS trace_admin_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id text REFERENCES trace_tenants(id),
  actor text NOT NULL,
  action text NOT NULL,
  target text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE trace_admin_audit ADD COLUMN IF NOT EXISTS platform boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS trace_mobile_staff_codes (
  tenant_id text NOT NULL REFERENCES trace_tenants(id),
  source text NOT NULL CHECK (source IN ('core', 'trace')),
  email text NOT NULL,
  store_id text NOT NULL,
  code_hash text NOT NULL,
  revision uuid NOT NULL,
  PRIMARY KEY (tenant_id, source, email)
);

CREATE TABLE IF NOT EXISTS notification_subscriptions (
  id text PRIMARY KEY,
  account text NOT NULL,
  account_source text NOT NULL CHECK (account_source IN ('core', 'trace')),
  session_key text NOT NULL,
  endpoint text NOT NULL,
  p256dh text NOT NULL,
  auth text NOT NULL,
  language text NOT NULL CHECK (language IN ('tr', 'en')),
  categories text[] NOT NULL,
  core_stores text[],
  trace_stores text[] NOT NULL,
  tenant_id text,
  warehouse_id text REFERENCES trace_warehouses(id) ON DELETE CASCADE,
  personal boolean NOT NULL,
  mobile boolean NOT NULL,
  target text NOT NULL
);
CREATE INDEX IF NOT EXISTS notification_subscriptions_account_idx ON notification_subscriptions (account, account_source);
CREATE INDEX IF NOT EXISTS notification_subscriptions_session_idx ON notification_subscriptions (session_key);

CREATE TABLE IF NOT EXISTS notification_events (
  id text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notification_deliveries (
  event_id text NOT NULL REFERENCES notification_events(id) ON DELETE CASCADE,
  subscription_id text NOT NULL REFERENCES notification_subscriptions(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('control', 'expiry', 'operation', 'warehouse')),
  expiry_status text,
  attempts integer NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '1 day',
  PRIMARY KEY (event_id, subscription_id)
);
CREATE INDEX IF NOT EXISTS notification_deliveries_ready_idx ON notification_deliveries (available_at);

-- The day on which MU's daily tip was last sent.
CREATE TABLE IF NOT EXISTS notification_tip_day (
  id boolean PRIMARY KEY CHECK (id),
  day date NOT NULL
);

CREATE TABLE IF NOT EXISTS notification_expiry_check (
  id boolean PRIMARY KEY CHECK (id),
  checked_at timestamptz NOT NULL
);

CREATE OR REPLACE FUNCTION queue_notification(event_key text, event_category text, event_store text,
  event_barcode text, event_lot text, event_actor text, event_owners text[], event_warehouse text,
  is_trace boolean, event_expiry_status text DEFAULT NULL) RETURNS void LANGUAGE sql AS $$
  WITH recipients AS MATERIALIZED (
    SELECT ns.id FROM notification_subscriptions ns
    WHERE event_category = ANY(ns.categories)
      AND (ns.account <> 'tester@muterminal.com' OR NOT EXISTS (
        SELECT 1 FROM subscription_stores s WHERE s.store_id = event_store
      ))
      AND ((is_trace IS NOT TRUE AND (ns.core_stores IS NULL OR event_store = ANY(ns.core_stores))) OR
        (is_trace IS NOT FALSE AND event_store = ANY(ns.trace_stores)
          AND ns.tenant_id = COALESCE((SELECT tenant_id FROM trace_stores WHERE store_id = event_store), 'pilot')))
      AND (NOT ns.personal OR ns.account = event_actor OR ns.account = ANY(event_owners))
      AND (ns.warehouse_id IS NULL OR event_warehouse = ns.warehouse_id OR EXISTS (
        SELECT 1 FROM trace_warehouses w JOIN trace_warehouse_lots l ON l.warehouse_id = w.id
        WHERE w.id = ns.warehouse_id AND w.store_id = event_store AND l.lot = event_lot
          AND l.barcode = CASE WHEN event_barcode ~ '^(\d{8}|\d{12,14})$' THEN lpad(event_barcode, 14, '0') ELSE event_barcode END
      ))
    FOR KEY SHARE OF ns
  ), created AS (
    INSERT INTO notification_events (id) SELECT event_key WHERE EXISTS (SELECT 1 FROM recipients)
    ON CONFLICT DO NOTHING RETURNING id
  )
  INSERT INTO notification_deliveries (event_id, subscription_id, category, expiry_status)
  SELECT created.id, recipients.id, event_category, event_expiry_status FROM created CROSS JOIN recipients;
$$;

CREATE OR REPLACE FUNCTION notify_product_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  category text;
  decision jsonb;
  scan_event boolean;
  event_key text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.document->'decisions' IS NOT DISTINCT FROM OLD.document->'decisions'
      AND NEW.document->'proposal' IS NOT DISTINCT FROM OLD.document->'proposal'
      AND NEW.document->>'status' IS NOT DISTINCT FROM OLD.document->>'status' THEN RETURN NEW; END IF;
  END IF;
  decision := NEW.document->'decisions'->-1;
  scan_event := COALESCE(decision->>'source' = 'scan', false) OR NEW.document#>'{proposal,scanCheck}' IS NOT NULL;
  event_key := 'product:' || NEW.id || ':' || txid_current();
  IF scan_event THEN
    PERFORM queue_notification(event_key || ':control', 'control', COALESCE(NEW.store_id, 'pilot'), NEW.barcode, NEW.lot,
      decision->>'actor', ARRAY[decision->>'requestedBy', NEW.document->>'createdBy'], NULL, false);
  END IF;
  category := CASE
    WHEN NEW.document->>'type' IN ('Depo İade', 'Depo Fark', 'Cross-Dock') THEN 'warehouse'
    WHEN NEW.document->>'type' IN ('RKS Blokaj', 'Delist Blokaj', 'Geçici Blokaj') OR (decision IS NOT NULL AND NOT scan_event) THEN 'operation'
  END;
  IF category IS NOT NULL THEN
    PERFORM queue_notification(event_key || ':' || category, category,
      COALESCE(NEW.store_id, 'pilot'), NEW.barcode, NEW.lot,
      decision->>'actor', ARRAY[decision->>'requestedBy', NEW.document->>'createdBy'], NULL, false);
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION notify_trace_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  control trace_controls%ROWTYPE;
BEGIN
  IF TG_TABLE_NAME = 'trace_controls' THEN
    PERFORM queue_notification('control:' || NEW.id, 'control', NEW.store_id, NEW.barcode, NEW.lot, NEW.actor, NULL, NEW.warehouse_id, true);
  ELSIF TG_TABLE_NAME = 'trace_reviews' THEN
    SELECT * INTO control FROM trace_controls WHERE id = NEW.control_id;
    PERFORM queue_notification('review:' || NEW.control_id, 'control', control.store_id, control.barcode, control.lot,
      NEW.actor, ARRAY[control.actor], control.warehouse_id, true);
  ELSE
    PERFORM queue_notification('trace:' || NEW.id, CASE WHEN NEW.kind = 'movement' THEN 'warehouse' ELSE 'operation' END,
      NEW.store_id, NEW.barcode, NEW.lot, NEW.actor, NULL, NEW.warehouse_id, true);
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION revoke_notification_account() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'trace_users' THEN
    DELETE FROM notification_subscriptions WHERE account_source = 'trace' AND account = OLD.email;
  ELSIF TG_OP = 'INSERT' THEN
    DELETE FROM notification_subscriptions WHERE account_source = 'core' AND account = NEW.id;
  ELSE
    DELETE FROM notification_subscriptions WHERE account_source = 'core' AND account = OLD.id;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION notify_warehouse_assignment() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  assignment trace_warehouse_lots%ROWTYPE;
  assignment_store text;
BEGIN
  assignment := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  SELECT store_id INTO assignment_store FROM trace_warehouses WHERE id = assignment.warehouse_id;
  PERFORM queue_notification('assignment:' || md5(jsonb_build_array(assignment.warehouse_id, assignment.barcode,
    assignment.lot, TG_OP, txid_current())::text), 'warehouse', assignment_store, assignment.barcode, assignment.lot,
    NULL, NULL, assignment.warehouse_id, true);
  RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER notification_products AFTER INSERT OR UPDATE ON products FOR EACH ROW EXECUTE FUNCTION notify_product_change();
CREATE OR REPLACE TRIGGER notification_controls AFTER INSERT ON trace_controls FOR EACH ROW EXECUTE FUNCTION notify_trace_change();
CREATE OR REPLACE TRIGGER notification_reviews AFTER INSERT ON trace_reviews FOR EACH ROW EXECUTE FUNCTION notify_trace_change();
CREATE OR REPLACE TRIGGER notification_trace_events AFTER INSERT ON trace_events FOR EACH ROW EXECUTE FUNCTION notify_trace_change();
CREATE OR REPLACE TRIGGER notification_warehouse_assignments AFTER INSERT OR DELETE ON trace_warehouse_lots FOR EACH ROW EXECUTE FUNCTION notify_warehouse_assignment();
CREATE OR REPLACE TRIGGER notification_core_accounts AFTER UPDATE OR DELETE ON accounts FOR EACH ROW EXECUTE FUNCTION revoke_notification_account();
CREATE OR REPLACE TRIGGER notification_trace_accounts AFTER UPDATE OR DELETE ON trace_users FOR EACH ROW EXECUTE FUNCTION revoke_notification_account();
CREATE OR REPLACE TRIGGER notification_password_overrides AFTER INSERT OR UPDATE OR DELETE ON account_password_overrides FOR EACH ROW EXECUTE FUNCTION revoke_notification_account();

WITH legacy AS (
  SELECT p.id, COALESCE(p.store_id, 'pilot') AS store_id, p.barcode, p.lot, p.document->>'name' AS name,
    p.document->'proposal' AS proposal
  FROM products p
  WHERE p.document #>> '{proposal,source}' = 'trace'
    AND p.document #>> '{proposal,id}' ~ '^[0-9a-f]{24}$'
    AND p.barcode IS NOT NULL AND p.lot IS NOT NULL
), copied AS (
  INSERT INTO trace_controls (id, store_id, product_id, barcode, lot, product_name, actor, location, checked_at, checks, choice, note)
  SELECT md5('mu-trace-legacy:' || (proposal->>'id'))::uuid, store_id, id,
    CASE WHEN barcode ~ '^([0-9]{8}|[0-9]{12,14})$' THEN lpad(barcode, 14, '0') ELSE barcode END,
    lot, name, proposal->>'actor', store_id, (proposal->>'time')::timestamptz,
    jsonb_build_object('rks', 'unknown', 'expiryDate', NULL, 'condition', 'unknown', 'expired', NULL, 'legacyChoice', proposal->>'choice'),
    CASE proposal->>'choice' WHEN 'Satılamaz' THEN 'Satılamaz'
      WHEN 'Depo İade' THEN 'Depo iade incelemesi' ELSE 'İncelemeye sevk' END,
    proposal->>'reason'
  FROM legacy
  ON CONFLICT (id) DO NOTHING
  RETURNING id
)
UPDATE products p SET document = p.document - 'proposal'
FROM legacy l
WHERE p.id = l.id AND p.document->'proposal' = l.proposal
  AND EXISTS (SELECT 1 FROM copied c WHERE c.id = md5('mu-trace-legacy:' || (l.proposal->>'id'))::uuid);

CREATE TABLE IF NOT EXISTS contact_messages (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  phone text NOT NULL DEFAULT '',
  email text NOT NULL,
  topic text NOT NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  read_at timestamptz
);
CREATE INDEX IF NOT EXISTS contact_messages_recent_idx ON contact_messages (created_at DESC);

ALTER TABLE subscription_orders ADD COLUMN IF NOT EXISTS payment_notice jsonb;
-- TL amount of a requested package, fixed at the exchange rate of the request.
ALTER TABLE subscription_orders ADD COLUMN IF NOT EXISTS requested_kurus integer CHECK (requested_kurus > 0);
CREATE TABLE IF NOT EXISTS exchange_rates (
  currency text PRIMARY KEY,
  rate numeric(12, 4) NOT NULL CHECK (rate > 0),
  bulletin_date date NOT NULL,
  checked_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE subscription_payments ADD COLUMN IF NOT EXISTS method text NOT NULL DEFAULT 'bank_transfer';
ALTER TABLE subscription_payments ADD COLUMN IF NOT EXISTS account_iban text;
CREATE TABLE IF NOT EXISTS payment_settings (
  id text PRIMARY KEY,
  document jsonb NOT NULL CHECK (jsonb_typeof(document) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by text NOT NULL
);

CREATE TABLE IF NOT EXISTS staff_messages (
  id uuid PRIMARY KEY,
  store_id text NOT NULL,
  sender text NOT NULL,
  sender_name text NOT NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  read_at timestamptz
);
CREATE INDEX IF NOT EXISTS staff_messages_store_idx ON staff_messages (store_id, created_at DESC);

-- MuTerminal Akademi: the built-in courses live in server/academy-courses.json; academy_courses holds what the super admin changed or added.
CREATE TABLE IF NOT EXISTS academy_progress (
  account text NOT NULL,
  course_id text NOT NULL,
  lessons integer[] NOT NULL DEFAULT '{}',
  attempts integer NOT NULL DEFAULT 0,
  best_score integer NOT NULL DEFAULT 0,
  passed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account, course_id)
);
CREATE TABLE IF NOT EXISTS academy_assignments (
  account text NOT NULL,
  course_id text NOT NULL,
  due_date date,
  assigned_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account, course_id)
);
CREATE TABLE IF NOT EXISTS academy_certificates (
  id text PRIMARY KEY,
  account text NOT NULL,
  award text NOT NULL, -- course id or track name
  holder text NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (account, award)
);
-- A started exam: the drawn questions, their option order and the deadline. Visitors have no account.
CREATE TABLE IF NOT EXISTS academy_exams (
  id uuid PRIMARY KEY,
  account text,
  course_id text NOT NULL,
  questions jsonb NOT NULL,
  expires_at timestamptz NOT NULL,
  submitted_at timestamptz,
  score integer
);
CREATE INDEX IF NOT EXISTS academy_exams_account_idx ON academy_exams (account, course_id);
CREATE TABLE IF NOT EXISTS academy_missions (
  account text NOT NULL,
  mission_id text NOT NULL,
  stars integer NOT NULL CHECK (stars BETWEEN 0 AND 3),
  plays integer NOT NULL DEFAULT 1,
  PRIMARY KEY (account, mission_id)
);
ALTER TABLE academy_exams ADD COLUMN IF NOT EXISTS pass_mark integer NOT NULL DEFAULT 70;
ALTER TABLE academy_exams ADD COLUMN IF NOT EXISTS wrong integer[];
ALTER TABLE academy_certificates ADD COLUMN IF NOT EXISTS company text;
ALTER TABLE academy_certificates ADD COLUMN IF NOT EXISTS score integer;
ALTER TABLE academy_certificates ADD COLUMN IF NOT EXISTS revoked_at timestamptz;
-- A null document means the built-in text of the course.
CREATE TABLE IF NOT EXISTS academy_courses (
  id text PRIMARY KEY,
  document jsonb,
  status text NOT NULL CHECK (status IN ('draft', 'published', 'archived')),
  revision integer NOT NULL,
  updated_by text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE IF NOT EXISTS academy_course_versions (
  course_id text NOT NULL,
  revision integer NOT NULL,
  document jsonb,
  status text NOT NULL,
  updated_by text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (course_id, revision)
);
CREATE TABLE IF NOT EXISTS academy_settings (
  id boolean PRIMARY KEY CHECK (id),
  document jsonb NOT NULL,
  updated_by text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE IF NOT EXISTS academy_personal (
  account text NOT NULL,
  course_id text NOT NULL,
  favourite boolean NOT NULL DEFAULT false,
  note text NOT NULL DEFAULT '',
  rating integer CHECK (rating BETWEEN 1 AND 5),
  comment text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account, course_id)
);
-- Akademi 2.0 replaced the first twelve courses. Passed exams, assignments and certificates move to the matching course; its lessons are new.
CREATE OR REPLACE FUNCTION academy_new_course(old text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT COALESCE('{"AK-001":"P01","AK-002":"P02","AK-003":"P03","AK-004":"P04","AK-005":"P05","AK-006":"P06","AK-007":"P07","AK-008":"Y08","AK-009":"P09","AK-010":"Y11","AK-011":"P10","AK-012":"P12"}'::jsonb ->> old, old)
$$;
INSERT INTO academy_progress (account, course_id, attempts, best_score, passed_at, updated_at)
  SELECT account, academy_new_course(course_id), attempts, best_score, passed_at, updated_at FROM academy_progress WHERE course_id LIKE 'AK-%'
  ON CONFLICT DO NOTHING;
DELETE FROM academy_progress WHERE course_id LIKE 'AK-%';
INSERT INTO academy_assignments (account, course_id, due_date, assigned_by, created_at)
  SELECT account, academy_new_course(course_id), due_date, assigned_by, created_at FROM academy_assignments WHERE course_id LIKE 'AK-%'
  ON CONFLICT DO NOTHING;
DELETE FROM academy_assignments WHERE course_id LIKE 'AK-%';
UPDATE academy_certificates SET award = academy_new_course(award) WHERE award LIKE 'AK-%'
  AND NOT EXISTS (SELECT 1 FROM academy_certificates newer WHERE newer.account = academy_certificates.account AND newer.award = academy_new_course(academy_certificates.award));
DELETE FROM academy_exams WHERE course_id LIKE 'AK-%' AND submitted_at IS NULL;
UPDATE academy_exams SET course_id = academy_new_course(course_id) WHERE course_id LIKE 'AK-%';
