import { requireActiveOrg } from "@/lib/auth";
import { withTenant, serviceQuery } from "@/lib/db";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatINR } from "@/lib/utils";
import CheckoutButton from "./checkout-button";

interface Sub {
  status: string;
  trial_ends_at: string | null;
  current_period_end: string | null;
  plan_name: string;
  plan_code: string;
  monthly_price_inr: number;
  limits: Record<string, number | null>;
  employees_count: number;
}
interface PlanRow {
  code: "starter" | "growth" | "business" | "enterprise";
  name: string;
  monthly_price_inr: number;
}
interface Invoice {
  id: string;
  amount_inr: number;
  status: string;
  provider_invoice_id: string | null;
  issued_at: string;
  paid_at: string | null;
}

export const dynamic = "force-dynamic";

export default async function BillingPage({
  searchParams,
}: { searchParams: Promise<{ paid?: string; reason?: string }> }) {
  const sp = await searchParams;
  const { user, membership } = await requireActiveOrg();

  const { sub, invoices } = await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      const s = await c.query<Sub>(`
        select s.status, s.trial_ends_at, s.current_period_end,
               p.name as plan_name, p.code as plan_code, p.monthly_price_inr, p.limits,
               (select count(*)::int from ai_employees where organization_id = $1 and status != 'archived') as employees_count
          from subscriptions s join plans p on p.id = s.plan_id
         where s.organization_id = $1
      `, [membership.organizationId]);
      const inv = await c.query<Invoice>(
        `select id, amount_inr, status, provider_invoice_id, issued_at, paid_at
           from invoices where organization_id = $1 order by issued_at desc limit 12`,
        [membership.organizationId],
      );
      return { sub: s.rows[0], invoices: inv.rows };
    },
  );

  const plans = await serviceQuery<PlanRow>(
    "select code, name, monthly_price_inr from plans where active = true order by monthly_price_inr",
  );
  const configured = !!process.env.RAZORPAY_KEY_ID;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Billing</h1>
        <p className="text-sm text-muted-foreground">Your plan, usage and invoices.</p>
      </div>

      {sp.paid === "1" && (
        <Card className="border-emerald-500/40 bg-emerald-500/5">
          <CardContent className="py-4 text-sm">Payment received. Your plan has been upgraded.</CardContent>
        </Card>
      )}
      {sp.reason === "plan_limit" && (
        <Card className="border-amber-500/40 bg-amber-500/5">
          <CardContent className="py-4 text-sm">
            You've hit your plan's employee limit. Upgrade below to hire more.
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <div className="flex items-start justify-between">
            <div>
              <CardTitle className="text-base">Current plan</CardTitle>
              <CardDescription>
                {sub?.plan_name ?? "No plan"} · <Badge variant={sub?.status === "trialing" ? "warning" : "success"}>{sub?.status}</Badge>
              </CardDescription>
            </div>
            <div className="text-right">
              <div className="text-2xl font-semibold">{sub ? formatINR(sub.monthly_price_inr) : "—"}</div>
              <div className="text-xs text-muted-foreground">/month</div>
            </div>
          </div>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground space-y-2">
          <div>Employees: <span className="text-foreground">{sub?.employees_count} / {sub?.limits?.max_employees ?? "∞"}</span></div>
          {sub?.trial_ends_at && sub.status === "trialing" && (
            <div>Trial ends {new Date(sub.trial_ends_at).toLocaleDateString()}</div>
          )}
          {sub?.current_period_end && sub.status === "active" && (
            <div>Renews {new Date(sub.current_period_end).toLocaleDateString()}</div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Upgrade</CardTitle>
          <CardDescription>
            Pay via Razorpay (UPI, cards, netbanking). Monthly billing, cancel anytime.
            {!configured && " Razorpay keys aren't set in env yet — buttons are disabled below."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-3">
            {plans.filter((p) => p.monthly_price_inr > 0 && p.code !== sub?.plan_code).map((p) => (
              <CheckoutButton
                key={p.code}
                planCode={p.code as "starter" | "growth" | "business"}
                planName={p.name}
                priceInr={p.monthly_price_inr}
                variant={p.code === "growth" ? "default" : "outline"}
                disabled={!configured}
              />
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Invoices</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {invoices.length === 0 ? (
            <div className="p-6 text-sm text-muted-foreground">No invoices yet.</div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="text-left px-4 py-2 font-medium">Amount</th>
                  <th className="text-left px-4 py-2 font-medium">Status</th>
                  <th className="text-left px-4 py-2 font-medium">Provider id</th>
                  <th className="text-left px-4 py-2 font-medium">Issued</th>
                  <th className="text-left px-4 py-2 font-medium">Paid</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((i) => (
                  <tr key={i.id} className="border-t">
                    <td className="px-4 py-2 tabular-nums">{formatINR(i.amount_inr)}</td>
                    <td className="px-4 py-2"><Badge variant={i.status === "paid" ? "success" : "warning"}>{i.status}</Badge></td>
                    <td className="px-4 py-2 font-mono text-xs text-muted-foreground">{i.provider_invoice_id ?? "—"}</td>
                    <td className="px-4 py-2 text-muted-foreground">{new Date(i.issued_at).toLocaleDateString()}</td>
                    <td className="px-4 py-2 text-muted-foreground">{i.paid_at ? new Date(i.paid_at).toLocaleDateString() : "—"}</td>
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
