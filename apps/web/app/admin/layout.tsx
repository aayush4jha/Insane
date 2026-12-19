import Link from "next/link";
import { requirePlatformAdmin } from "@/lib/platform-admin";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePlatformAdmin();
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-muted/30">
        <div className="max-w-6xl mx-auto px-6 py-3 flex items-center gap-6 text-sm">
          <Link href="/admin" className="font-semibold">Platform admin</Link>
          <Link href="/admin/orgs" className="text-muted-foreground hover:text-foreground">Organizations</Link>
          <div className="ml-auto flex items-center gap-3">
            <span className="text-muted-foreground text-xs">{user.email}</span>
            <Link href="/dashboard" className="text-xs text-muted-foreground hover:text-foreground">
              Exit admin
            </Link>
          </div>
        </div>
      </header>
      <main className="max-w-6xl mx-auto px-6 py-8">{children}</main>
    </div>
  );
}
