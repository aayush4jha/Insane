import Link from "next/link";
import { requireActiveOrg } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Bot } from "lucide-react";

interface EmployeeRow {
  id: string;
  name: string;
  role: string;
  status: "draft" | "active" | "paused" | "archived";
  created_at: string;
}

export default async function EmployeesPage() {
  const { user, membership } = await requireActiveOrg();
  const employees = await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      const r = await c.query<EmployeeRow>(
        `select id, name, role, status, created_at
           from ai_employees
          where organization_id = $1 and status != 'archived'
          order by created_at desc`,
        [membership.organizationId],
      );
      return r.rows;
    },
  );

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">AI Employees</h1>
          <p className="text-sm text-muted-foreground">Everyone working for you.</p>
        </div>
        <div className="flex gap-2">
          <Link href="/dashboard/marketplace"><Button variant="outline">Marketplace</Button></Link>
          <Link href="/dashboard/employees/new"><Button>Create custom</Button></Link>
        </div>
      </div>

      {employees.length === 0 ? (
        <Card>
          <CardContent className="py-16 text-center">
            <Bot className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
            <div className="font-medium">No employees yet</div>
            <p className="text-sm text-muted-foreground mt-1">Hire one from the marketplace to get started.</p>
            <Link href="/dashboard/marketplace" className="inline-block mt-4">
              <Button>Browse marketplace</Button>
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {employees.map((e) => (
            <Link key={e.id} href={`/dashboard/employees/${e.id}`}>
              <Card className="hover:border-foreground/40 transition-colors h-full">
                <CardContent className="p-5 flex flex-col h-full">
                  <div className="flex items-start justify-between mb-3">
                    <div className="h-10 w-10 rounded-md bg-primary/5 grid place-items-center">
                      <Bot className="h-5 w-5" />
                    </div>
                    <StatusBadge status={e.status} />
                  </div>
                  <div className="font-medium">{e.name}</div>
                  <div className="text-sm text-muted-foreground mt-1 flex-1">{e.role}</div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: EmployeeRow["status"] }) {
  const map = {
    active: { variant: "success" as const, label: "Active" },
    draft: { variant: "outline" as const, label: "Draft" },
    paused: { variant: "warning" as const, label: "Paused" },
    archived: { variant: "secondary" as const, label: "Archived" },
  };
  const v = map[status];
  return <Badge variant={v.variant}>{v.label}</Badge>;
}
