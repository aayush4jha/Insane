import Link from "next/link";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen grid lg:grid-cols-2">
      <div className="hidden lg:flex bg-primary text-primary-foreground p-12 flex-col justify-between">
        <Link href="/" className="font-semibold flex items-center gap-2">
          <span className="h-8 w-8 rounded-md bg-primary-foreground text-primary grid place-items-center text-sm">W</span>
          Workforce AI
        </Link>
        <blockquote className="space-y-4 max-w-md">
          <p className="text-lg leading-relaxed">
            “Our AI Sales Executive qualifies every website lead within 30 seconds — the only
            overnight hire we've ever had who actually shows up.”
          </p>
          <footer className="text-sm opacity-70">Workforce AI customer (illustrative)</footer>
        </blockquote>
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">{children}</div>
      </div>
    </div>
  );
}
