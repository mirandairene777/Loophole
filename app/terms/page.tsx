import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Terms of Service" };

export default function TermsPage() {
  return <main className="mx-auto max-w-3xl space-y-5 px-5 py-12 leading-relaxed">
    <h1 className="text-3xl font-semibold">Terms of Service</h1>
    <p>Loophole provides a public project showcase, a static database policy analyzer, and a Supabase usage and billing predictor. The basic CLI is free. The homepage includes three free reports per browser. Optional Pro renews monthly at $9 through Paddle until canceled. Manage your subscription through your Paddle receipt.</p>
    <h2 className="text-xl font-semibold">Accounts and acceptable use</h2>
    <p>You are responsible for your account and the material you submit. Only upload builds, schemas, and other material you have permission to use and share. Public projects and their assets may be viewed by others. Keep credentials and confidential material out of public submissions. Do not interfere with other users or use the service to test systems without permission.</p>
    <h2 className="text-xl font-semibold">Reports and forecasts</h2>
    <p>Loophole’s results are estimates and review aids. Use your own testing and provider invoices to verify them. Your statutory consumer rights continue to apply.</p>
    <p>See the <Link className="underline" href="/privacy">privacy policy</Link> for how Loophole processes data.</p>
  </main>;
}
