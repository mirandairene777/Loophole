#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

db="${LOOPHOLE_LOCAL_DB:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
if [[ ! "$db" =~ ^postgresql://[a-zA-Z0-9_]+:[a-zA-Z0-9_]+@127\.0\.0\.1:[0-9]+/postgres$ ]]; then
  echo "Use a disposable local Supabase database." >&2
  exit 1
fi

for file in schema.sql phase2.sql guest_mode.sql phase3.sql phase4.sql phase5.sql leaderboard.sql notifications.sql github_profile.sql social_profile.sql bookmarks.sql migrations/*.sql; do
  psql -X --dbname "$db" --set ON_ERROR_STOP=1 --file "$file"
done

psql -X --dbname "$db" --set ON_ERROR_STOP=1 --file checks/boundaries.sql

# Use two connections to exercise the locking path used by separate app instances.
scratch="$(mktemp -d)"
trap 'rm -f -- "$scratch/1" "$scratch/2"; rmdir -- "$scratch"' EXIT
for caller in 1 2; do
  psql -XqAt --dbname "$db" --set ON_ERROR_STOP=1 \
    --command "set role service_role" \
    --command "select public.take_loophole_request_quota('{\"verification:concurrent\":1}')" \
    > "$scratch/$caller" &
  callers[$caller]=$!
done
wait "${callers[1]}"
wait "${callers[2]}"
if [[ "$(LC_ALL=C sort "$scratch/1" "$scratch/2" | tr -d '\r' | paste -sd,)" != "f,t" ]]; then
  echo "Exactly one concurrent request must obtain the final quota slot." >&2
  exit 1
fi
