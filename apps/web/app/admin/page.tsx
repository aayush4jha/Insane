import { serviceQuery } from "@/lib/db";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatINR } from "@/lib/utils";

interface Totals {
  orgs: number;
  users: number;
  employees: number;
  active_employees: number;
  conversations_7d: number;
  messages_7d: number;
  tokens_7d: number;
  paid_subs: number;
  mrr_inr: number;
}

export default async function PlatformOverviewPage() {
  const rows = await serviceQuery<Totals>(
    `
    with ms as (
      select count(*) filter (where created_at > now() - interval '7 days') as messages_7d,
             coalesce(sum(coalesce(tokens_input,0) + coalesce(tokens_output,0))
               filter (where created_at > now() - interval '7 days'), 0)::int as tokens_7d
        from messages
    ),
    cv as (
      select count(*) filter (where started_at > now() - interval '7 days') as conversations_7d
        from conversations
    ),
    subs as (
      select count(*) filter (where s.status = 'active') as paid_subs,
             coalesce(sum(p.monthly_price_inr) filter (where s.status = 'active'), 0)::bigint as mrr_inr
        from subscriptions s
        join plans p on p.id = s.plan_id
    )
    select
      (select count(*) from organizations where deleted_at is null)::int as orgs,
      (select count(*) from users)::int as users,
      (select count(*) from ai_employees)::int as employees,
      (select count(*) from ai_employees where status = 'active')::int as active_employees,
      cv.conversations_7d::int,
      ms.messages_7d::int,
      ms.tokens_7d::int,
      subs.paid_subs::int,
      subs.mrr_inr
    from ms, cv, subs
    `,
  );
  const t = rows[0];

  const cards: Array<[string, string, string]> = [
    ["Organizations", String(t?.orgs ?? 0), "live, not soft-deleted"],
    ["Users", String(t?.users ?? 0), "all time"],
    ["AI employees", `${t?.active_employees ?? 0} / ${t?.employees ?? 0}`, "active / total"],
    ["Conversations · 7d", String(t?.conversations_7d ?? 0), "started in last 7 days"],
    ["Messages · 7d", String(t?.messages_7d ?? 0), "human + assistant combined"],
    ["Tokens · 7d", String(t?.tokens_7d ?? 0), "input + output"],
    ["Active subscriptions", String(t?.paid_subs ?? 0), "non-trial, non-cancelled"],
    ["MRR (INR)", formatINR(Number(t?.mrr_inr ?? 0)), "sum of active plan prices"],
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Platform overview</h1>
        <p className="text-sm text-muted-foreground">Cross-tenant metrics, bypassing RLS.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map(([label, value, hint]) => (
          <Card key={label}>
            <CardHeader className="pb-2">
              <CardDescription className="text-xs">{label}</CardDescription>
              <CardTitle className="text-2xl">{value}</CardTitle>
            </CardHeader>
            <CardContent><div className="text-xs text-muted-foreground">{hint}</div></CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
