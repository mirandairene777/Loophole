# Five seconds before merge

Record in a local checkout after npm ci and npm run build:cli. Use a separate SQL file per take. Replace invoices with notes or events for the other two takes.

```sql
create table public.invoices (id uuid primary key, user_id uuid, body text);
```

Use synthetic rows. Show the real terminal, including the filename and exit result. Keep five seconds of continuous footage for the command. Local runs took 3.29–3.64 seconds with the CLI installed. A cold download can take longer. These scans show missing RLS. Actual access depends on grants.

## TikTok · The invoice

- **0–5s** Zoom in on user_id. “My invoice has my user ID on it. What keeps another customer from reading it?”
- **5–10s** Run `npx loophole-check invoices.sql --strict`. Let the clock and output fill the frame.
- **10–17s** Circle EXPOSED_RLS_OFF. “Nothing in this migration. Give a role SELECT and it can read every invoice.”
- **17–22s** Add `alter table public.invoices enable row level security;`. “Now reads default to denied for ordinary users. I still need an owner policy.”
- **22–25s** Tap the invoice example. “Try this exact table on Loophole.”

## Reels · The private notebook

- **0–5s** Show a padlock beside a note and cut to notes.sql. “I added a lock icon. I forgot the database rule.”
- **5–10s** Run `npx loophole-check notes.sql --strict`. Hold on the blocking finding.
- **10–16s** Highlight line one. “Row security is off. My app filters notes by owner. The table doesn’t.”
- **16–22s** Open Team notes. Highlight `auth.uid() = user_id`. “Here’s the check I want Postgres to make on every read.”
- **22–25s** “Paste your migration. See what’s missing.”

## X · The red build

- **0–5s** Show a migration diff. “One new events table. Every app test passed. Would you merge?”
- **5–10s** Run `npx loophole-check events.sql --strict` with the clock visible.
- **10–16s** Highlight public.events and BLOCKING. “I missed RLS. A role with table read access could see other teams’ events.”
- **16–21s** Show the nonzero exit code. “Strict mode fails the job. Make it a required check before merge.”
- **21–25s** Open CLI & CI Gate. “Copy the workflow from Loophole.”
