import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-40 w-full border-b bg-background/80 backdrop-blur">
        <div className="container mx-auto flex h-16 items-center justify-between px-6">
          <Link href="/" className="flex items-center gap-2 font-semibold">
            <span className="h-8 w-8 rounded-md bg-primary text-primary-foreground grid place-items-center text-sm">
              W
            </span>
            Workforce AI
          </Link>
          <nav className="hidden md:flex items-center gap-8 text-sm text-muted-foreground">
            <Link href="/employees" className="hover:text-foreground">AI Employees</Link>
            <Link href="/marketplace" className="hover:text-foreground">Marketplace</Link>
            <Link href="/pricing" className="hover:text-foreground">Pricing</Link>
            <Link href="/security" className="hover:text-foreground">Security</Link>
            <Link href="/docs" className="hover:text-foreground">Docs</Link>
          </nav>
          <div className="flex items-center gap-2">
            <Link href="/login">
              <Button variant="ghost" size="sm">Login</Button>
            </Link>
            <Link href="/signup">
              <Button size="sm">Start free</Button>
            </Link>
          </div>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t">
        <div className="container mx-auto px-6 py-10 text-sm text-muted-foreground grid md:grid-cols-4 gap-8">
          <div>
            <div className="font-semibold text-foreground mb-2">Workforce AI</div>
            <p>Your Business. Your AI Workforce.</p>
          </div>
          <div>
            <div className="font-medium text-foreground mb-2">Product</div>
            <ul className="space-y-1">
              <li><Link href="/employees">AI Employees</Link></li>
              <li><Link href="/marketplace">Marketplace</Link></li>
              <li><Link href="/integrations">Integrations</Link></li>
              <li><Link href="/pricing">Pricing</Link></li>
            </ul>
          </div>
          <div>
            <div className="font-medium text-foreground mb-2">Company</div>
            <ul className="space-y-1">
              <li><Link href="/about">About</Link></li>
              <li><Link href="/contact">Contact</Link></li>
              <li><Link href="/book-demo">Book a demo</Link></li>
            </ul>
          </div>
          <div>
            <div className="font-medium text-foreground mb-2">Legal</div>
            <ul className="space-y-1">
              <li><Link href="/privacy">Privacy</Link></li>
              <li><Link href="/terms">Terms</Link></li>
              <li><Link href="/security">Security</Link></li>
            </ul>
          </div>
        </div>
      </footer>
    </div>
  );
}
