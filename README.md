# Loophole

Loophole is a community showcase for student and developer systems. Browse projects, try live demos, and leave feedback for system creators.

## Local setup

1. Install dependencies with `npm install`.
2. In the Supabase SQL Editor, run `supabase/schema.sql`, `supabase/phase2.sql`, `supabase/guest_mode.sql`, `supabase/phase3.sql`, `supabase/phase4.sql`, `supabase/phase5.sql`, `supabase/leaderboard.sql`, then `supabase/notifications.sql`. For an existing project, run only the migrations you haven't applied yet.
3. Copy `.env.example` to `.env.local` and set the Supabase project URL and publishable key.
4. In Supabase Auth URL Configuration, set your site URL and allow `http://localhost:3000/auth/callback` and your production callback URL. Enable Google and GitHub in Auth Providers and register the Supabase callback URL with each provider.
5. Run `npm run dev` and open `http://localhost:3000`.

The two sample projects are browseable without Supabase. With Supabase configured, the feed shows samples until the first real system is published. Each sample has an interactive live demo.

Phase 2 uses Supabase Realtime Broadcast. Enable Realtime and allow public channels in the project's Realtime settings for live public vote counts. Collaboration notifications use authenticated channels scoped to the sender and owner, and the requests themselves are read through Row Level Security.

Enable **Allow anonymous sign-ins** in Supabase Auth to activate Guest Mode. Enable **Allow manual linking** and the Email provider for **Claim Account**. Guests can confirm their email and later use an email sign-in link to recover the same account.

## Guest abuse protection

1. Run `supabase/guest_publish_limit.sql` in the Supabase SQL Editor. After a guest successfully publishes a system, PostgreSQL requires a 10-minute wait before that guest can publish another. Deleting the system does not reset the wait.
2. Create a Cloudflare Turnstile widget with your deployed hostname. Set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` to its public site key in your app environment and redeploy. Configure your local environment too if it uses the same Supabase project.
3. After deploying and checking that the widget loads on the login page, enable CAPTCHA with the Turnstile provider in [Supabase Auth](https://supabase.com/docs/guides/auth/auth-captcha). Enter the secret key there and keep it out of the app's public environment.
4. Verify guest signup, password sign-in, signup, and email-link sign-in. Review the anonymous signup limit under Supabase Auth rate limits.

System creators can delete comments on their own systems. Each account can post one feedback comment every 20 seconds across all systems, even if a creator removes its last comment. Points earned before moderation stay with the builder.

The navbar notification bell reads `public.notifications` through Row Level Security. Feedback, verification, and collaboration triggers create notifications for the recipient, and opening the dropdown marks items as read.

## AI Stress-Tester

Set `GEMINI_API_KEY` in the server environment or in `.env.local`. The app requests `gemini-2.5-flash`, which Google now routes to `gemini-3.5-flash-lite`, and explicitly retries with the replacement if the original ID returns 404.

A builder’s first visit to an unreviewed system generates its public audit. Builders can re-run audits and visitors can practice with any chat persona. Gemini receives the published project description, relevant public community findings for audits, and the text submitted to the simulator or feedback form. If the screening service is unavailable, feedback still goes through the normal database checks.

Creators can include a SQL/Prisma schema or workflow for deeper checks of foreign keys, concurrent updates, permissions, and data integrity. The raw schema is available to the creator’s audit. The audit report is visible to anyone who can open the system.

Choose an architecture when posting. Frontend-only audits limit findings to client behavior, and every scored finding must cite evidence from the public workflow or tech stack. The scorecard appears after an audit with a verdict. Audits saved before Phase 5 receive a score the next time the creator opens the system and the audit completes.

The optional live URL check records HTTP status and the presence of HSTS, Content-Security-Policy, and X-Frame-Options. It uses public HTTPS hosts on the standard port, with a five-second budget and up to two validated redirects. Gemini receives the recorded response metadata.

## Interactive builds

ZIP the contents of a static export so `index.html` is at the archive root. The limits are 15 MB per ZIP, 75 MB extracted, 50 MB per file, and 500 files. Builds upload straight to Supabase Storage. Use relative asset paths, such as Vite’s `base: "./"`, so the build can run under its preview URL. For Unity use a browser-ready WebGL export with standard single-threaded settings. The embedded player isolates uploaded content from Loophole’s cookies and browser storage.

Unlisted systems are omitted from the feed and public builder listings. Direct links and build assets are public, so share the URL only with intended reviewers and keep confidential material outside the build.

## Deploy to Vercel

1. Apply the migrations above to the production Supabase project before deploying.
2. Import the repository into Vercel as a Next.js project. Use `npm run build` and the standard Next.js output. Vercel Hobby is intended for personal, non-commercial projects.
3. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in Vercel. Set `GEMINI_API_KEY` as a server environment variable if enabling AI.
4. Use the production deployment URL for the Supabase Auth site URL. Allow its `/auth/callback` URL and keep the local callback if you still develop locally.
5. Check sign-in, an unlisted project link, and a ZIP preview after deployment. If using large WebGL files, ensure the project’s Storage file-size limit allows them.

Run `npm run build` to create the production build and `npm start` to serve it.
