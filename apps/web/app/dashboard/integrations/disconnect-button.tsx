"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export default function DisconnectButton({ provider }: { provider: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      className="w-full"
      disabled={pending}
      onClick={() => {
        if (!confirm(`Disconnect ${provider}? Tools using it will stop working.`)) return;
        start(async () => {
          const r = await fetch(`/api/integrations/${encodeURIComponent(provider)}`, { method: "DELETE" });
          if (r.ok) router.refresh();
        });
      }}
    >
      {pending ? "Disconnecting…" : "Disconnect"}
    </Button>
  );
}
