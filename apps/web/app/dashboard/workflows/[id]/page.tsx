import { notFound } from "next/navigation";
import Link from "next/link";
import { requireActiveOrg } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import WorkflowEditor from "./editor";

interface Workflow {
  id: string;
  name: string;
  description: string | null;
  status: "draft" | "active" | "paused";
  current_version_id: string | null;
  graph: { steps?: Array<{ id: string; type: string; config: unknown }> } | null;
}

interface Execution {
  id: string;
  status: string;
  trigger_source: string | null;
  started_at: string | null;
  finished_at: string | null;
  error: string | null;
}

const DEFAULT_GRAPH = {
  steps: [
    { id: "s1", type: "log", config: { message: "Hello {{trigger.name}}" } },
  ],
};

export default async function WorkflowDetailPage({
  params,
}: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, membership } = await requireActiveOrg();

  const data = await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      const w = await c.query<Workflow>(
        `select w.id, w.name, w.description, w.status, w.current_version_id,
                v.graph
           from workflows w
           left join workflow_versions v on v.id = w.current_version_id
          where w.id = $1 and w.organization_id = $2`,
        [id, membership.organizationId],
      );
      if (!w.rows[0]) return null;
      const runs = await c.query<Execution>(
        `select id, status, trigger_source, started_at, finished_at, error
           from workflow_executions
          where workflow_id = $1
          order by started_at desc nulls last
          limit 10`,
        [id],
      );
      return { workflow: w.rows[0], runs: runs.rows };
    },
  );
  if (!data) notFound();

  const graph = data.workflow.graph ?? DEFAULT_GRAPH;

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-sm text-muted-foreground">
            <Link href="/dashboard/workflows" className="hover:text-foreground">Workflows</Link>
            <span> / {data.workflow.name}</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight mt-1">{data.workflow.name}</h1>
          {data.workflow.description && <p className="text-sm text-muted-foreground">{data.workflow.description}</p>}
        </div>
        <Badge variant={data.workflow.status === "active" ? "success" : "outline"}>{data.workflow.status}</Badge>
      </div>

      <WorkflowEditor id={data.workflow.id} status={data.workflow.status} initialGraph={graph} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent runs</CardTitle>
          <CardDescription>Last 10 executions.</CardDescription>
        </CardHeader>
        <CardContent>
          {data.runs.length === 0 ? (
            <div className="text-sm text-muted-foreground">No runs yet.</div>
          ) : (
            <div className="text-sm divide-y">
              {data.runs.map((r) => (
                <div key={r.id} className="py-2 flex items-center justify-between gap-2">
                  <div className="truncate">
                    <code className="text-xs">{r.id.slice(0, 8)}</code>
                    <span className="text-xs text-muted-foreground ml-2">
                      {r.trigger_source} · {r.started_at ? new Date(r.started_at).toLocaleString() : "pending"}
                    </span>
                    {r.error && <div className="text-xs text-red-600 truncate">{r.error}</div>}
                  </div>
                  <Badge variant={r.status === "succeeded" ? "success" : r.status === "failed" ? "warning" : "outline"}>
                    {r.status}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
