import { notFound } from "next/navigation";
import Link from "next/link";
import { requireActiveOrg } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import ChatPanel from "./chat";

interface EmployeeDetail {
  id: string;
  name: string;
  role: string;
  department: string | null;
  status: "draft" | "active" | "paused" | "archived";
  instructions: string;
  model: string;
  temperature: number;
  max_tokens: number;
  version_number: number;
}

export default async function EmployeeDetailPage({
  params,
}: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, membership } = await requireActiveOrg();

  const emp = await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      const r = await c.query<EmployeeDetail>(
        `select e.id, e.name, e.role, e.department, e.status,
                v.instructions, v.model, v.temperature, v.max_tokens, v.version_number
           from ai_employees e
           left join employee_versions v on v.id = e.current_version_id
          where e.id = $1 and e.organization_id = $2`,
        [id, membership.organizationId],
      );
      return r.rows[0];
    },
  );
  if (!emp) notFound();

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Link href="/dashboard/employees" className="hover:text-foreground">Employees</Link>
            <span>/</span>
            <span>{emp.name}</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight mt-2">{emp.name}</h1>
          <div className="text-sm text-muted-foreground">{emp.role}</div>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={emp.status === "active" ? "success" : "outline"}>{emp.status}</Badge>
          {emp.status !== "active" ? (
            <form action={`/api/employees/${emp.id}/activate`} method="post">
              <Button type="submit" size="sm">Activate</Button>
            </form>
          ) : (
            <form action={`/api/employees/${emp.id}/pause`} method="post">
              <Button type="submit" variant="outline" size="sm">Pause</Button>
            </form>
          )}
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Instructions</CardTitle>
              <CardDescription>Version {emp.version_number} · {emp.model} · temp {emp.temperature}</CardDescription>
            </CardHeader>
            <CardContent>
              <pre className="whitespace-pre-wrap text-sm text-muted-foreground">{emp.instructions}</pre>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Try it out</CardTitle>
              <CardDescription>Talk to this employee as a tester. Conversations are recorded.</CardDescription>
            </CardHeader>
            <CardContent>
              <ChatPanel employeeId={emp.id} />
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Knowledge</CardTitle>
              <CardDescription>What this employee can read from.</CardDescription>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              <Link href={`/dashboard/employees/${emp.id}/knowledge`} className="underline">Assign knowledge bases</Link>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Tools</CardTitle>
              <CardDescription>What this employee can do.</CardDescription>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              <Link href={`/dashboard/employees/${emp.id}/tools`} className="underline">Configure tools & approvals</Link>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Channels</CardTitle>
              <CardDescription>Where this employee can be reached.</CardDescription>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground space-y-2">
              <div><Link href={`/dashboard/employees/${emp.id}/widget`} className="underline">Install the web chat widget</Link></div>
              <div><Link href={`/dashboard/employees/${emp.id}/whatsapp`} className="underline">Connect WhatsApp (Cloud API)</Link></div>
              <div className="text-xs">Email and voice open once their integrations are connected.</div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
