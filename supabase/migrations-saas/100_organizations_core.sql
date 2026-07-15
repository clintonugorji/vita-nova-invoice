-- ============================================================
-- 100 — SaaS Phase 2: organizations core (STAGING ONLY for now)
-- Tenancy tables, plan catalog, subscriptions, invitations,
-- platform admins, per-org document counters, and the helpers
-- RLS v2 (migration 101) builds on. Idempotent.
-- ============================================================

-- ── Organizations (tenants) ─────────────────────────────────
CREATE TABLE IF NOT EXISTS organizations (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name            TEXT NOT NULL,
  slug            TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$'),
  -- per-company branding / documents
  logo_url        TEXT,
  invoice_prefix  TEXT NOT NULL DEFAULT 'INV',
  receipt_prefix  TEXT NOT NULL DEFAULT 'RCP',
  email_sender_name TEXT,
  support_email   TEXT,
  address         TEXT,
  phone           TEXT,
  website         TEXT,
  -- bank details printed on invoices/receipts
  bank_name       TEXT,
  account_name    TEXT,
  account_number  TEXT,
  sort_code       TEXT,
  default_vat_rate NUMERIC(5,2) NOT NULL DEFAULT 7.5 CHECK (default_vat_rate >= 0 AND default_vat_rate <= 100),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS organizations_updated_at ON organizations;
CREATE TRIGGER organizations_updated_at BEFORE UPDATE ON organizations
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ── Profiles join their org; 'owner' role added ─────────────
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES organizations(id);
ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE profiles ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('owner', 'admin', 'staff'));
CREATE INDEX IF NOT EXISTS idx_profiles_org ON profiles(org_id);

-- ── Tenancy helpers (RLS v2 building blocks) ────────────────
-- SECURITY DEFINER so they can read profiles regardless of the
-- caller's RLS; wrapped in (select ...) at call sites for initplan.
CREATE OR REPLACE FUNCTION current_org_id()
RETURNS UUID AS $$
  SELECT org_id FROM profiles WHERE id = (SELECT auth.uid());
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION is_org_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE id = (SELECT auth.uid()) AND role IN ('owner', 'admin')
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE EXECUTE ON FUNCTION current_org_id() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION is_org_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION current_org_id() TO authenticated;
GRANT EXECUTE ON FUNCTION is_org_admin() TO authenticated;

