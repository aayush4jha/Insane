import Link from "next/link";
import { requireActiveOrg } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Bot, MessageSquare, Users, CheckCircle2 } from "lucide-react";

interface Stats {
  employees_active: number;
  conversations_7d: number;
  leads_new_7d: number;
  tasks_completed_7d: number;
}

export default async function DashboardOverview() {
  const { user, membership } = await requireActiveOrg();

  const stats = await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      const r = await c.query<Stats>(`
        select
          (select count(*) from ai_employees where organization_id = $1 and status = 'active') as employees_active,
          (select count(*) from conversations where organization_id = $1 and started_at > now() - interval '7 days') as conversations_7d,
          (select count(*) from leads where organization_id = $1 and created_at > now() - interval '7 days') as leads_new_7d,
          (select count(*) from agent_sessions where organization_id = $1 and status = 'completed' and started_at > now() - interval '7 days') as tasks_completed_7d
      `, [membership.organizationId]);
      return r.rows[0];
    },
  );

  const hasEmployees = Number(stats.employees_active) > 0;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Welcome back</h1>
        <p className="text-sm text-muted-foreground">
          Here's what your AI workforce has been up to.
        </p>
      </div>

      {!hasEmployees && (
        <Card className="border-dashed">
          <CardHeader>
            <CardTitle>Hire your first AI employee</CardTitle>
            <CardDescription>
              Pick one from the marketplace or build a custom role. Takes about 5 minutes.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex gap-2">
            <Link href="/dashboard/marketplace"><Button>Browse marketplace</Button></Link>
            <Link href="/dashboard/employees/new"><Button variant="outline">Create custom</Button></Link>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={Bot} label="Active employees" value={stats.employees_active} />
        <StatCard icon={MessageSquare} label="Conversations (7d)" value={stats.conversations_7d} />
        <StatCard icon={Users} label="New leads (7d)" value={stats.leads_new_7d} />
        <StatCard icon={CheckCircle2} label="Tasks completed (7d)" value={stats.tasks_completed_7d} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent activity</CardTitle>
          <CardDescription>
            Pulls from `agent_sessions` and `conversations`. Empty while your workforce is new.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          No activity yet.
        </CardContent>
      </Card>
    </div>
  );
}

function StatCard({
  icon: Icon, label, value,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: number | string;
}) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-center gap-2 text-sm text-muted-foreground mb-2">
          <Icon className="h-4 w-4" />
          {label}
        </div>
        <div className="text-2xl font-semibold tabular-nums">{value}</div>
      </CardContent>
    </Card>
  );
}
