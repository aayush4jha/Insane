import { requireActiveOrg } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import DecideButtons from "./decide";
import { ShieldCheck } from "lucide-react";

interface Row {
  id: string;
  tool_code: string;
  reason: string | null;
  tool_args: Record<string, unknown>;
  status: "pending" | "approved" | "rejected" | "expired";
  requested_at: string;
  employee_name: string;
  conversation_id: string | null;
}

export default async function ApprovalsPage() {
  const { user, membership } = await requireActiveOrg();
  const rows = await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      const r = await c.query<Row>(`
        select a.id, a.tool_code, a.reason, a.tool_args, a.status, a.requested_at,
               e.name as employee_name,
               (select conversation_id from agent_sessions s where s.id = a.session_id) as conversation_id
          from approval_requests a
          join ai_employees e on e.id = a.employee_id
         where a.organization_id = $1
         order by (a.status = 'pending') desc, a.requested_at desc
         limit 100
      `, [membership.organizationId]);
      return r.rows;
    },
  );

  const pending = rows.filter((r) => r.status === "pending");
  const recent = rows.filter((r) => r.status !== "pending");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Approvals</h1>
        <p className="text-sm text-muted-foreground">
          Sensitive or irreversible tool calls your AI employees have queued for a human decision.
        </p>
      </div>

      {rows.length === 0 ? (
        <Card>
          <CardContent className="py-16 text-center">
            <ShieldCheck className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
            <div className="font-medium">Nothing waiting on you</div>
            <p className="text-sm text-muted-foreground mt-1">
              Mark a tool as <code>requires_approval</code> in an employee's config and
              it'll show up here before anything is actually done.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          {pending.length > 0 && <Section title="Pending" rows={pending} />}
          {recent.length > 0 && <Section title="Recent" rows={recent} />}
        </>
      )}
    </div>
  );
}

function Section({ title, rows }: { title: string; rows: Row[] }) {
  return (
    <div>
      <h2 className="text-sm font-medium uppercase tracking-wide text-muted-foreground mb-2">{title}</h2>
      <div className="space-y-3">
        {rows.map((r) => {
          const { __hash, ...args } = r.tool_args as Record<string, unknown>;
          void __hash;
          return (
            <Card key={r.id}>
              <CardContent className="p-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 mb-2">
                      <code className="text-sm font-medium">{r.tool_code}</code>
                      <StatusBadge status={r.status} />
                    </div>
                    <div className="text-sm text-muted-foreground mb-2">
                      {r.employee_name} · {new Date(r.requested_at).toLocaleString()}
                    </div>
                    {r.reason && <div className="text-sm mb-3">{r.reason}</div>}
                    <pre className="text-xs bg-muted/40 border rounded p-3 overflow-x-auto whitespace-pre-wrap">
                      {JSON.stringify(args, null, 2)}
                    </pre>
                  </div>
                  {r.status === "pending" && <DecideButtons approvalId={r.id} />}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: Row["status"] }) {
  const map = {
    pending: { v: "warning" as const, l: "Pending" },
    approved: { v: "success" as const, l: "Approved" },
    rejected: { v: "danger" as const, l: "Rejected" },
    expired: { v: "secondary" as const, l: "Expired" },
  };
  const m = map[status];
  return <Badge variant={m.v}>{m.l}</Badge>;
}