-- ── Platform (super-admin) operators ────────────────────────
-- Server-side super-admin dashboard uses the service role; this table
-- records WHO is allowed to use it. Not referenced by tenant RLS.
CREATE TABLE IF NOT EXISTS platform_admins (
  user_id    UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE platform_admins ENABLE ROW LEVEL SECURITY;
-- No policies: invisible to anon/authenticated; service role only.

-- ── Plan catalog (approved pricing, NGN/month) ──────────────
CREATE TABLE IF NOT EXISTS plans (
  code               TEXT PRIMARY KEY,
  name               TEXT NOT NULL,
  price_ngn          NUMERIC(12,2) NOT NULL CHECK (price_ngn >= 0),
  max_users          INTEGER,          -- NULL = unlimited
  max_invoices_month INTEGER,
  max_clients        INTEGER,
  paystack_plan_code TEXT,             -- filled in once Paystack plans are created
  is_public          BOOLEAN NOT NULL DEFAULT TRUE,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO plans (code, name, price_ngn, max_users, max_invoices_month, max_clients, is_public) VALUES
  ('starter',    'Starter',    10000, 2,    50,   200,  TRUE),
  ('growth',     'Growth',     25000, 5,    250,  1000, TRUE),
  ('business',   'Business',   65000, 15,   1000, NULL, TRUE),
  ('enterprise', 'Enterprise', 0,     NULL, NULL, NULL, TRUE),   -- custom pricing, billed off-platform
  ('founder',    'Founder',    0,     NULL, NULL, NULL, FALSE)   -- Vita Nova (tenant #1), business-level access, free
ON CONFLICT (code) DO NOTHING;

ALTER TABLE plans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS plans_select ON plans;
CREATE POLICY plans_select ON plans FOR SELECT TO authenticated USING (TRUE);
-- writes: service role only (no insert/update/delete policies)

-- ── Subscriptions (one active per org) ──────────────────────
CREATE TABLE IF NOT EXISTS subscriptions (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id                UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  plan_code             TEXT NOT NULL REFERENCES plans(code),
  status                TEXT NOT NULL DEFAULT 'trialing'
    CHECK (status IN ('trialing','active','past_due','canceled')),
  trial_ends_at         TIMESTAMPTZ,
  current_period_end    TIMESTAMPTZ,
  paystack_customer_code     TEXT,
  paystack_subscription_code TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_subscriptions_org_unique ON subscriptions(org_id);

DROP TRIGGER IF EXISTS subscriptions_updated_at ON subscriptions;
CREATE TRIGGER subscriptions_updated_at BEFORE UPDATE ON subscriptions
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS subscriptions_select ON subscriptions;
CREATE POLICY subscriptions_select ON subscriptions
  FOR SELECT TO authenticated USING (org_id = (SELECT current_org_id()));
-- writes: Paystack webhook + super-admin, both via service role only

-- ── Billing events (webhook idempotency ledger) ─────────────
CREATE TABLE IF NOT EXISTS billing_events (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        UUID REFERENCES organizations(id) ON DELETE SET NULL,
  paystack_event TEXT NOT NULL,
  paystack_ref   TEXT,
  payload        JSONB NOT NULL,
  processed_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- same Paystack event delivered twice must be a no-op
CREATE UNIQUE INDEX IF NOT EXISTS idx_billing_events_dedupe
  ON billing_events(paystack_event, paystack_ref) WHERE paystack_ref IS NOT NULL;
ALTER TABLE billing_events ENABLE ROW LEVEL SECURITY;
-- No policies: service role (webhook handler) only.

-- ── Invitations ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS organization_invitations (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  email       TEXT NOT NULL,
  role        TEXT NOT NULL DEFAULT 'staff' CHECK (role IN ('admin','staff')),
  token       UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  invited_by  UUID REFERENCES profiles(id),
  expires_at  TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '7 days',
  accepted_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- one live invitation per email per org
CREATE UNIQUE INDEX IF NOT EXISTS idx_invitations_org_email_open
  ON organization_invitations(org_id, lower(email)) WHERE accepted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_invitations_org ON organization_invitations(org_id);

ALTER TABLE organization_invitations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS invitations_select ON organization_invitations;
DROP POLICY IF EXISTS invitations_insert ON organization_invitations;
DROP POLICY IF EXISTS invitations_delete ON organization_invitations;
CREATE POLICY invitations_select ON organization_invitations
  FOR SELECT TO authenticated
  USING (org_id = (SELECT current_org_id()) AND (SELECT is_org_admin()));
CREATE POLICY invitations_insert ON organization_invitations
  FOR INSERT TO authenticated
  WITH CHECK (org_id = (SELECT current_org_id()) AND (SELECT is_org_admin()));
CREATE POLICY invitations_delete ON organization_invitations
  FOR DELETE TO authenticated
  USING (org_id = (SELECT current_org_id()) AND (SELECT is_org_admin()));
-- acceptance happens in a server route with the service role (token lookup)

-- ── Organizations RLS ───────────────────────────────────────
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS organizations_select ON organizations;
DROP POLICY IF EXISTS organizations_update ON organizations;
CREATE POLICY organizations_select ON organizations
  FOR SELECT TO authenticated USING (id = (SELECT current_org_id()));
CREATE POLICY organizations_update ON organizations
  FOR UPDATE TO authenticated
  USING (id = (SELECT current_org_id()) AND (SELECT is_org_admin()));
-- creation happens at signup via a server route (service role)

-- ── Per-org document counters ───────────────────────────────
-- Replaces the global invoice_seq/receipt_seq: each org numbers its
-- own documents per year (INV-2026-0001 restarts per tenant).
CREATE TABLE IF NOT EXISTS org_counters (
  org_id       UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  counter_type TEXT NOT NULL CHECK (counter_type IN ('invoice','receipt')),
  year         INTEGER NOT NULL,
  value        BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (org_id, counter_type, year)
);
ALTER TABLE org_counters ENABLE ROW LEVEL SECURITY;
-- No policies: only the numbering triggers (SECURITY DEFINER) touch this.

CREATE OR REPLACE FUNCTION next_org_number(p_org UUID, p_type TEXT)
RETURNS BIGINT AS $$
  INSERT INTO org_counters (org_id, counter_type, year, value)
  VALUES (p_org, p_type, EXTRACT(YEAR FROM NOW())::INT, 1)
  ON CONFLICT (org_id, counter_type, year)
  DO UPDATE SET value = org_counters.value + 1
  RETURNING value;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE EXECUTE ON FUNCTION next_org_number(UUID, TEXT) FROM PUBLIC, anon, authenticated;

-- ── Seed tenant #1: Vita Nova on the founder plan ───────────
INSERT INTO organizations (name, slug, email_sender_name, support_email,
                           address, phone, bank_name, account_name, account_number)
VALUES ('Vita Nova Group', 'vita-nova', 'Vita Nova Group', 'info@vitanovagroup.ng',
        'No.8, Lake Chad Crescent, Maitama, Abuja.', '+2348088880619',
        'Lotus Bank', 'VITA NOVA GENERAL ENTERPRISES', '1009179526')
ON CONFLICT (slug) DO NOTHING;

INSERT INTO subscriptions (org_id, plan_code, status)
SELECT id, 'founder', 'active' FROM organizations WHERE slug = 'vita-nova'
ON CONFLICT DO NOTHING;
