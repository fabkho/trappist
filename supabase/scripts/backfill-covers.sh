#!/usr/bin/env bash
# One-off backfill of covers and posters (README, "Covers: backfill").
#
# Asks the Edge Function `books` over and over, as the operator, until every book without a cover has been
# searched for and every series or film title without a poster has been looked up. Safe to run again: it
# only touches what has no cover yet. Needs curl and jq.
#
#   SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SERVICE_ROLE_KEY=<legacy service_role JWT> \
#     supabase/scripts/backfill-covers.sh
#
# SUPABASE_SERVICE_ROLE_KEY is the project's legacy service role key (a JWT: the function gateway only lets a
# JWT through as the bearer). On the hosted project the function's own key is the new secret key
# (sb_secret_…): pass it as SUPABASE_SECRET_KEY too, it goes in the `apikey` header (locally it defaults to the
# JWT). Neither key is stored or printed.
set -euo pipefail

: "${SUPABASE_URL:?set SUPABASE_URL (the project URL, no trailing slash)}"
: "${SUPABASE_SERVICE_ROLE_KEY:?set SUPABASE_SERVICE_ROLE_KEY (the service role JWT)}"
APIKEY="${SUPABASE_SECRET_KEY:-$SUPABASE_SERVICE_ROLE_KEY}"
LIMIT="${LIMIT:-30}"

call() {
  curl -sS --fail-with-body -X POST "$SUPABASE_URL/functions/v1/books" \
    -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
    -H "apikey: $APIKEY" \
    -H 'Content-Type: application/json' \
    -d "$1"
}

offset=0
books_stored=0 books_missing=0 screens_stored=0 screens_none=0
while true; do
  answer="$(call "{\"backfill\":{\"limit\":$LIMIT,\"offset\":$offset}}")"
  if [ "$(jq -r 'has("error")' <<<"$answer")" = true ]; then
    echo "backfill failed: $answer" >&2
    exit 1
  fi
  echo "$answer" | jq -c .
  books_stored=$((books_stored + $(jq '.books.stored' <<<"$answer")))
  books_missing=$((books_missing + $(jq '.books.missing' <<<"$answer")))
  screens_stored=$((screens_stored + $(jq '.screens.stored' <<<"$answer")))
  screens_none=$((screens_none + $(jq '.screens.none' <<<"$answer")))
  screens_failed="$(jq '.screens.failed' <<<"$answer")"
  offset="$(jq '.books.next_offset' <<<"$answer")"
  # Done when no book is left to try and the screens made no progress (nothing new stored or recorded).
  if [ "$(jq '.books.remaining' <<<"$answer")" -eq 0 ] \
     && [ "$(jq '.screens.stored + .screens.none + .screens.deferred' <<<"$answer")" -eq 0 ]; then
    break
  fi
done
echo "books: $books_stored covers kept, $books_missing not found; screens: $screens_stored posters kept, $screens_none not found"
if [ "$screens_failed" -gt 0 ]; then
  echo "$screens_failed series/film titles could not be looked up (a source was resting, Apple allows ~20 calls a minute): run it again in a minute." >&2
fi
