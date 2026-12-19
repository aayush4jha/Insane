import { notFound } from "next/navigation";
import Link from "next/link";
import { serviceQuery } from "@/lib/db";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import SuspendButton from "./suspend-button";

interface Org {
  id: string;
  slug: string;
  name: string;
  industry: string | null;
  country: string | null;
  created_at: string;
  deleted_at: string | null;
}

interface Member {
  user_id: string;
  email: string;
  full_name: string | null;
  role: string;
  joined_at: string;
}

interface Employee {
  id: string;
  name: string;
  role: string;
  status: string;
  created_at: string;
}

export default async function AdminOrgDetailPage({
  params,
}: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const orgs = await serviceQuery<Org>(
    `select id, slug, name, industry, country, created_at::text, deleted_at::text
       from organizations where id = $1`,
    [id],
  );
  const org = orgs[0];
  if (!org) notFound();

  const [members, employees, counts] = await Promise.all([
    serviceQuery<Member>(
      `select m.user_id, u.email, u.full_name, m.role::text, m.joined_at::text
         from organization_members m
         join users u on u.id = m.user_id
        where m.organization_id = $1
        order by m.joined_at`,
      [id],
    ),
    serviceQuery<Employee>(
      `select id, name, role, status::text, created_at::text
         from ai_employees where organization_id = $1 order by created_at desc limit 20`,
      [id],
    ),
    serviceQuery<{
      conversations_total: number;
      messages_total: number;
      tokens_total: number;
      messages_7d: number;
    }>(
      `select
         (select count(*) from conversations where organization_id = $1)::int as conversations_total,
         (select count(*) from messages where organization_id = $1)::int as messages_total,
         (select coalesce(sum(coalesce(tokens_input,0)+coalesce(tokens_output,0)),0)::int
            from messages where organization_id = $1) as tokens_total,
         (select count(*) from messages
           where organization_id = $1 and created_at > now() - interval '7 days')::int as messages_7d`,
      [id],
    ),
  ]);
  const c = counts[0];

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-sm text-muted-foreground">
            <Link href="/admin/orgs" className="hover:text-foreground">Organizations</Link>
            <span> / {org.name}</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight mt-1">{org.name}</h1>
          <div className="text-sm text-muted-foreground">
            <code>{org.slug}</code> · joined {new Date(org.created_at).toLocaleString()}
            {org.industry && <> · {org.industry}</>}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {org.deleted_at
            ? <Badge variant="warning">Suspended</Badge>
            : <Badge variant="success">Active</Badge>}
          <SuspendButton id={org.id} suspended={Boolean(org.deleted_at)} />
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-4">
        <StatCard label="Conversations" value={String(c?.conversations_total ?? 0)} />
        <StatCard label="Messages" value={String(c?.messages_total ?? 0)} />
        <StatCard label="Tokens" value={String(c?.tokens_total ?? 0)} />
        <StatCard label="Messages · 7d" value={String(c?.messages_7d ?? 0)} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Members ({members.length})</CardTitle>
          <CardDescription>Everyone with access.</CardDescription>
        </CardHeader>
        <CardContent className="text-sm divide-y">
          {members.map((m) => (
            <div key={m.user_id} className="py-2 flex items-center justify-between gap-2">
              <div>
                <div className="font-medium">{m.full_name ?? m.email}</div>
                <div className="text-xs text-muted-foreground">{m.email}</div>
              </div>
              <Badge variant="outline">{m.role}</Badge>
            </div>
          ))}
          {members.length === 0 && <div className="py-2 text-muted-foreground">No members.</div>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent AI employees ({employees.length})</CardTitle>
        </CardHeader>
        <CardContent className="text-sm divide-y">
          {employees.map((e) => (
            <div key={e.id} className="py-2 flex items-center justify-between gap-2">
              <div>
                <div className="font-medium">{e.name}</div>
                <div className="text-xs text-muted-foreground">{e.role}</div>
              </div>
              <Badge variant={e.status === "active" ? "success" : "outline"}>{e.status}</Badge>
            </div>
          ))}
          {employees.length === 0 && <div className="py-2 text-muted-foreground">No employees.</div>}
        </CardContent>
      </Card>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardDescription className="text-xs">{label}</CardDescription>
        <CardTitle className="text-2xl">{value}</CardTitle>
      </CardHeader>
    </Card>
  );
}
