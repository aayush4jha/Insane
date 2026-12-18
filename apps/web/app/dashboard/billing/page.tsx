import { requireActiveOrg } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatINR } from "@/lib/utils";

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

export default async function BillingPage() {
  const { user, membership } = await requireActiveOrg();
  const sub = await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      const r = await c.query<Sub>(`
        select s.status, s.trial_ends_at, s.current_period_end,
               p.name as plan_name, p.code as plan_code, p.monthly_price_inr, p.limits,
               (select count(*)::int from ai_employees where organization_id = $1 and status != 'archived') as employees_count
          from subscriptions s join plans p on p.id = s.plan_id
         where s.organization_id = $1
      `, [membership.organizationId]);
      return r.rows[0];
    },
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Billing</h1>
        <p className="text-sm text-muted-foreground">Your plan, usage and invoices.</p>
      </div>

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
          <div>
            Employees: <span className="text-foreground">{sub?.employees_count} / {sub?.limits?.max_employees ?? "∞"}</span>
          </div>
          {sub?.trial_ends_at && sub.status === "trialing" && (
            <div>Trial ends {new Date(sub.trial_ends_at).toLocaleDateString()}</div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Payment</CardTitle>
          <CardDescription>Razorpay (India) and Stripe (international) checkout wire up when provider keys are set in env.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button disabled>Manage subscription</Button>
        </CardContent>
      </Card>
    </div>
  );
}
