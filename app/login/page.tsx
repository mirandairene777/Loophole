import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { safeNext } from "@/lib/navigation";
import { isConfigured } from "@/utils/supabase/config";
import LoginForm from "./LoginForm";

export default async function LoginPage({ searchParams }: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;
  return (
    <main className="form-page">
      <Link className="back" href="/"><ArrowLeft size={16} /> Explore systems</Link>
      <section className="panel form-panel">
        <LoginForm next={safeNext(next)} configured={isConfigured} initialError={error} />
      </section>
    </main>
  );
}
