"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import {
  BookOpen, Bot, CreditCard, Crown, LayoutDashboard, LifeBuoy, LineChart,
  MessageSquare, Plug, Settings, ShieldCheck, ShoppingBag, Users, Workflow,
} from "lucide-react";

const nav = [
  { href: "/dashboard", icon: LayoutDashboard, label: "Overview" },
  { href: "/dashboard/employees", icon: Bot, label: "AI Employees" },
  { href: "/dashboard/marketplace", icon: ShoppingBag, label: "Marketplace" },
  { href: "/dashboard/conversations", icon: MessageSquare, label: "Conversations" },
  { href: "/dashboard/leads", icon: Users, label: "Leads & Customers" },
  { href: "/dashboard/approvals", icon: ShieldCheck, label: "Approvals" },
  { href: "/dashboard/workflows", icon: Workflow, label: "Workflows" },
  { href: "/dashboard/knowledge", icon: BookOpen, label: "Knowledge Base" },
  { href: "/dashboard/integrations", icon: Plug, label: "Integrations" },
  { href: "/dashboard/analytics", icon: LineChart, label: "Analytics" },
  { href: "/dashboard/billing", icon: CreditCard, label: "Billing" },
  { href: "/dashboard/settings", icon: Settings, label: "Settings" },
];

export default function Sidebar({
  orgName, orgSlug, role, isPlatformAdmin,
}: { orgName: string; orgSlug: string; role: string; isPlatformAdmin?: boolean }) {
  const pathname = usePathname();
  return (
    <aside className="w-60 min-h-screen border-r bg-background flex flex-col">
      <div className="h-14 px-4 flex items-center border-b">
        <Link href="/dashboard" className="flex items-center gap-2 font-semibold text-sm">
          <span className="h-7 w-7 rounded-md bg-primary text-primary-foreground grid place-items-center text-xs">W</span>
          <span className="truncate">{orgName}</span>
        </Link>
      </div>
      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {nav.map((item) => {
          const active = pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(item.href));
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
                active
                  ? "bg-accent text-accent-foreground font-medium"
                  : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
              )}
            >
              <item.icon className="h-4 w-4" />
              {item.label}
            </Link>
          );
        })}
      </nav>
      <div className="p-3 border-t text-xs text-muted-foreground">
        <div className="flex items-center gap-2 mb-1">
          <LifeBuoy className="h-3.5 w-3.5" />
          <span>Role: <span className="capitalize text-foreground">{role}</span></span>
        </div>
        <div className="text-[10px] truncate opacity-60">{orgSlug}</div>
        {isPlatformAdmin && (
          <Link
            href="/admin"
            className="mt-3 flex items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 px-2 py-1 text-[11px] text-amber-700 dark:text-amber-300 hover:bg-amber-500/10"
          >
            <Crown className="h-3 w-3" /> Platform admin
          </Link>
        )}
      </div>
    </aside>
  );
}
