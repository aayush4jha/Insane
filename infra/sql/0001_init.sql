-- Workforce AI — core schema
-- Multi-tenant. Every tenant-scoped table carries organization_id.
-- RLS policies are in 0002_rls.sql.

create extension if not exists "uuid-ossp";
create extension if not exists "pgcrypto";
create extension if not exists "citext";
create extension if not exists "vector";
create extension if not exists "pg_trgm";

-- ---------- Users & orgs ----------

create table users (
  id uuid primary key default uuid_generate_v4(),
  email citext unique not null,
  full_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table organizations (
  id uuid primary key default uuid_generate_v4(),
  slug text unique not null,
  name text not null,
  industry text,
  country text default 'IN',
  logo_url text,
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create type org_role as enum ('owner', 'admin', 'manager', 'employee', 'analyst');

create table organization_members (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null references organizations(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  role org_role not null default 'employee',
  invited_by uuid references users(id),
  invited_at timestamptz,
  joined_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

create index idx_org_members_user on organization_members(user_id);

-- ---------- Plans & billing ----------

create table plans (
  id uuid primary key default uuid_generate_v4(),
  code text unique not null,                -- starter, growth, business, enterprise
  name text not null,
  monthly_price_inr integer not null,
  monthly_price_usd integer,
  limits jsonb not null default '{}'::jsonb,  -- { max_employees, monthly_messages, monthly_tokens, ... }
  features jsonb not null default '{}'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create type subscription_status as enum ('trialing', 'active', 'past_due', 'canceled', 'paused');

create table subscriptions (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null unique references organizations(id) on delete cascade,
  plan_id uuid not null references plans(id),
  status subscription_status not null default 'trialing',
  trial_ends_at timestamptz,
  current_period_start timestamptz,
  current_period_end timestamptz,
  provider text,                  -- razorpay | stripe
  provider_subscription_id text,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table invoices (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null references organizations(id) on delete cascade,
  subscription_id uuid references subscriptions(id),
  amount_inr integer not null,
  status text not null,
  provider_invoice_id text,
  issued_at timestamptz not null default now(),
  paid_at timestamptz,
  pdf_url text
);

create index idx_invoices_org on invoices(organization_id, issued_at desc);

-- ---------- AI employees ----------

create type employee_status as enum ('draft', 'active', 'paused', 'archived');

create table ai_employees (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  role text not null,                  -- "AI Sales Executive" etc.
  department text,
  avatar_url text,
  description text,
  template_code text,                  -- if cloned from marketplace: sales_executive, support_exec, ...
  status employee_status not null default 'draft',
  current_version_id uuid,             -- FK set after first version insert
  created_by uuid references users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);

create index idx_employees_org on ai_employees(organization_id) where status != 'archived';

-- Versioned configuration. Every edit creates a new version; current_version_id on ai_employees points to the live one.
create table employee_versions (
  id uuid primary key default uuid_generate_v4(),
  employee_id uuid not null references ai_employees(id) on delete cascade,
  version_number integer not null,
  instructions text not null,                   -- system prompt / operating procedures
  model text not null,                           -- "anthropic/claude-sonnet-5-5"
  temperature numeric(3,2) not null default 0.3,
  max_tokens integer not null default 2048,
  responsibilities text[],
  restrictions text[],
  success_criteria text,
  created_by uuid references users(id),
  created_at timestamptz not null default now(),
  unique (employee_id, version_number)
);

alter table ai_employees add constraint ai_employees_current_version_fk
  foreign key (current_version_id) references employee_versions(id) deferrable initially deferred;

-- ---------- Conversations & messages ----------

create type channel as enum ('web_chat', 'whatsapp', 'email', 'voice', 'api', 'internal');
create type message_role as enum ('user', 'assistant', 'system', 'tool');

create table conversations (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null references organizations(id) on delete cascade,
  employee_id uuid not null references ai_employees(id) on delete cascade,
  channel channel not null,
  external_id text,                          -- WhatsApp message id, call id, email thread id
  contact_name text,
  contact_identifier text,                   -- phone, email, anonymous web id
  status text not null default 'open',       -- open | escalated | closed
  escalated_to uuid references users(id),
  summary text,
  sentiment text,
  started_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  closed_at timestamptz,
  metadata jsonb not null default '{}'::jsonb
);

create index idx_conv_org_recent on conversations(organization_id, last_message_at desc);
create index idx_conv_employee on conversations(employee_id, last_message_at desc);

create table messages (
  id uuid primary key default uuid_generate_v4(),
  conversation_id uuid not null references conversations(id) on delete cascade,
  organization_id uuid not null references organizations(id) on delete cascade,
  role message_role not null,
  content text,                      -- plain text; richer formats go in metadata
  tool_call jsonb,                   -- { name, args, result, approval_id? } for role=tool or assistant tool-call step
  tokens_input integer,
  tokens_output integer,
  latency_ms integer,
  created_at timestamptz not null default now()
);

create index idx_msg_conv on messages(conversation_id, created_at);

-- ---------- Agent execution tracing ----------

create table agent_sessions (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null references organizations(id) on delete cascade,
  employee_id uuid not null references ai_employees(id),
  conversation_id uuid references conversations(id),
  version_id uuid references employee_versions(id),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running',    -- running | completed | failed | awaiting_approval
  error text,
  total_tokens integer not null default 0,
  total_cost_usd numeric(10,6) not null default 0,
  iterations integer not null default 0,
  trace jsonb                                -- full step-by-step trace for debugging
);

create index idx_sessions_org on agent_sessions(organization_id, started_at desc);

create table approval_requests (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null references organizations(id) on delete cascade,
  session_id uuid not null references agent_sessions(id) on delete cascade,
  employee_id uuid not null references ai_employees(id),
  tool_code text not null,
  tool_args jsonb not null,
  reason text,
  status text not null default 'pending',    -- pending | approved | rejected | expired
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references users(id),
  expires_at timestamptz not null default now() + interval '24 hours'
);

create index idx_approvals_org_pending on approval_requests(organization_id) where status = 'pending';

-- ---------- Knowledge base ----------

create table knowledge_bases (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  description text,
  created_by uuid references users(id),
  created_at timestamptz not null default now()
);

create type document_source as enum ('upload', 'url', 'faq', 'manual');
create type document_status as enum ('pending', 'parsing', 'embedding', 'ready', 'failed');

create table documents (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null references organizations(id) on delete cascade,
  knowledge_base_id uuid not null references knowledge_bases(id) on delete cascade,
  source document_source not null,
  title text not null,
  source_url text,                   -- for url ingestion
  storage_key text,                  -- for uploads (S3/Supabase storage path)
  mime_type text,
  size_bytes bigint,
  status document_status not null default 'pending',
  error text,
  checksum text,
  created_by uuid references users(id),
  created_at timestamptz not null default now(),
  ready_at timestamptz
);

create index idx_docs_kb on documents(knowledge_base_id, created_at desc);

create table document_chunks (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null references organizations(id) on delete cascade,
  document_id uuid not null references documents(id) on delete cascade,
  knowledge_base_id uuid not null references knowledge_bases(id) on delete cascade,
  chunk_index integer not null,
  content text not null,
  token_count integer,
  embedding vector(1536),             -- matches text-embedding-3-small; swap if changing default
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index idx_chunks_doc on document_chunks(document_id, chunk_index);
create index idx_chunks_embedding on document_chunks
  using ivfflat (embedding vector_cosine_ops) with (lists = 100);

-- ---------- Integrations ----------

create type integration_status as enum ('connected', 'error', 'disconnected', 'needs_reauth');

create table integrations (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null references organizations(id) on delete cascade,
  provider text not null,              -- gmail, google_calendar, whatsapp, hubspot, salesforce, shopify, razorpay, stripe, slack, outlook
  display_name text,
  status integration_status not null default 'disconnected',
  external_account_id text,
  metadata jsonb not null default '{}'::jsonb,
  last_synced_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index uq_integration_provider_account
  on integrations(organization_id, provider, external_account_id)
  where external_account_id is not null;

-- Credentials stored encrypted at app layer (e.g. pgcrypto PGP_SYM_ENCRYPT or KMS).
-- The DB stores ciphertext only. Access is service-role only; see RLS.
create table integration_credentials (
  integration_id uuid primary key references integrations(id) on delete cascade,
  organization_id uuid not null references organizations(id) on delete cascade,
  encrypted_access_token bytea,
  encrypted_refresh_token bytea,
  token_type text,
  scopes text[],
  expires_at timestamptz,
  updated_at timestamptz not null default now()
);

-- Now that knowledge_bases and integrations exist, join tables scoping employees to them.
create table employee_tools (
  id uuid primary key default uuid_generate_v4(),
  employee_id uuid not null references ai_employees(id) on delete cascade,
  tool_code text not null,                      -- "gmail.send", "calendar.create_event", "crm.create_lead"
  integration_id uuid references integrations(id),
  config jsonb not null default '{}'::jsonb,
  requires_approval boolean not null default false,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  unique (employee_id, tool_code)
);

create table employee_knowledge (
  employee_id uuid not null references ai_employees(id) on delete cascade,
  knowledge_base_id uuid not null references knowledge_bases(id) on delete cascade,
  primary key (employee_id, knowledge_base_id)
);

-- ---------- Workflows ----------

create table workflows (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  description text,
  status text not null default 'draft',   -- draft | active | paused
  current_version_id uuid,
  created_by uuid references users(id),
  created_at timestamptz not null default now()
);

create table workflow_versions (
  id uuid primary key default uuid_generate_v4(),
  workflow_id uuid not null references workflows(id) on delete cascade,
  version_number integer not null,
  graph jsonb not null,                   -- { nodes: [...], edges: [...] } from React Flow
  created_by uuid references users(id),
  created_at timestamptz not null default now(),
  unique (workflow_id, version_number)
);

alter table workflows add constraint workflows_current_version_fk
  foreign key (current_version_id) references workflow_versions(id) deferrable initially deferred;

create type workflow_run_status as enum ('queued', 'running', 'succeeded', 'failed', 'awaiting_approval');

create table workflow_executions (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null references organizations(id) on delete cascade,
  workflow_id uuid not null references workflows(id) on delete cascade,
  version_id uuid references workflow_versions(id),
  trigger_source text,
  trigger_payload jsonb,
  status workflow_run_status not null default 'queued',
  started_at timestamptz,
  finished_at timestamptz,
  node_trace jsonb,
  error text
);

create index idx_wf_exec_org on workflow_executions(organization_id, status, started_at desc);

-- ---------- CRM-ish objects ----------

create table leads (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text,
  email text,
  phone text,
  source text,
  score integer,
  status text not null default 'new',    -- new | qualified | hot | warm | cold | lost | won
  owner_user_id uuid references users(id),
  owner_employee_id uuid references ai_employees(id),
  attributes jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_leads_org_status on leads(organization_id, status);

create table customers (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null references organizations(id) on delete cascade,
  display_name text,
  email text,
  phone text,
  external_id text,
  attributes jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table appointments (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null references organizations(id) on delete cascade,
  customer_id uuid references customers(id),
  employee_id uuid references ai_employees(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  calendar_event_id text,
  status text not null default 'scheduled',
  notes text,
  created_at timestamptz not null default now()
);

create table support_tickets (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null references organizations(id) on delete cascade,
  customer_id uuid references customers(id),
  subject text,
  priority text default 'normal',
  status text not null default 'open',
  assigned_user_id uuid references users(id),
  assigned_employee_id uuid references ai_employees(id),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

-- ---------- Usage metering ----------

create table usage_records (
  id bigserial primary key,
  organization_id uuid not null references organizations(id) on delete cascade,
  employee_id uuid references ai_employees(id),
  kind text not null,                       -- llm_tokens | embedding_tokens | voice_minutes | whatsapp_conversations | tool_call
  provider text,
  model text,
  quantity numeric not null,
  cost_usd numeric(12,6) not null default 0,
  cost_inr numeric(12,2) not null default 0,
  reference_id uuid,                        -- conversation_id / session_id
  created_at timestamptz not null default now()
);

create index idx_usage_org_time on usage_records(organization_id, created_at desc);

-- ---------- Audit & notifications ----------

create table audit_logs (
  id bigserial primary key,
  organization_id uuid references organizations(id) on delete set null,
  user_id uuid references users(id),
  action text not null,
  entity_type text,
  entity_id uuid,
  diff jsonb,
  ip_address inet,
  user_agent text,
  created_at timestamptz not null default now()
);
create index idx_audit_org_time on audit_logs(organization_id, created_at desc);

create table notifications (
  id uuid primary key default uuid_generate_v4(),
  organization_id uuid not null references organizations(id) on delete cascade,
  user_id uuid references users(id),
  kind text not null,
  title text not null,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table platform_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

-- ---------- Seed: plans ----------

insert into plans (code, name, monthly_price_inr, monthly_price_usd, limits, features) values
  ('starter',  'Starter',     2499,  29,  '{"max_employees":2,"monthly_messages":5000,"monthly_tokens":2000000}',    '{"workflows":false,"voice":false,"approvals":false}'),
  ('growth',   'Growth',      7999,  99,  '{"max_employees":5,"monthly_messages":25000,"monthly_tokens":15000000}', '{"workflows":true,"voice":false,"approvals":true}'),
  ('business', 'Business',   19999, 249,  '{"max_employees":15,"monthly_messages":120000,"monthly_tokens":80000000}','{"workflows":true,"voice":true,"approvals":true}'),
  ('enterprise','Enterprise', 0,     0,   '{"max_employees":null,"monthly_messages":null,"monthly_tokens":null}',  '{"workflows":true,"voice":true,"approvals":true,"sso":true,"dedicated_support":true}')
on conflict (code) do nothing;
