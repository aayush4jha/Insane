import Link from "next/link";
import { requireActiveOrg } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import NewWorkflowButton from "./new-workflow-button";

interface Row {
  id: string;
  name: string;
  description: string | null;
  status: "draft" | "active" | "paused";
  current_version_id: string | null;
  recent_runs: number;
  last_status: string | null;
}

export default async function WorkflowsPage() {
  const { user, membership } = await requireActiveOrg();

  const rows = await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      const r = await c.query<Row>(
        `select w.id, w.name, w.description, w.status, w.current_version_id,
                coalesce(x.recent_runs, 0)::int as recent_runs,
                x.last_status
           from workflows w
           left join lateral (
             select count(*) as recent_runs,
                    (array_agg(status order by started_at desc nulls last))[1]::text as last_status
               from workflow_executions e
              where e.workflow_id = w.id
                and e.started_at > now() - interval '7 days'
           ) x on true
          where w.organization_id = $1
          order by w.created_at desc`,
        [membership.organizationId],
      );
      return r.rows;
    },
  );

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Workflows</h1>
          <p className="text-sm text-muted-foreground">
            Chain steps across your AI employees, CRM and outside services.
          </p>
        </div>
        <NewWorkflowButton />
      </div>

      {rows.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            No workflows yet. Start with a linear chain — a log step, an HTTP fetch,
            or an <code>agent.ask</code> step against one of your employees.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {rows.map((w) => (
            <Link key={w.id} href={`/dashboard/workflows/${w.id}`}>
              <Card className="hover:border-primary/40 transition-colors">
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="text-base">{w.name}</CardTitle>
                    <Badge variant={w.status === "active" ? "success" : "outline"}>{w.status}</Badge>
                  </div>
                  <CardDescription>{w.description || "—"}</CardDescription>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground flex items-center gap-3">
                  <span>{w.recent_runs} runs · 7d</span>
                  {w.last_status && <span>last: {w.last_status}</span>}
                  {!w.current_version_id && <span className="text-amber-600">no version yet</span>}
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
