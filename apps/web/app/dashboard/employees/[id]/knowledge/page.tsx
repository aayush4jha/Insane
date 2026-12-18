import { notFound } from "next/navigation";
import { requireActiveOrg } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import KBPicker from "./picker";

interface EmployeeInfo { id: string; name: string }
interface KBRow { id: string; name: string; assigned: boolean }

export default async function EmployeeKnowledgePage({
  params,
}: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, membership } = await requireActiveOrg();
  const { employee, kbs } = await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      const er = await c.query<EmployeeInfo>(
        "select id, name from ai_employees where id = $1 and organization_id = $2",
        [id, membership.organizationId],
      );
      if (!er.rows[0]) return { employee: null, kbs: [] as KBRow[] };
      const kr = await c.query<KBRow>(`
        select kb.id, kb.name,
               exists (select 1 from employee_knowledge ek
                        where ek.employee_id = $1 and ek.knowledge_base_id = kb.id) as assigned
          from knowledge_bases kb
         where kb.organization_id = $2
         order by kb.created_at desc
      `, [id, membership.organizationId]);
      return { employee: er.rows[0], kbs: kr.rows };
    },
  );
  if (!employee) notFound();

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Knowledge for {employee.name}</h1>
        <p className="text-sm text-muted-foreground">
          Only collections checked here are searchable by this employee.
        </p>
      </div>
      <Card>
        <CardHeader><CardTitle className="text-base">Collections</CardTitle></CardHeader>
        <CardContent>
          <KBPicker employeeId={employee.id} kbs={kbs} />
        </CardContent>
      </Card>
    </div>
  );
}
