"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

declare global {
  interface Window {
    Razorpay?: new (opts: Record<string, unknown>) => { open: () => void };
  }
}

const RAZORPAY_SCRIPT = "https://checkout.razorpay.com/v1/checkout.js";

async function ensureScript(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (window.Razorpay) return true;
  return new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = RAZORPAY_SCRIPT;
    s.onload = () => resolve(!!window.Razorpay);
    s.onerror = () => resolve(false);
    document.head.appendChild(s);
  });
}

export default function CheckoutButton({
  planCode,
  planName,
  priceInr,
  variant = "default",
  disabled = false,
}: {
  planCode: "starter" | "growth" | "business";
  planName: string;
  priceInr: number;
  variant?: "default" | "outline";
  disabled?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function start() {
    setBusy(true); setErr(null);
    try {
      const res = await fetch("/api/billing/razorpay/order", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ plan_code: planCode }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setErr(j.detail ?? j.error ?? `HTTP ${res.status}`);
        return;
      }
      const order = await res.json() as {
        order_id: string; amount: number; currency: string; key_id: string;
      };

      if (!(await ensureScript())) {
        setErr("Could not load Razorpay. Check your connection and retry.");
        return;
      }

      const rzp = new window.Razorpay!({
        key: order.key_id,
        amount: order.amount,
        currency: order.currency,
        name: "Workforce AI",
        description: `${planName} plan`,
        order_id: order.order_id,
        theme: { color: "#111827" },
        handler: async (resp: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
          const v = await fetch("/api/billing/razorpay/verify", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ ...resp, plan_code: planCode }),
          });
          if (v.ok) {
            router.push("/dashboard/billing?paid=1");
            router.refresh();
          } else {
            const j = await v.json().catch(() => ({}));
            setErr(`Payment captured but verification failed: ${j.error ?? v.statusText}`);
          }
        },
      });
      rzp.open();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <Button onClick={start} disabled={disabled || busy} variant={variant}>
        {busy ? "Starting checkout…" : `Upgrade to ${planName} · ₹${priceInr.toLocaleString("en-IN")}/mo`}
      </Button>
      {err && <p className="text-xs text-destructive mt-2">{err}</p>}
    </div>
  );
}
