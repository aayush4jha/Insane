import Link from "next/link";
import { requireActiveOrg } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { googleOAuthConfigured } from "@/lib/google-oauth";
import DisconnectButton from "./disconnect-button";

interface CatalogEntry {
  provider: string;
  name: string;
  desc: string;
  connectHref?: string;
  configured?: boolean;
}

export default async function IntegrationsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; provider?: string; email?: string; error?: string }>;
}) {
  const { user, membership } = await requireActiveOrg();
  const sp = await searchParams;
  const connected = await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      const r = await c.query<{ provider: string; status: string; display_name: string | null }>(
        "select provider, status, display_name from integrations where organization_id = $1",
        [membership.organizationId],
      );
      return new Map(r.rows.map((x) => [x.provider, x]));
    },
  );

  const catalog: CatalogEntry[] = [
    {
      provider: "google",
      name: "Google Workspace (Gmail + Calendar)",
      desc: "Send email, book meetings and check availability under one OAuth grant.",
      connectHref: "/api/integrations/google/connect",
      configured: googleOAuthConfigured(),
    },
    { provider: "whatsapp", name: "WhatsApp Business", desc: "Inbound/outbound via the official Cloud API. Connect per-employee on the employee page." },
    { provider: "hubspot", name: "HubSpot", desc: "Create and update leads, companies and deals." },
    { provider: "salesforce", name: "Salesforce", desc: "Sync leads, contacts and opportunities." },
    { provider: "shopify", name: "Shopify", desc: "Look up orders, update statuses, manage products." },
    { provider: "razorpay", name: "Razorpay", desc: "Collect payments and reconcile invoices (India)." },
    { provider: "stripe", name: "Stripe", desc: "International payments and subscriptions." },
    { provider: "slack", name: "Slack", desc: "Notify humans, escalate conversations." },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Integrations</h1>
        <p className="text-sm text-muted-foreground">
          Connect the systems your AI employees are allowed to touch.
        </p>
      </div>

      {sp.ok === "true" && sp.provider && (
        <div className="rounded-md border border-emerald-500/30 bg-emerald-500/5 px-4 py-2 text-sm text-emerald-700 dark:text-emerald-300">
          Connected {sp.provider}{sp.email ? ` (${sp.email})` : ""}.
        </div>
      )}
      {sp.ok === "false" && sp.error && (
        <div className="rounded-md border border-red-500/30 bg-red-500/5 px-4 py-2 text-sm text-red-700 dark:text-red-300">
          Connect failed: {sp.error}
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {catalog.map((p) => {
          const row = connected.get(p.provider);
          const isConnected = row?.status === "connected";
          return (
            <Card key={p.provider}>
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="text-base">{p.name}</CardTitle>
                  {isConnected
                    ? <Badge variant="success">Connected</Badge>
                    : row?.status === "error" || row?.status === "needs_reauth"
                    ? <Badge variant="warning">Needs attention</Badge>
                    : <Badge variant="outline">Not connected</Badge>}
                </div>
                <CardDescription>
                  {p.desc}
                  {row?.display_name && isConnected && (
                    <span className="block text-xs mt-1">as {row.display_name}</span>
                  )}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {isConnected ? (
                  <DisconnectButton provider={p.provider} />
                ) : p.connectHref ? (
                  p.configured ? (
                    <Link
                      href={p.connectHref}
                      className="inline-flex h-10 w-full items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
                    >Connect</Link>
                  ) : (
                    <Button className="w-full" disabled title="Set GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET in env">Connect</Button>
                  )
                ) : (
                  <Button className="w-full" disabled title="Provider credentials required — see DEVELOPMENT_STATUS.md">Connect</Button>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        OAuth flows require per-provider client credentials. See <code>.env.example</code> for the keys.
      </p>
    </div>
  );
}
