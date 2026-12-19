import { notFound } from "next/navigation";
import { requireActiveOrg } from "@/lib/auth";
import { pool } from "@/lib/db";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import WidgetControls from "./controls";

interface Employee { id: string; name: string }
interface Widget {
  id: string;
  public_key: string;
  welcome_message: string;
  accent_color: string;
  allowed_origins: string[];
  enabled: boolean;
  rate_limit_per_minute: number;
}

export default async function EmployeeWidgetPage({
  params,
}: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, membership } = await requireActiveOrg();

  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select set_config('app.organization_id', $1, true)", [membership.organizationId]);
    await client.query("select set_config('app.user_id', $1, true)", [user.id]);

    const er = await client.query<Employee>(
      "select id, name from ai_employees where id = $1 and organization_id = $2",
      [id, membership.organizationId],
    );
    if (!er.rows[0]) { await client.query("rollback"); notFound(); }

    // Ensure a widget row exists for this employee (idempotent).
    await client.query(
      `insert into widgets (organization_id, employee_id, public_key)
         values ($1, $2, 'w_' || encode(gen_random_bytes(16), 'hex'))
       on conflict (employee_id) do nothing`,
      [membership.organizationId, id],
    );

    const w = await client.query<Widget>(
      `select id, public_key, welcome_message, accent_color, allowed_origins, enabled, rate_limit_per_minute
         from widgets where employee_id = $1`,
      [id],
    );
    await client.query("commit");

    const widget = w.rows[0];
    const origin = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
    const snippet =
      `<script async src="${origin}/widget.js" data-widget="${widget.public_key}"></script>`;

    return (
      <div className="max-w-3xl space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Web chat widget</h1>
          <p className="text-sm text-muted-foreground">Embed {er.rows[0].name} on any website.</p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Install snippet</CardTitle>
            <CardDescription>
              Paste this just before <code>&lt;/body&gt;</code> on every page you want the widget on.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <pre className="text-xs bg-muted/40 border rounded p-3 overflow-x-auto">{snippet}</pre>
          </CardContent>
        </Card>

        <WidgetControls employeeId={id} widget={widget} />
      </div>
    );
  } catch (e) {
    await client.query("rollback").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
