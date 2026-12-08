import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/navigation";
import { isConfigured } from "@/utils/supabase/config";
import { createClient } from "@/utils/supabase/server";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"));
  if (code && isConfigured) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, origin));
  }
  const login = new URL("/login", origin);
  login.searchParams.set("error", "The sign-in link could not be used. Please try again.");
  login.searchParams.set("next", next);
  return NextResponse.redirect(login);
}
