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

1. Apply the migrations in `supabase/migrations` in order after the base schema. Guests can browse and claim their account. They must claim it before writing to systems, workspaces, or billing monitors.
2. Configure the Cloudflare Turnstile widget for the deployed hostname. Set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and the server-only `TURNSTILE_SECRET_KEY` in the app environment. Set `TURNSTILE_EXPECTED_HOSTNAME` if deploying anywhere other than `loophole-liard.vercel.app`.
3. In [Supabase Auth Hooks](https://supabase.com/docs/guides/auth/auth-hooks), enable **Before User Created** using the PostgreSQL function `public.verify_guest_signup`. Once the hook is active, turn off project-wide **Enable CAPTCHA protection** as part of deploying this login change. The hook checks a short-lived, single-use proof for guest creation, while password, email-link, and OAuth flows remain available without Turnstile. For a rollout that avoids accepting unverified guests, pause anonymous sign-ins until the migration, hook, and app deployment are ready.
4. Verify guest signup and each member sign-in method. The daily monitor schedule removes unclaimed anonymous users older than 24 hours. The cleanup also removes expired verification records and reports accounts deferred because a database reference blocked deletion.

System creators can delete comments on their own systems. Each account can post one feedback comment every 20 seconds across all systems, even if a creator removes its last comment. Points earned before moderation stay with the builder.

The navbar notification bell reads `public.notifications` through Row Level Security. Feedback, verification, and collaboration triggers create notifications for the recipient, and opening the dropdown marks items as read.

## AI Stress-Tester

Set `GEMINI_API_KEY` in the server environment or in `.env.local`. The app requests `gemini-2.5-flash`, which Google now routes to `gemini-3.5-flash-lite`, and explicitly retries with the replacement if the original ID returns 404.

A builder’s first visit to a system without a server-generated audit starts a new public audit. Builders can re-run audits and visitors can practice with any chat persona. Existing reports are marked unverified and their scores and findings are hidden in the app until a new report is published. Gemini receives the published project description, relevant public community findings for audits, and the text submitted to the simulator or feedback form. If the screening service is unavailable, feedback still goes through the normal database checks.

Apply `supabase/migrations/20261209030000_ai_audit_provenance.sql` before deploying the audit publishing change. Configure the server-only `SUPABASE_SERVICE_ROLE_KEY` alongside `GEMINI_API_KEY`. Audit publishing pauses between applying the migration and deploying the matching application.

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
## Static RLS checks in CI

Loophole replays SQL files in timestamp order and evaluates the final RLS policy state for `anon` and `authenticated`. The CLI reads local files and runs without database credentials.

```sh
npx loophole-check
npx loophole-check supabase/migrations --strict
npx loophole-check path/to/schema.sql --json
```

The default scan uses `supabase/migrations` when it exists and otherwise scans the current tree for SQL files. Point the CLI at a specific schema dump when your repository contains multiple independent schemas. Exit code `1` means a blocking finding, `2` means an input or analysis error, and `0` means the scan passed. Critical findings block by default. Strict mode also blocks logic gaps.

To adopt the gate in a repository with existing findings, save and commit `.loophole-baseline.json` from a trusted revision.

```sh
npx loophole-check --save-baseline
npx loophole-check --strict --baseline .loophole-baseline.json
```

The GitHub Actions template in `.github/workflows/loophole-rls.yml` checks migration changes and reads the baseline from the pull request’s base revision. The analyzer’s **CI / CLI** dialog also provides the template.

`npx loophole-check --fix` writes a timestamped migration when the analyzer can propose a patch. The command still reports the input schema’s findings. Review the generated SQL before applying it, especially entries marked with a placeholder ownership column. Static analysis covers the policy definitions in the input. Include the starting schema when scanning migrations that reference existing tables. Effective access also depends on grants, role inheritance, and SQL executed dynamically.

To build the CLI from this checkout, run `npm ci` and then `npm run build:cli`. The workspace produces the `loophole-check` npm package. Other repositories can use the bare `npx` command once that package is published, or install a tarball produced with `npm pack --workspace loophole-check`.

## Billing & Burn-Rate Predictor

Open **Usage & Cost Guard** at `/billing` for the spike demo or the manual CSV/JSON template. Manual snapshots accept cycle dates, current usage, and optional seven-day and 24-hour deltas. Enter combined uncached egress, cached egress, Free database size or Pro provisioned disk, current file storage, and cycle-to-date Auth MAUs. For the two size meters, JSON also accepts `averageToDate` to improve the cycle-average cost estimate.

For a one-time Supabase scan, use a project-scoped PAT with `project_admin_read`, `analytics_usage_read`, `database_read`, and `infra_disk_config_read` for Pro provisioned disk. The scan retrieves available size measurements and request activity. Supply egress and MAU billing totals and your actual cycle dates in manual mode. Loophole uses the PAT for the submitted scan and does not persist it.

Slack and Discord webhook tests are available on demand. For a signed-in generic JSON webhook test or scheduled delivery, configure the exact trusted HTTPS hostname in the server-only `BILLING_WEBHOOK_HOSTS` environment variable as a comma-separated list.

## Pro Workspace deployment

Apply the migrations in `supabase/migrations` in order after the base schema. **Workspace history** on `/billing` opens the dialog for shared history and checkout. Use **Enable scheduled alerts** on the same page to configure a monitor. A workspace owner adds existing Loophole accounts by their account IDs. Saving an RLS audit from `/audit` shares the submitted SQL with the workspace.

Configure these server-side environment variables:

| Variable | Purpose |
| --- | --- |
| `SUPABASE_SERVICE_ROLE_KEY` | Server access to the Loophole app database |
| `LOOPHOLE_VAULT_SECRET` | Base64-encoded 32-byte AES key. Retain the same key to read saved PATs. |
| `CRON_SECRET` | Bearer secret used by the daily Vercel Schedule |
| `STRIPE_SECRET_KEY` | Stripe secret key for the deployment environment |
| `STRIPE_WORKSPACE_PRICE_ID` | Active, flat USD $29 monthly Stripe Price |
| `STRIPE_WEBHOOK_SECRET` | Signing secret for `/api/stripe/webhook` |
| `LOOPHOLE_APP_URL` | Canonical deployment URL for Stripe return links |

Register the Stripe webhook for `checkout.session.completed`, `customer.subscription.updated`, and `customer.subscription.deleted`. Configure the Stripe customer portal for subscription management. Checkout grants access after Stripe confirms the subscription through the signed webhook.

The `evaluate-monitors` Vercel Schedule targets midnight UTC daily. Each monitor is eligible once per UTC day. The bearer-protected worker claims up to six batches of eight within its time budget and reports how many monitors remain pending. Existing monitors move to the daily cadence when the daily monitor migration is applied. Saved manual values supply unavailable meters only during their billing cycle. Scheduled alerts retry a confirmed Slack or Discord rate limit once when the provider's delay fits within three seconds. Other confirmed rejections can be reevaluated on the next daily check. Unconfirmed delivery attempts retain a 24-hour reservation. Workspace owners can see the latest delivery status and remove saved tokens. Downgrades pause schedules.

The shared request quota migration is required before deploying this version. AI requests, test alerts, checkout, and workspace actions use shared Postgres counters. If the counters are unavailable, feedback can proceed without AI screening and the other operations return a temporary availability error.

The pull request workflow builds the app, runs the webhook retry tests, and applies the database schema to a disposable local Supabase stack before running role, billing, and quota checks. To run the database checks yourself, start an empty local Supabase project and run `bash supabase/check-local.sh` with `psql` available.
