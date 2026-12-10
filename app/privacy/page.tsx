import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  return <main className="mx-auto max-w-3xl space-y-5 px-5 py-12 leading-relaxed">
    <h1 className="text-3xl font-semibold">Privacy Policy</h1>
    <p>Loophole uses account and workspace data to operate the showcase, analyzer, billing predictor, and paid workspace features.</p>
    <h2 className="text-xl font-semibold">Accounts and submissions</h2>
    <p>Supabase provides authentication and data storage. Loophole uses your account identifier, email, and profile details to sign you in and associate your activity with your account. Google or GitHub processes the sign-in if you choose that provider. Public project details, builds, and feedback are visible to other visitors. Workspace snapshots are available to authorized workspace members.</p>
    <h2 className="text-xl font-semibold">Audit and monitor data</h2>
    <p>Static schema analysis runs in your browser. If you save an audit to a workspace, Loophole stores the submitted SQL and result there. The optional AI review sends the information used for the review to Google Gemini. Scheduled billing checks store the Supabase access token you provide in an encrypted vault and use it to retrieve usage. Workspace owners can remove the stored token. If you enable alerts, the selected destination receives billing alert details.</p>
    <h2 className="text-xl font-semibold">Payments and hosting</h2>
    <p>Paddle processes checkout, payment information, and subscription billing for Paddle purchases. Loophole stores the Paddle customer and subscription identifiers and status to manage workspace access. Vercel hosts the app and processes requests needed to serve it.</p>
    <p>For payment records and payment-related privacy requests, see <a className="underline" href="https://www.paddle.com/legal/privacy">Paddle’s privacy notice</a>. For questions about Loophole data, contact the Loophole maintainers through the <a className="underline" href="https://github.com/mirandairene777/Loophole">project repository</a>. Keep account information and credentials out of public issues.</p>
  </main>;
}
