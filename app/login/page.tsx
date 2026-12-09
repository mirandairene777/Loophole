import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getViewer } from "@/lib/data";
import { safeNext } from "@/lib/navigation";
import { isConfigured } from "@/utils/supabase/config";
import ClaimForm from "./ClaimForm";
import LoginForm from "./LoginForm";

export default async function LoginPage({ searchParams }: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const [{ next, error }, viewer] = await Promise.all([searchParams, getViewer()]);
  const guestSiteKey = process.env.TURNSTILE_SECRET_KEY ? process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() : undefined;
  return (
    <main className="form-page">
      <Link className="back" href="/"><ArrowLeft size={16} /> Explore systems</Link>
      <section className="panel form-panel">
        {viewer?.user.is_anonymous ? <ClaimForm initialError={error} />
          : <LoginForm next={safeNext(next)} configured={isConfigured} initialError={error} guestSiteKey={guestSiteKey} />}
      </section>
    </main>
  );
}
