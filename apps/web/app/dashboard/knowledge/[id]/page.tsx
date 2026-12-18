import { notFound } from "next/navigation";
import Link from "next/link";
import { requireActiveOrg } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import UploadForm from "./upload";

interface KB {
  id: string;
  name: string;
  description: string | null;
}
interface Doc {
  id: string;
  title: string;
  status: "pending" | "parsing" | "embedding" | "ready" | "failed";
  size_bytes: number | null;
  error: string | null;
  created_at: string;
  chunk_count: number;
}

export default async function KBPage({
  params,
}: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, membership } = await requireActiveOrg();
  const { kb, docs } = await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      const kbRow = await c.query<KB>(
        "select id, name, description from knowledge_bases where id = $1 and organization_id = $2",
        [id, membership.organizationId],
      );
      if (!kbRow.rows[0]) return { kb: null, docs: [] as Doc[] };
      const docRows = await c.query<Doc>(
        `select d.id, d.title, d.status, d.size_bytes, d.error, d.created_at,
                (select count(*)::int from document_chunks x where x.document_id = d.id) as chunk_count
           from documents d
          where d.knowledge_base_id = $1 and d.organization_id = $2
          order by d.created_at desc`,
        [id, membership.organizationId],
      );
      return { kb: kbRow.rows[0], docs: docRows.rows };
    },
  );
  if (!kb) notFound();

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Link href="/dashboard/knowledge" className="hover:text-foreground">Knowledge</Link>
          <span>/</span>
          <span>{kb.name}</span>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight mt-2">{kb.name}</h1>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Upload documents</CardTitle></CardHeader>
        <CardContent>
          <UploadForm knowledgeBaseId={kb.id} />
          <p className="text-xs text-muted-foreground mt-3">
            PDF, DOCX, HTML, TXT, MD, CSV. Up to 25 MB. Chunks are embedded and searchable within seconds.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Documents</CardTitle></CardHeader>
        <CardContent className="p-0">
          {docs.length === 0 ? (
            <div className="p-6 text-sm text-muted-foreground">Nothing here yet.</div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="text-left px-4 py-3 font-medium">Title</th>
                  <th className="text-left px-4 py-3 font-medium">Status</th>
                  <th className="text-left px-4 py-3 font-medium">Chunks</th>
                  <th className="text-left px-4 py-3 font-medium">Size</th>
                  <th className="text-left px-4 py-3 font-medium">Added</th>
                </tr>
              </thead>
              <tbody>
                {docs.map((d) => (
                  <tr key={d.id} className="border-t">
                    <td className="px-4 py-3">{d.title}</td>
                    <td className="px-4 py-3"><StatusBadge status={d.status} /></td>
                    <td className="px-4 py-3 tabular-nums">{d.chunk_count}</td>
                    <td className="px-4 py-3 text-muted-foreground tabular-nums">
                      {d.size_bytes ? `${(d.size_bytes / 1024).toFixed(1)} KB` : "—"}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {new Date(d.created_at).toLocaleString()}
                    </td>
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

function StatusBadge({ status }: { status: Doc["status"] }) {
  const map: Record<Doc["status"], { v: "success" | "warning" | "danger" | "outline"; l: string }> = {
    ready: { v: "success", l: "Ready" },
    pending: { v: "outline", l: "Pending" },
    parsing: { v: "warning", l: "Parsing" },
    embedding: { v: "warning", l: "Embedding" },
    failed: { v: "danger", l: "Failed" },
  };
  const m = map[status];
  return <Badge variant={m.v}>{m.l}</Badge>;
}
