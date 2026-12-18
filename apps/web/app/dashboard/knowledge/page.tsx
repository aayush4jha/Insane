import Link from "next/link";
import { requireActiveOrg } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { BookOpen } from "lucide-react";

interface Row {
  id: string;
  name: string;
  doc_count: number;
  ready_count: number;
}

export default async function KnowledgePage() {
  const { user, membership } = await requireActiveOrg();
  const rows = await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      const r = await c.query<Row>(`
        select kb.id, kb.name,
               (select count(*)::int from documents d where d.knowledge_base_id = kb.id) as doc_count,
               (select count(*)::int from documents d where d.knowledge_base_id = kb.id and d.status = 'ready') as ready_count
          from knowledge_bases kb
         where kb.organization_id = $1
         order by kb.created_at desc
      `, [membership.organizationId]);
      return r.rows;
    },
  );

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Knowledge Base</h1>
          <p className="text-sm text-muted-foreground">
            What your employees are allowed to read from.
          </p>
        </div>
        <form action="/api/knowledge-bases" method="post">
          <Button type="submit">New collection</Button>
        </form>
      </div>

      {rows.length === 0 ? (
        <Card>
          <CardContent className="py-16 text-center">
            <BookOpen className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
            <div className="font-medium">No knowledge yet</div>
            <p className="text-sm text-muted-foreground mt-1">
              Create a collection, upload PDFs/DOCX/TXT, and assign it to an employee.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {rows.map((r) => (
            <Link key={r.id} href={`/dashboard/knowledge/${r.id}`}>
              <Card className="hover:border-foreground/40 transition-colors h-full">
                <CardContent className="p-5">
                  <div className="font-medium">{r.name}</div>
                  <div className="text-sm text-muted-foreground mt-1 flex gap-2 items-center">
                    <Badge variant="secondary">{r.doc_count} docs</Badge>
                    <Badge variant="success">{r.ready_count} ready</Badge>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
