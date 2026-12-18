import { requireActiveOrg } from "@/lib/auth";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default async function SettingsPage() {
  const { user, membership } = await requireActiveOrg();
  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Organization</CardTitle>
          <CardDescription>{membership.organizationName}</CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">Slug: <code>{membership.organizationSlug}</code></CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">You</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          <div>{user.fullName ?? user.email}</div>
          <div>{user.email}</div>
          <div>Role: <span className="capitalize">{membership.role}</span></div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Team</CardTitle>
          <CardDescription>Invite teammates. Role management lives here.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button disabled>Invite teammate</Button>
        </CardContent>
      </Card>
    </div>
  );
}
