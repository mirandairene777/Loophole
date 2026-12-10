# Loophole — Codex Engineering & Deployment Playbook

## Architecture & Safety Rules

- **Stack** — Next.js (App Router + TypeScript), Tailwind CSS, Supabase (PostgreSQL + RLS + Auth Hooks), Vercel (Hosting + Cron), Stripe, and `loophole-check` CLI.
- **Secrets hygiene** — Never print, log, or echo secret values from `.env.local` or Vercel environment variables. Read keys only inside server or test scripts when verifying endpoints.
- **RLS gate** — Any change to `supabase/migrations/*.sql` must pass `npx loophole-check supabase/migrations --strict` with zero blocking findings before pushing to production.

## Multi-Agent / Worktree Coordination

- Before running any deployment or database command, run `git branch --show-current` in the current worktree and check whether the worktree directory ends in `-dev`.
- **Feature branches (`feat/*`, `fix/*`) and `*-dev` worktrees** — Never run `npx supabase db push --remote` against production or `npx vercel --prod`. Deploy only previews with `npx vercel` and push feature-branch commits with `git push origin HEAD` for PR CI verification. The `*-dev` restriction also applies when the checked-out branch is `main`.
- **`main` outside a `*-dev` worktree** — Follow the production Ship It workflow below. Run `npm run verify:all`, apply pending production migrations with `npx supabase db push --remote` through `npm run db:push`, push with `git push origin main`, and verify the production deployment. Run `npx vercel --prod` through `npm run deploy:prod` if the push does not trigger deployment.

## Automated “Ship It” Workflow

Whenever the user asks to **deploy**, **ship**, **push live**, or **update production**, apply the branch and worktree rules above before starting the production workflow:

1. Run `npm run verify:all` to build the workspace CLI, build Next.js, and run the strict RLS audit. Fix TypeScript, build, and blocking RLS issues before proceeding.
2. Confirm the linked Supabase project is production and run `npx supabase db push --remote --dry-run` to check which migrations are pending. If migrations are pending, apply them with `npm run db:push`.
3. Stage the changes being shipped, commit with a conventional commit message, and push `main` with `git push origin main`.
4. If the Git push triggers a Vercel production deployment, verify it succeeds. Otherwise, run `npm run deploy:prod` from the verified shipping checkout after confirming the Vercel link. Report the live URL (`https://loophole-liard.vercel.app`) and summarize the changes.

## CI and Deployment Monitoring

When the user asks to **ship**, **push**, or **monitor**, follow the branch and worktree rules above.

1. Run `npm run verify:all` before pushing. Fix local failures before proceeding.
2. Push the requested branch and identify checks for the new commit. Feature branches use pull-request CI, so use the existing PR or open a draft when needed for verification. For a monitor-only request, watch the requested commit or deployment and push only if a fix is needed.
3. Use `gh run watch --exit-status` when available, or poll the GitHub Actions API. Check Vercel separately through the GitHub commit status or `npx vercel ls` and `npx vercel inspect`. Verify each check and deployment against the pushed commit.
4. If a check fails, read the failing logs, fix the root cause, rerun local verification, push, and monitor the replacement commit. Report the final result after GitHub and Vercel succeed, or surface a blocker that requires user input or approval.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
