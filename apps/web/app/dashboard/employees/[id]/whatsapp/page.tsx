import { notFound } from "next/navigation";
import Link from "next/link";
import { requireActiveOrg } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import WhatsAppForm from "./form";

interface Employee { id: string; name: string }
interface WhatsAppNumber {
  id: string;
  phone_number_id: string;
  display_phone_number: string | null;
  verify_token: string;
  enabled: boolean;
  has_access_token: boolean;
}

export default async function EmployeeWhatsAppPage({
  params,
}: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, membership } = await requireActiveOrg();

  const data = await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      const er = await c.query<Employee>(
        "select id, name from ai_employees where id = $1 and organization_id = $2",
        [id, membership.organizationId],
      );
      if (!er.rows[0]) return null;
      const nr = await c.query<WhatsAppNumber>(
        `select id, phone_number_id, display_phone_number, verify_token, enabled,
                (access_token_encrypted is not null) as has_access_token
           from whatsapp_numbers where employee_id = $1`,
        [id],
      );
      return { employee: er.rows[0], number: nr.rows[0] ?? null };
    },
  );
  if (!data) notFound();

  const origin = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const webhookUrl = `${origin}/api/webhooks/whatsapp`;

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <div className="text-sm text-muted-foreground">
          <Link href={`/dashboard/employees/${id}`} className="hover:text-foreground">{data.employee.name}</Link>
          <span> / WhatsApp</span>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight mt-1">Connect WhatsApp</h1>
        <p className="text-sm text-muted-foreground">
          Route inbound WhatsApp messages to {data.employee.name} via Meta's Cloud API.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">1. Point your Meta app at this webhook</CardTitle>
          <CardDescription>
            In Meta for Developers → WhatsApp → Configuration, paste the callback URL and the verify token you set below.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <div>
            <div className="text-xs text-muted-foreground mb-1">Callback URL</div>
            <pre className="text-xs bg-muted/40 border rounded p-2 overflow-x-auto">{webhookUrl}</pre>
          </div>
          <div className="text-xs text-muted-foreground">
            Subscribe to the <code>messages</code> field. Set <code>WHATSAPP_APP_SECRET</code> on the server so signature verification works.
          </div>
        </CardContent>
      </Card>

      <WhatsAppForm employeeId={id} existing={data.number} />
    </div>
  );
}
