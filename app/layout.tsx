import type { Metadata } from "next";
import Link from "next/link";
import Composer from "@/components/Composer";
import Navbar from "@/components/Navbar";
import "@fontsource-variable/geist";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
import "./design.css";

export const metadata: Metadata = {
  title: { default: "Loophole — System & Architecture Checker", template: "%s | Loophole" },
  description: "Showcase and stress-test systems, audit database policies, and forecast infrastructure usage.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><Navbar /><Composer />{children}
    <footer className="mx-auto max-w-[1600px] px-4 py-6 text-sm text-[var(--muted)] lg:px-6">
      <nav aria-label="Legal" className="flex flex-wrap gap-3">
        <Link className="underline underline-offset-4" href="/terms">Terms</Link>
        <Link className="underline underline-offset-4" href="/privacy">Privacy</Link>
      </nav>
    </footer>
  </body></html>;
}
