import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Workforce AI — Your Business. Your AI Workforce.",
  description:
    "Hire, configure and deploy AI employees that handle sales, support, operations and everyday business workflows — 24/7.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
  openGraph: {
    title: "Workforce AI",
    description: "Your Business. Your AI Workforce.",
    type: "website",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
