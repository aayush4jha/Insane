-- Public web-chat widget config per employee.
create table widgets (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null references organizations(id) on delete cascade,
  employee_id uuid not null unique references ai_employees(id) on delete cascade,
  public_key text unique not null,              -- goes into the embed snippet; harmless to leak
  welcome_message text not null default 'Hi! How can I help?',
  accent_color text not null default '#111827',
  allowed_origins text[] not null default '{}'::text[],    -- empty = allow any
  enabled boolean not null default true,
  rate_limit_per_minute integer not null default 20,
  created_at timestamptz not null default now()
);

alter table widgets enable row level security;
create policy widgets_org_rw on widgets for all
  using (organization_id = app_current_org())
  with check (organization_id = app_current_org());

-- Public lookups by public_key go through service-role connections
-- (bypassrls), gated by the key itself in the SQL. No additional policy needed.
