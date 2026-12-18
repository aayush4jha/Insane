import Link from "next/link";
import { serviceQuery } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatINR } from "@/lib/utils";
import { Check } from "lucide-react";

export const dynamic = "force-dynamic";

interface PlanRow {
  code: string;
  name: string;
  monthly_price_inr: number;
  limits: Record<string, number | null>;
  features: Record<string, boolean>;
}

export default async function PricingPage() {
  let plans: PlanRow[] = [];
  try {
    plans = await serviceQuery<PlanRow>(
      "select code, name, monthly_price_inr, limits, features from plans where active = true order by monthly_price_inr",
    );
  } catch {
    // DB not reachable (first-time preview before migrations). Fall back to the seeded defaults.
    plans = [
      { code: "starter", name: "Starter", monthly_price_inr: 2499, limits: { max_employees: 2, monthly_messages: 5000 }, features: { workflows: false, voice: false } },
      { code: "growth", name: "Growth", monthly_price_inr: 7999, limits: { max_employees: 5, monthly_messages: 25000 }, features: { workflows: true, voice: false } },
      { code: "business", name: "Business", monthly_price_inr: 19999, limits: { max_employees: 15, monthly_messages: 120000 }, features: { workflows: true, voice: true } },
      { code: "enterprise", name: "Enterprise", monthly_price_inr: 0, limits: { max_employees: null, monthly_messages: null }, features: { workflows: true, voice: true, sso: true } },
    ];
  }

  return (
    <section className="container mx-auto px-6 py-20 max-w-6xl">
      <div className="text-center mb-14">
        <h1 className="text-4xl md:text-5xl font-semibold tracking-tight">Simple pricing. Real usage.</h1>
        <p className="mt-4 text-muted-foreground max-w-xl mx-auto">
          Pay for what your AI employees actually do. No per-seat tax, no surprise overages.
        </p>
      </div>

      <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
        {plans.map((p) => {
          const featured = p.code === "growth";
          return (
            <Card key={p.code} className={featured ? "border-foreground shadow-md" : ""}>
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  {p.name}
                  {featured && <span className="text-[10px] font-medium rounded-full bg-primary text-primary-foreground px-2 py-0.5">Most popular</span>}
                </CardTitle>
                <div className="mt-2">
                  {p.monthly_price_inr > 0 ? (
                    <>
                      <span className="text-3xl font-semibold">{formatINR(p.monthly_price_inr)}</span>
                      <span className="text-sm text-muted-foreground">/month</span>
                    </>
                  ) : (
                    <span className="text-3xl font-semibold">Custom</span>
                  )}
                </div>
                <CardDescription className="mt-2">
                  {p.limits.max_employees != null ? `Up to ${p.limits.max_employees} AI employees` : "Unlimited AI employees"}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <Feature>{p.limits.monthly_messages != null ? `${p.limits.monthly_messages.toLocaleString()} messages / month` : "Negotiated volume"}</Feature>
                <Feature>Email, WhatsApp, web chat</Feature>
                {p.features.workflows && <Feature>Workflow automation</Feature>}
                {p.features.voice && <Feature>Voice employees</Feature>}
                {p.features.sso && <Feature>SSO · audit log · DPA</Feature>}
                <Feature>Knowledge base + RAG</Feature>
                <Feature>Human-in-the-loop approvals</Feature>
                <div className="pt-4">
                  <Link href={p.code === "enterprise" ? "/contact" : "/signup"}>
                    <Button className="w-full" variant={featured ? "default" : "outline"}>
                      {p.code === "enterprise" ? "Contact sales" : "Start free"}
                    </Button>
                  </Link>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </section>
  );
}

function Feature({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2">
      <Check className="h-4 w-4 mt-0.5 text-emerald-600 shrink-0" />
      <span>{children}</span>
    </div>
  );
}
