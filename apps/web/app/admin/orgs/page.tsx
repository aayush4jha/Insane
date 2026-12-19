import Link from "next/link";
import { serviceQuery } from "@/lib/db";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

interface OrgRow {
  id: string;
  slug: string;
  name: string;
  created_at: string;
  deleted_at: string | null;
  members: number;
  employees: number;
  messages_7d: number;
  plan_name: string | null;
  sub_status: string | null;
}

export default async function AdminOrgsPage({
  searchParams,
}: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const filter = (q ?? "").trim();

  const rows = await serviceQuery<OrgRow>(
    `
    select o.id, o.slug, o.name, o.created_at::text, o.deleted_at::text,
           (select count(*) from organization_members m where m.organization_id = o.id)::int as members,
           (select count(*) from ai_employees e where e.organization_id = o.id)::int as employees,
           (select count(*) from messages x
             where x.organization_id = o.id and x.created_at > now() - interval '7 days')::int as messages_7d,
           p.name as plan_name,
           s.status::text as sub_status
      from organizations o
      left join subscriptions s on s.organization_id = o.id
      left join plans p on p.id = s.plan_id
     where ($1 = '' or o.name ilike '%'||$1||'%' or o.slug ilike '%'||$1||'%')
     order by o.created_at desc
     limit 100
    `,
    [filter],
  );

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Organizations</h1>
          <p className="text-sm text-muted-foreground">Everything live on the platform.</p>
        </div>
        <form className="w-72">
          <Input name="q" placeholder="Search by name or slug" defaultValue={filter} />
        </form>
      </div>
      <div className="grid gap-3">
        {rows.map((o) => (
          <Link key={o.id} href={`/admin/orgs/${o.id}`}>
            <Card className="hover:border-primary/40 transition-colors">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">{o.name}</CardTitle>
                    <CardDescription className="text-xs">
                      {o.slug} · joined {new Date(o.created_at).toLocaleDateString()}
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-1">
                    {o.deleted_at && <Badge variant="warning">Suspended</Badge>}
                    {o.sub_status && <Badge variant="outline">{o.plan_name ?? "—"} · {o.sub_status}</Badge>}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground flex gap-4">
                <span>{o.members} members</span>
                <span>{o.employees} employees</span>
                <span>{o.messages_7d} msgs · 7d</span>
              </CardContent>
            </Card>
          </Link>
        ))}
        {rows.length === 0 && (
          <div className="text-sm text-muted-foreground">No organizations match.</div>
        )}
      </div>
    </div>
  );
}
