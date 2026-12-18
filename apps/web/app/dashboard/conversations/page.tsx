import { requireActiveOrg } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import Link from "next/link";
import { MessageSquare } from "lucide-react";

interface Row {
  id: string;
  channel: string;
  contact_name: string | null;
  contact_identifier: string | null;
  status: string;
  last_message_at: string;
  employee_name: string;
}

export default async function ConversationsPage() {
  const { user, membership } = await requireActiveOrg();
  const rows = await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      const r = await c.query<Row>(`
        select c.id, c.channel, c.contact_name, c.contact_identifier, c.status, c.last_message_at,
               e.name as employee_name
          from conversations c
          join ai_employees e on e.id = c.employee_id
         where c.organization_id = $1
         order by c.last_message_at desc
         limit 100
      `, [membership.organizationId]);
      return r.rows;
    },
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Conversations</h1>
        <p className="text-sm text-muted-foreground">Every interaction your AI workforce has had.</p>
      </div>
      {rows.length === 0 ? (
        <Card>
          <CardContent className="py-16 text-center">
            <MessageSquare className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
            <div className="font-medium">No conversations yet</div>
            <p className="text-sm text-muted-foreground mt-1">
              Open an employee's detail page and try the chat to generate your first.
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="text-left px-4 py-3 font-medium">Contact</th>
                  <th className="text-left px-4 py-3 font-medium">Employee</th>
                  <th className="text-left px-4 py-3 font-medium">Channel</th>
                  <th className="text-left px-4 py-3 font-medium">Status</th>
                  <th className="text-left px-4 py-3 font-medium">Last activity</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t">
                    <td className="px-4 py-3">
                      <Link href={`/dashboard/conversations/${r.id}`} className="hover:underline">
                        {r.contact_name ?? r.contact_identifier ?? "Anonymous"}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{r.employee_name}</td>
                    <td className="px-4 py-3"><Badge variant="outline">{r.channel}</Badge></td>
                    <td className="px-4 py-3"><Badge variant={r.status === "escalated" ? "warning" : "secondary"}>{r.status}</Badge></td>
                    <td className="px-4 py-3 text-muted-foreground">{new Date(r.last_message_at).toLocaleString()}</td>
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
