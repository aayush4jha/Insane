import { redirect } from "next/navigation";
import { requireUser, getMemberships } from "@/lib/auth";
import OnboardingForm from "./form";

export default async function OnboardingPage() {
  const user = await requireUser();
  const memberships = await getMemberships(user.id);
  if (memberships.length > 0) redirect("/dashboard");

  return (
    <div className="min-h-screen grid place-items-center p-6">
      <div className="w-full max-w-md">
        <h1 className="text-2xl font-semibold mb-2">Create your organization</h1>
        <p className="text-sm text-muted-foreground mb-6">
          This is your workspace. You can invite your team later.
        </p>
        <OnboardingForm />
      </div>
    </div>
  );
}
