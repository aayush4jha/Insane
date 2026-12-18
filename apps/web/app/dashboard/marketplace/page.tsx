import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Headphones, LineChart, Phone, Workflow } from "lucide-react";

export const MARKETPLACE_TEMPLATES = [
  {
    code: "sales_executive",
    name: "AI Sales Executive",
    role: "Qualifies leads, books demos, updates CRM",
    department: "Sales",
    icon: LineChart,
    tags: ["Lead qualification", "CRM", "Email", "WhatsApp"],
    instructions: `You are an AI Sales Executive. Qualify inbound leads by asking about their need, budget, timeline and decision authority (BANT). Keep replies short and specific. Never invent inventory, pricing, discounts or commitments. Hand off to a human when the lead asks to speak to someone, or when confidence is low. Always log the outcome to CRM.`,
  },
  {
    code: "support_executive",
    name: "AI Customer Support",
    role: "Answers from your KB, escalates when needed",
    department: "Support",
    icon: Headphones,
    tags: ["Knowledge base", "Tickets", "Order lookup"],
    instructions: `You are an AI Customer Support Executive. Answer only from the approved knowledge base and connected systems. If information is missing, say so and either create a ticket or escalate. Never fabricate order status, refund timelines or policy. Mirror the customer's tone, stay patient, and summarize before escalating.`,
  },
  {
    code: "receptionist",
    name: "AI Receptionist",
    role: "Handles inbound calls & chats, books meetings",
    department: "Front desk",
    icon: Phone,
    tags: ["Voice", "Calendar", "Appointments"],
    instructions: `You are an AI Receptionist. Introduce yourself as an AI assistant. Collect name, reason for calling, callback number. Book appointments only in available slots on the connected calendar. Route urgent calls per the escalation rules. Record every call summary. Never promise anything outside the stated booking policy.`,
  },
  {
    code: "operations_executive",
    name: "AI Operations",
    role: "Reads email, extracts data, triggers workflows",
    department: "Operations",
    icon: Workflow,
    tags: ["Email triage", "Invoice OCR", "Workflows"],
    instructions: `You are an AI Operations Executive. Classify inbound email, extract structured data from documents, and trigger the appropriate workflow. Any financially consequential or irreversible action (refunds, external payments, data deletions) requires an approval request — never execute without one.`,
  },
] as const;

export default function MarketplacePage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Marketplace</h1>
        <p className="text-sm text-muted-foreground">
          Pre-built AI employees. Clone one into your workspace, then configure its knowledge,
          tools and permissions.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {MARKETPLACE_TEMPLATES.map((t) => (
          <Card key={t.code}>
            <CardHeader>
              <div className="flex items-start justify-between">
                <div>
                  <div className="h-10 w-10 rounded-md bg-primary/5 grid place-items-center mb-3">
                    <t.icon className="h-5 w-5" />
                  </div>
                  <CardTitle className="text-base">{t.name}</CardTitle>
                  <CardDescription className="mt-1">{t.role}</CardDescription>
                </div>
                <Badge variant="outline">{t.department}</Badge>
              </div>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-1.5 mb-5">
                {t.tags.map((tag) => (
                  <Badge key={tag} variant="secondary" className="text-[10px]">{tag}</Badge>
                ))}
              </div>
              <form action="/api/employees/from-template" method="post">
                <input type="hidden" name="template_code" value={t.code} />
                <Button type="submit" className="w-full">Hire this employee</Button>
              </form>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="text-center pt-4">
        <Link href="/dashboard/employees/new" className="text-sm text-muted-foreground hover:text-foreground">
          Or build a custom AI employee →
        </Link>
      </div>
    </div>
  );
}
