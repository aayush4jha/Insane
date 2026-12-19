import { requireActiveOrg, requireRole } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface Row {
  id: string;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  diff: Record<string, unknown> | null;
  ip_address: string | null;
  created_at: string;
  actor_email: string | null;
}

export default async function AuditLogPage() {
  const { user, membership } = await requireActiveOrg();
  if (!requireRole(membership.role, "admin")) {
    return (
      <div className="max-w-md text-sm text-muted-foreground">
        Audit log is visible to owners and admins only.
      </div>
    );
  }

  const rows = await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      const r = await c.query<Row>(`
        select a.id, a.action, a.entity_type, a.entity_id, a.diff, a.ip_address, a.created_at,
               u.email as actor_email
          from audit_logs a
          left join users u on u.id = a.user_id
         where a.organization_id = $1
         order by a.created_at desc
         limit 200
      `, [membership.organizationId]);
      return r.rows;
    },
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Audit log</h1>
        <p className="text-sm text-muted-foreground">
          Most recent 200 state-changing actions in this workspace.
        </p>
      </div>
      <Card>
        <CardContent className="p-0">
          {rows.length === 0 ? (
            <div className="p-6 text-sm text-muted-foreground">Nothing recorded yet.</div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="text-left px-4 py-2 font-medium">Action</th>
                  <th className="text-left px-4 py-2 font-medium">Actor</th>
                  <th className="text-left px-4 py-2 font-medium">Entity</th>
                  <th className="text-left px-4 py-2 font-medium">IP</th>
                  <th className="text-left px-4 py-2 font-medium">When</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t align-top">
                    <td className="px-4 py-2 font-mono text-xs">{r.action}</td>
                    <td className="px-4 py-2 text-muted-foreground">{r.actor_email ?? "system"}</td>
                    <td className="px-4 py-2 text-muted-foreground">
                      {r.entity_type && <Badge variant="outline" className="mr-1">{r.entity_type}</Badge>}
                      {r.entity_id && <code className="text-[10px]">{r.entity_id.slice(0, 8)}…</code>}
                    </td>
                    <td className="px-4 py-2 text-muted-foreground font-mono text-xs">{r.ip_address ?? "—"}</td>
                    <td className="px-4 py-2 text-muted-foreground">{new Date(r.created_at).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
