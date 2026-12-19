-- Per-employee WhatsApp routing: which phone number id maps to which employee.
-- One org can have multiple WABA numbers, but each employee owns at most one.
create table whatsapp_numbers (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null references organizations(id) on delete cascade,
  employee_id uuid not null references ai_employees(id) on delete cascade,
  phone_number_id text not null,                 -- from Meta: used in webhook payload + outbound URL
  display_phone_number text,                      -- "+91 98..."
  access_token_encrypted bytea,                   -- per-number token; prod uses KMS/envelope encryption
  verify_token text not null,                     -- must match what you register with Meta
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (phone_number_id),
  unique (employee_id)
);

alter table whatsapp_numbers enable row level security;
create policy whatsapp_org_rw on whatsapp_numbers for all
  using (organization_id = app_current_org())
  with check (organization_id = app_current_org());

-- Public lookups by phone_number_id (and verify_token on the hub.challenge path)
-- go via service-role (bypassrls) in the webhook route.
