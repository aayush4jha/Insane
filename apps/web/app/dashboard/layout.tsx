import Link from "next/link";
import { requireActiveOrg } from "@/lib/auth";
import { isPlatformAdmin } from "@/lib/platform-admin";
import Sidebar from "./sidebar";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, membership } = await requireActiveOrg();
  const platformAdmin = isPlatformAdmin(user);

  return (
    <div className="min-h-screen bg-muted/30">
      <div className="flex">
        <Sidebar
          orgName={membership.organizationName}
          orgSlug={membership.organizationSlug}
          role={membership.role}
          isPlatformAdmin={platformAdmin}
        />
        <div className="flex-1 min-w-0">
          <header className="h-14 border-b bg-background flex items-center justify-between px-6">
            <div className="text-sm text-muted-foreground">
              {membership.organizationName}
            </div>
            <div className="flex items-center gap-3 text-sm">
              <span className="text-muted-foreground hidden md:inline">{user.email}</span>
              <Link href="/api/auth/signout" className="text-muted-foreground hover:text-foreground">Sign out</Link>
            </div>
          </header>
          <main className="p-6">{children}</main>
        </div>
      </div>
    </div>
  );
}
