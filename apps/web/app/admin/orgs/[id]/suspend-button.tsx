"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export default function SuspendButton({ id, suspended }: { id: string; suspended: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant={suspended ? "outline" : "destructive"}
      disabled={pending}
      onClick={() => {
        const verb = suspended ? "restore" : "suspend";
        if (!confirm(`${verb} this organization? Members lose access immediately.`)) return;
        start(async () => {
          const r = await fetch(`/api/admin/orgs/${id}/${verb}`, { method: "POST" });
          if (r.ok) router.refresh();
        });
      }}
    >
      {pending ? "…" : suspended ? "Restore" : "Suspend"}
    </Button>
  );
}
