import { requireActiveOrg } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Users } from "lucide-react";

export default async function LeadsPage() {
  const { user, membership } = await requireActiveOrg();
  const rows = await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      const r = await c.query<{
        id: string; name: string | null; email: string | null; phone: string | null;
        status: string; score: number | null; created_at: string;
      }>(`select id, name, email, phone, status, score, created_at
            from leads where organization_id = $1
            order by created_at desc limit 200`, [membership.organizationId]);
      return r.rows;
    },
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Leads & Customers</h1>
        <p className="text-sm text-muted-foreground">Captured from your channels and employees.</p>
      </div>
      {rows.length === 0 ? (
        <Card>
          <CardContent className="py-16 text-center">
            <Users className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
            <div className="font-medium">No leads yet</div>
            <p className="text-sm text-muted-foreground mt-1">
              Your Sales employee will capture leads here as they come in.
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="text-left px-4 py-3 font-medium">Name</th>
                  <th className="text-left px-4 py-3 font-medium">Contact</th>
                  <th className="text-left px-4 py-3 font-medium">Status</th>
                  <th className="text-left px-4 py-3 font-medium">Score</th>
                  <th className="text-left px-4 py-3 font-medium">Captured</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t">
                    <td className="px-4 py-3">{r.name ?? "—"}</td>
                    <td className="px-4 py-3 text-muted-foreground">{r.email ?? r.phone ?? "—"}</td>
                    <td className="px-4 py-3"><Badge variant="secondary">{r.status}</Badge></td>
                    <td className="px-4 py-3 tabular-nums">{r.score ?? "—"}</td>
                    <td className="px-4 py-3 text-muted-foreground">{new Date(r.created_at).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
