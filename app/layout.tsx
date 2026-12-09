import type { Metadata } from "next";
import Navbar from "@/components/Navbar";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Loophole — System & Architecture Checker", template: "%s | Loophole" },
  description: "Showcase and stress-test systems, audit database policies, and forecast infrastructure usage.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><Navbar />{children}</body></html>;
}
