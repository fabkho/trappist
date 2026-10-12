#!/usr/bin/env bash
# One-off backfill of TMDB entries and posters for Serien & Filme typed before the TMDB search (README,
# "Serien & Filme (TMDB)"), and the refresh TMDB's terms ask for (no cached data older than six months).
#
#   backfill-screens.sh            every typed title (no TMDB entry yet) is searched in TMDB; the one whose title
#                                  is the same (the year in "(2005)" too, if she wrote one) gets the entry's kind,
#                                  year, title and poster. What matches nothing stays as she typed it.
#   backfill-screens.sh refresh    the entries last fetched 150 days ago or more are asked for again (title,
#                                  year, poster); one TMDB no longer has loses its TMDB data and stays a title.
#
# Safe to run again: it only touches what is left. Needs curl and jq; the function secret TMDB_TOKEN must be set.
#
#   SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SERVICE_ROLE_KEY=<legacy service_role JWT> \
#     supabase/scripts/backfill-screens.sh [refresh]
#
# SUPABASE_SERVICE_ROLE_KEY is the project's legacy service role key (a JWT: the function gateway only lets a JWT
# through as the bearer). On the hosted project the function's own key is the new secret key (sb_secret_…): pass
# it as SUPABASE_SECRET_KEY too, it goes in the `apikey` header (locally it defaults to the JWT). Neither key is
# stored or printed.
set -euo pipefail

: "${SUPABASE_URL:?set SUPABASE_URL (the project URL, no trailing slash)}"
: "${SUPABASE_SERVICE_ROLE_KEY:?set SUPABASE_SERVICE_ROLE_KEY (the service role JWT)}"
APIKEY="${SUPABASE_SECRET_KEY:-$SUPABASE_SERVICE_ROLE_KEY}"
LIMIT="${LIMIT:-30}"
MODE="${1:-backfill}"

call() {
  curl -sS --fail-with-body -X POST "$SUPABASE_URL/functions/v1/screens" \
    -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
    -H "apikey: $APIKEY" \
    -H 'Content-Type: application/json' \
    -d "$1"
}

if [ "$MODE" = refresh ]; then
  refreshed=0 gone=0 failed=0
  while true; do
    answer="$(call "{\"refresh\":{\"limit\":$LIMIT}}")"
    if [ "$(jq -r 'has("error")' <<<"$answer")" = true ]; then echo "refresh failed: $answer" >&2; exit 1; fi
    echo "$answer" | jq -c .
    refreshed=$((refreshed + $(jq '.entries.refreshed' <<<"$answer")))
    gone=$((gone + $(jq '.entries.gone' <<<"$answer")))
    failed=$(jq '.entries.failed' <<<"$answer")
    # Done when nothing is left, or the round made no progress (entries TMDB failed on are asked again next time).
    if [ "$(jq '.entries.remaining' <<<"$answer")" -eq 0 ] \
       || [ "$(jq '.entries.refreshed + .entries.gone' <<<"$answer")" -eq 0 ]; then
      break
    fi
  done
  echo "entries: $refreshed refreshed, $gone no longer at TMDB"
  [ "$failed" -eq 0 ] || echo "$failed entries could not be refreshed this time: run it again later." >&2
  exit 0
fi

offset=0 attached=0 missing=0
while true; do
  answer="$(call "{\"backfill\":{\"limit\":$LIMIT,\"offset\":$offset}}")"
  if [ "$(jq -r 'has("error")' <<<"$answer")" = true ]; then echo "backfill failed: $answer" >&2; exit 1; fi
  echo "$answer" | jq -c .
  attached=$((attached + $(jq '.screens.attached' <<<"$answer")))
  missing=$((missing + $(jq '.screens.missing' <<<"$answer")))
  offset="$(jq '.screens.next_offset' <<<"$answer")"
  if [ "$(jq '.screens.remaining' <<<"$answer")" -eq 0 ]; then break; fi
done
echo "titles: $attached found at TMDB, $missing left as typed"
