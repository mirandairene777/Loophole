# loophole-check

Scan PostgreSQL and Supabase SQL for row-level security findings. The CLI runs locally and requires Node.js 22 or later.

```sh
npx loophole-check
npx loophole-check supabase/schema.sql
```

Pass a SQL file or directory. With no path, the CLI scans `supabase/migrations` when present and otherwise finds SQL files under the current directory, excluding dependency and build directories. It replays timestamped migration files in ascending order.

| Flag | Behavior |
| --- | --- |
| `--strict` | Block on logic gaps as well as tables with RLS disabled. |
| `--json` | Write a machine-readable report to stdout. |
| `--fix` | Write an idempotent patch, when available, to `supabase/migrations/<timestamp>_loophole_rls_fix.sql`. Review the ownership column mappings before applying it to production. |
| `--baseline <file>` | Block only findings absent from the saved baseline. |
| `--save-baseline` | Save the current findings to `.loophole-baseline.json`. |

To introduce the gate on an existing schema, save a baseline from a trusted revision, then compare changes against it in CI.

```sh
npx loophole-check --save-baseline
npx loophole-check --strict --baseline .loophole-baseline.json
```

The exit code is `0` for a passing scan, `1` for blocking findings, and `2` for input or analysis errors. Include the starting schema when migrations reference existing tables. Effective access also depends on grants, role inheritance, and SQL executed dynamically.
