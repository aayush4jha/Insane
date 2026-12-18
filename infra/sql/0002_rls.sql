-- Row Level Security for every tenant-scoped table.
-- Convention: the app sets `app.organization_id` and `app.user_id` per request via
--   select set_config('app.organization_id', $1, true);
--   select set_config('app.user_id',         $2, true);
-- Service-role connections (agent worker, migration runner, admin backfills) run with
-- role `app_service` which BYPASSRLS.

-- ---------- Roles ----------

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'app_user') then
    create role app_user nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'app_service') then
    create role app_service nologin bypassrls;
  end if;
end $$;

-- Helper: current org from session var (null if unset).
create or replace function app_current_org() returns uuid
language sql stable as $$
  select nullif(current_setting('app.organization_id', true), '')::uuid
$$;

create or replace function app_current_user() returns uuid
language sql stable as $$
  select nullif(current_setting('app.user_id', true), '')::uuid
$$;

-- ---------- Enable RLS and policies ----------

-- Users: a user can only read their own row.
alter table users enable row level security;
create policy users_self_select on users for select
  using (id = app_current_user());
create policy users_self_update on users for update
  using (id = app_current_user()) with check (id = app_current_user());

-- Organizations: readable only if the caller is a member.
alter table organizations enable row level security;
create policy orgs_member_select on organizations for select
  using (
    id = app_current_org()
    and exists (
      select 1 from organization_members m
      where m.organization_id = organizations.id and m.user_id = app_current_user()
    )
  );

-- Organization members: readable by members of the same org.
alter table organization_members enable row level security;
create policy members_same_org on organization_members for select
  using (organization_id = app_current_org());
create policy members_admin_write on organization_members for all
  using (
    organization_id = app_current_org()
    and exists (
      select 1 from organization_members m
      where m.organization_id = organization_members.organization_id
        and m.user_id = app_current_user()
        and m.role in ('owner','admin')
    )
  );

-- Every org-scoped table gets a symmetric policy.
-- Macro expanded manually because plpgsql DO-block policy creation is clunky to review.

-- subscriptions
alter table subscriptions enable row level security;
create policy subs_org_rw on subscriptions for all
  using (organization_id = app_current_org())
  with check (organization_id = app_current_org());

-- invoices (read-only for org members)
alter table invoices enable row level security;
create policy invoices_org_select on invoices for select
  using (organization_id = app_current_org());

-- ai_employees
alter table ai_employees enable row level security;
create policy employees_org_rw on ai_employees for all
  using (organization_id = app_current_org())
  with check (organization_id = app_current_org());

-- employee_versions (scoped via parent employee)
alter table employee_versions enable row level security;
create policy employee_versions_org_rw on employee_versions for all
  using (exists (
    select 1 from ai_employees e
    where e.id = employee_versions.employee_id
      and e.organization_id = app_current_org()
  ));

-- employee_tools
alter table employee_tools enable row level security;
create policy employee_tools_org_rw on employee_tools for all
  using (exists (
    select 1 from ai_employees e
    where e.id = employee_tools.employee_id
      and e.organization_id = app_current_org()
  ));

-- employee_knowledge
alter table employee_knowledge enable row level security;
create policy employee_knowledge_org_rw on employee_knowledge for all
  using (exists (
    select 1 from ai_employees e
    where e.id = employee_knowledge.employee_id
      and e.organization_id = app_current_org()
  ));

-- conversations
alter table conversations enable row level security;
create policy conversations_org_rw on conversations for all
  using (organization_id = app_current_org())
  with check (organization_id = app_current_org());

-- messages
alter table messages enable row level security;
create policy messages_org_rw on messages for all
  using (organization_id = app_current_org())
  with check (organization_id = app_current_org());

-- agent_sessions
alter table agent_sessions enable row level security;
create policy sessions_org_rw on agent_sessions for all
  using (organization_id = app_current_org())
  with check (organization_id = app_current_org());

-- approval_requests
alter table approval_requests enable row level security;
create policy approvals_org_rw on approval_requests for all
  using (organization_id = app_current_org())
  with check (organization_id = app_current_org());

-- knowledge_bases
alter table knowledge_bases enable row level security;
create policy kb_org_rw on knowledge_bases for all
  using (organization_id = app_current_org())
  with check (organization_id = app_current_org());

-- documents
alter table documents enable row level security;
create policy documents_org_rw on documents for all
  using (organization_id = app_current_org())
  with check (organization_id = app_current_org());

-- document_chunks
alter table document_chunks enable row level security;
create policy chunks_org_rw on document_chunks for all
  using (organization_id = app_current_org())
  with check (organization_id = app_current_org());

-- integrations (metadata readable; credentials are service-only)
alter table integrations enable row level security;
create policy integrations_org_rw on integrations for all
  using (organization_id = app_current_org())
  with check (organization_id = app_current_org());

-- integration_credentials: NEVER readable by app_user role. Service-only.
alter table integration_credentials enable row level security;
create policy integration_credentials_no_direct on integration_credentials for all
  using (false);

-- workflows / versions / executions
alter table workflows enable row level security;
create policy wf_org_rw on workflows for all
  using (organization_id = app_current_org())
  with check (organization_id = app_current_org());

alter table workflow_versions enable row level security;
create policy wf_versions_org_rw on workflow_versions for all
  using (exists (
    select 1 from workflows w
    where w.id = workflow_versions.workflow_id
      and w.organization_id = app_current_org()
  ));

alter table workflow_executions enable row level security;
create policy wf_exec_org_rw on workflow_executions for all
  using (organization_id = app_current_org())
  with check (organization_id = app_current_org());

-- leads / customers / appointments / tickets
alter table leads enable row level security;
create policy leads_org_rw on leads for all
  using (organization_id = app_current_org())
  with check (organization_id = app_current_org());

alter table customers enable row level security;
create policy customers_org_rw on customers for all
  using (organization_id = app_current_org())
  with check (organization_id = app_current_org());

alter table appointments enable row level security;
create policy appts_org_rw on appointments for all
  using (organization_id = app_current_org())
  with check (organization_id = app_current_org());

alter table support_tickets enable row level security;
create policy tickets_org_rw on support_tickets for all
  using (organization_id = app_current_org())
  with check (organization_id = app_current_org());

-- usage_records (read by org members, write only by service)
alter table usage_records enable row level security;
create policy usage_org_select on usage_records for select
  using (organization_id = app_current_org());

-- audit_logs (read by admins/owners only)
alter table audit_logs enable row level security;
create policy audit_admin_select on audit_logs for select
  using (
    organization_id = app_current_org()
    and exists (
      select 1 from organization_members m
      where m.organization_id = audit_logs.organization_id
        and m.user_id = app_current_user()
        and m.role in ('owner','admin')
    )
  );

-- notifications (own org, own user)
alter table notifications enable row level security;
create policy notifs_self on notifications for all
  using (
    organization_id = app_current_org()
    and (user_id is null or user_id = app_current_user())
  );

-- ---------- Grants ----------

grant usage on schema public to app_user, app_service;
grant select, insert, update, delete on all tables in schema public to app_user, app_service;
grant usage, select on all sequences in schema public to app_user, app_service;

alter default privileges in schema public grant select, insert, update, delete on tables to app_user, app_service;
alter default privileges in schema public grant usage, select on sequences to app_user, app_service;
