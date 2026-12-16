export const cliCommand = "npx loophole-check";

export const privateWorkflow = `name: Private migration check
on:
  push:
    paths: ["supabase/migrations/**"]
permissions:
  contents: read
jobs:
  policies:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          persist-credentials: false
      - name: Check SQL
        env:
          TOKEN: \${{ secrets.LOOPHOLE_KEY }}
        run: |
          for file in supabase/migrations/*.sql; do
            test -f "$file" && test ! -L "$file" || exit 1
            cat "$file"
            echo
          done > "$RUNNER_TEMP/migrations.sql"
          curl --fail-with-body -sS -H "Authorization: Bearer $TOKEN" --data-binary "@$RUNNER_TEMP/migrations.sql" https://loophole-liard.vercel.app/api/pro`;

export const cliWorkflow = `name: Loophole RLS
on:
  pull_request:
    paths:
      - "supabase/migrations/**"

permissions:
  contents: read

jobs:
  rls:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
          persist-credentials: false
      - uses: actions/setup-node@v4
        with:
          node-version: "24"
      - name: Build Loophole from this checkout
        if: \${{ hashFiles('cli/package.json') != '' && hashFiles('src/lib/rls-analyzer.ts') != '' }}
        run: |
          npm ci
          npm run build:cli
      - name: Check migrations
        env:
          BASE_SHA: \${{ github.event.pull_request.base.sha }}
        run: |
          if git cat-file -e "$BASE_SHA:.loophole-baseline.json" 2>/dev/null; then
            baseline="$(mktemp)"
            trap 'rm -f "$baseline"' EXIT
            git show "$BASE_SHA:.loophole-baseline.json" > "$baseline"
            npx loophole-check supabase/migrations --strict --baseline "$baseline"
          else
            npx loophole-check supabase/migrations --strict
          fi
`;
