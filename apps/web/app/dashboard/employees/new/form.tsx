"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function CreateEmployeeForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [department, setDepartment] = useState("");
  const [instructions, setInstructions] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErr(null);
    const res = await fetch("/api/employees", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, role, department, instructions }),
    });
    setLoading(false);
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setErr(j.error ?? "Failed to create employee");
      return;
    }
    const { id } = await res.json();
    router.push(`/dashboard/employees/${id}`);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label className="text-sm font-medium" htmlFor="name">Name</label>
        <Input id="name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Ava, Max, …" />
      </div>
      <div>
        <label className="text-sm font-medium" htmlFor="role">Role</label>
        <Input id="role" required value={role} onChange={(e) => setRole(e.target.value)} placeholder="AI Sales Executive" />
      </div>
      <div>
        <label className="text-sm font-medium" htmlFor="department">Department</label>
        <Input id="department" value={department} onChange={(e) => setDepartment(e.target.value)} placeholder="Sales" />
      </div>
      <div>
        <label className="text-sm font-medium" htmlFor="instructions">Operating instructions</label>
        <textarea
          id="instructions"
          required
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          rows={10}
          className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          placeholder="You are a… You should… You must never… When unsure, escalate to a human."
        />
        <p className="text-xs text-muted-foreground mt-1">
          Tell them who they are, what to do, what not to do, and when to escalate.
        </p>
      </div>
      {err && <p className="text-sm text-destructive">{err}</p>}
      <div className="flex gap-2">
        <Button disabled={loading}>{loading ? "Creating…" : "Create employee"}</Button>
      </div>
    </form>
  );
}
