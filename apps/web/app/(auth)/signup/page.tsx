"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function SignupPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setLoading(true);
    const sb = supabaseBrowser();
    const { error } = await sb.auth.signUp({
      email,
      password,
      options: { data: { full_name: name } },
    });
    setLoading(false);
    if (error) {
      setErr(error.message);
      return;
    }
    await fetch("/api/auth/sync", { method: "POST" });
    router.push("/onboarding");
    router.refresh();
  }

  return (
    <>
      <h1 className="text-2xl font-semibold mb-2">Create your workspace</h1>
      <p className="text-sm text-muted-foreground mb-6">14-day free trial. No credit card.</p>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="text-sm font-medium" htmlFor="name">Your name</label>
          <Input id="name" required value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label className="text-sm font-medium" htmlFor="email">Work email</label>
          <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label className="text-sm font-medium" htmlFor="password">Password</label>
          <Input id="password" type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {err && <p className="text-sm text-destructive">{err}</p>}
        <Button className="w-full" disabled={loading}>{loading ? "Creating…" : "Create account"}</Button>
      </form>
      <p className="text-sm text-muted-foreground mt-6 text-center">
        Already have an account? <Link href="/login" className="text-foreground font-medium">Sign in</Link>
      </p>
    </>
  );
}
