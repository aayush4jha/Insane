import { requireActiveOrg } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

const CATALOG = [
  { provider: "gmail", name: "Gmail", desc: "Read, draft and send email under scoped OAuth." },
  { provider: "google_calendar", name: "Google Calendar", desc: "Check availability and book appointments." },
  { provider: "whatsapp", name: "WhatsApp Business", desc: "Inbound/outbound via the official Cloud API." },
  { provider: "hubspot", name: "HubSpot", desc: "Create and update leads, companies and deals." },
  { provider: "salesforce", name: "Salesforce", desc: "Sync leads, contacts and opportunities." },
  { provider: "shopify", name: "Shopify", desc: "Look up orders, update statuses, manage products." },
  { provider: "razorpay", name: "Razorpay", desc: "Collect payments and reconcile invoices (India)." },
  { provider: "stripe", name: "Stripe", desc: "International payments and subscriptions." },
  { provider: "slack", name: "Slack", desc: "Notify humans, escalate conversations." },
];

export default async function IntegrationsPage() {
  const { user, membership } = await requireActiveOrg();
  const connected = await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      const r = await c.query<{ provider: string; status: string }>(
        "select provider, status from integrations where organization_id = $1",
        [membership.organizationId],
      );
      return new Map(r.rows.map((x) => [x.provider, x.status]));
    },
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Integrations</h1>
        <p className="text-sm text-muted-foreground">
          Connect the systems your AI employees are allowed to touch.
        </p>
      </div>
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {CATALOG.map((p) => {
          const status = connected.get(p.provider);
          return (
            <Card key={p.provider}>
              <CardHeader>
                <div className="flex items-start justify-between">
                  <CardTitle className="text-base">{p.name}</CardTitle>
                  {status === "connected"
                    ? <Badge variant="success">Connected</Badge>
                    : status === "error" || status === "needs_reauth"
                    ? <Badge variant="warning">Needs attention</Badge>
                    : <Badge variant="outline">Not connected</Badge>}
                </div>
                <CardDescription>{p.desc}</CardDescription>
              </CardHeader>
              <CardContent>
                {status === "connected"
                  ? <Button variant="outline" className="w-full" disabled>Manage</Button>
                  : <Button className="w-full" disabled title="OAuth flow requires provider credentials — see DEVELOPMENT_STATUS.md">Connect</Button>}
              </CardContent>
            </Card>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        OAuth flows require per-provider client credentials. Once configured in env, the
        Connect buttons wire up automatically. See <code>docs/ARCHITECTURE.md</code>.
      </p>
    </div>
  );
}
