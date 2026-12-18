"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const INDUSTRIES = [
  "Real estate", "E-commerce", "Healthcare", "Education",
  "SaaS / Software", "Professional services", "Recruitment", "Other",
];

export default function OnboardingForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [industry, setIndustry] = useState(INDUSTRIES[0]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErr(null);
    const res = await fetch("/api/organizations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, industry }),
    });
    setLoading(false);
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setErr(j.error ?? "Failed to create organization");
      return;
    }
    router.push("/dashboard");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label className="text-sm font-medium" htmlFor="name">Company name</label>
        <Input id="name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Acme Realty" />
      </div>
      <div>
        <label className="text-sm font-medium" htmlFor="industry">Industry</label>
        <select
          id="industry"
          value={industry}
          onChange={(e) => setIndustry(e.target.value)}
          className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
        >
          {INDUSTRIES.map((i) => <option key={i}>{i}</option>)}
        </select>
      </div>
      {err && <p className="text-sm text-destructive">{err}</p>}
      <Button className="w-full" disabled={loading}>{loading ? "Creating…" : "Create workspace"}</Button>
    </form>
  );
}
