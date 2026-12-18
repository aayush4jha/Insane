import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowRight, Headphones, LineChart, MessageSquare, Phone, Sparkles, Workflow } from "lucide-react";

const employees = [
  {
    icon: LineChart,
    name: "AI Sales Executive",
    blurb: "Qualifies leads, schedules demos, updates your CRM and chases follow-ups while you sleep.",
  },
  {
    icon: Headphones,
    name: "AI Customer Support",
    blurb: "Answers from your knowledge base, pulls live order data, raises tickets and escalates when it matters.",
  },
  {
    icon: Phone,
    name: "AI Receptionist",
    blurb: "Takes inbound calls and chats, collects details, books on Google Calendar, routes urgent calls to humans.",
  },
  {
    icon: Workflow,
    name: "AI Operations",
    blurb: "Reads emails, extracts data from invoices, updates records and triggers approval workflows.",
  },
];

export default function HomePage() {
  return (
    <>
      {/* Hero */}
      <section className="container mx-auto px-6 pt-24 pb-20 text-center max-w-4xl">
        <div className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs text-muted-foreground mb-8">
          <Sparkles className="h-3.5 w-3.5" />
          AI employees, not another chatbot
        </div>
        <h1 className="text-5xl md:text-7xl font-semibold tracking-tight">
          Meet your new <br className="hidden md:block" /> AI workforce.
        </h1>
        <p className="mt-6 text-lg text-muted-foreground max-w-2xl mx-auto">
          Deploy intelligent AI employees that handle sales, customer support, reception and
          everyday business workflows — 24/7, on your channels, with your knowledge, and
          under your permissions.
        </p>
        <div className="mt-10 flex items-center justify-center gap-3">
          <Link href="/signup">
            <Button size="lg" className="gap-2">
              Start free <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
          <Link href="/book-demo">
            <Button size="lg" variant="outline">Book a demo</Button>
          </Link>
        </div>
        <p className="mt-4 text-xs text-muted-foreground">No credit card required · 14-day trial · Cancel anytime</p>
      </section>

      {/* Employee cards */}
      <section className="container mx-auto px-6 py-20">
        <div className="max-w-3xl mb-12">
          <h2 className="text-3xl md:text-4xl font-semibold tracking-tight">Pre-built employees, ready to hire</h2>
          <p className="mt-3 text-muted-foreground">
            Each employee has its own instructions, knowledge, tools and escalation rules.
            You configure what they do and what they are allowed to touch.
          </p>
        </div>
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
          {employees.map((e) => (
            <Card key={e.name} className="border-border/60">
              <CardHeader>
                <div className="h-10 w-10 rounded-md bg-primary/5 grid place-items-center mb-3">
                  <e.icon className="h-5 w-5" />
                </div>
                <CardTitle className="text-base">{e.name}</CardTitle>
                <CardDescription className="text-sm leading-relaxed">{e.blurb}</CardDescription>
              </CardHeader>
            </Card>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="container mx-auto px-6 py-20 border-t">
        <h2 className="text-3xl md:text-4xl font-semibold tracking-tight max-w-3xl">
          Three steps to a working AI employee.
        </h2>
        <div className="mt-12 grid md:grid-cols-3 gap-10">
          {[
            {
              n: "01",
              t: "Pick a role, or build your own",
              d: "Choose from the marketplace or define a new employee in minutes — identity, responsibilities, and what they cannot do.",
            },
            {
              n: "02",
              t: "Give it knowledge and tools",
              d: "Upload PDFs, docs, URLs and FAQs. Connect Gmail, Calendar, WhatsApp, your CRM — gated by per-tool permissions.",
            },
            {
              n: "03",
              t: "Deploy on your channels",
              d: "Embed the web widget, connect WhatsApp, forward a phone number. Monitor every conversation, step in anytime.",
            },
          ].map((s) => (
            <div key={s.n}>
              <div className="text-sm text-muted-foreground mb-2">{s.n}</div>
              <div className="font-medium mb-2">{s.t}</div>
              <p className="text-sm text-muted-foreground leading-relaxed">{s.d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="container mx-auto px-6 py-24">
        <div className="rounded-2xl border bg-card p-10 md:p-16 text-center">
          <MessageSquare className="h-10 w-10 mx-auto mb-4 text-muted-foreground" />
          <h2 className="text-3xl md:text-4xl font-semibold tracking-tight">
            Stop buying tools. Hire employees.
          </h2>
          <p className="mt-4 text-muted-foreground max-w-xl mx-auto">
            One platform, one workspace, every channel. From your first lead to your 10,000th
            support ticket.
          </p>
          <div className="mt-8 flex justify-center gap-3">
            <Link href="/signup"><Button size="lg">Start free</Button></Link>
            <Link href="/pricing"><Button size="lg" variant="outline">See pricing</Button></Link>
          </div>
        </div>
      </section>
    </>
  );
}
