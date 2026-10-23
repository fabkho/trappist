#!/usr/bin/env bash
# Test a release on real phones over HTTPS tunnels, against a throwaway local Supabase stack with test members.
#   scripts/phone-round.sh [start]    stack + tunnels + built app, prints URLs and logins (README, "Testing on a phone before a release")
#   scripts/phone-round.sh status     prints them again
#   scripts/phone-round.sh code <email>   the latest six-digit sign-in code from Mailpit
#   scripts/phone-round.sh stop       tears everything down
# Nothing is written into the repo: the stack runs from a copy of supabase/ in $STATE with its own project id
# and ports (598xx), the keys and URLs go on command lines, the VAPID private key stays in $STATE.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STATE="${PHONE_ROUND_STATE:-${TMPDIR:-/tmp}/trappist-phone-round}"
WORK="$STATE/work"                 # --workdir of the supabase CLI: WORK/supabase/config.toml
PROJECT_ID=trappist-phone
API_PORT=59821 MAIL_PORT=59824
WEB_PORT="${PORT:-3102}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

sb() { supabase --workdir "$WORK" "$@"; }
say() { printf '\033[1m%s\033[0m\n' "$*"; }
die() { echo "phone-round: $*" >&2; exit 1; }

stop_all() {
  for f in "$STATE"/*.pid; do
    [ -e "$f" ] || continue
    kill "$(cat "$f")" 2>/dev/null || true
    rm -f "$f"
  done
  if [ -d "$WORK/supabase" ]; then
    sb stop --no-backup >/dev/null 2>&1 || true
  elif docker ps -a --format '{{.Names}}' | grep -q "_${PROJECT_ID}\$"; then
    supabase stop --project-id "$PROJECT_ID" --no-backup >/dev/null 2>&1 || true
  fi
  rm -rf "$STATE"
}

# A quick tunnel's URL: cloudflared prints it to its log a few seconds after it starts.
tunnel() { # name port
  nohup cloudflared tunnel --no-autoupdate --metrics 127.0.0.1:0 --url "http://127.0.0.1:$2" >"$STATE/tunnel-$1.log" 2>&1 &
  echo $! >"$STATE/tunnel-$1.pid"
  local url=""
  for _ in $(seq 1 60); do
    url="$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' "$STATE/tunnel-$1.log" | head -1 || true)"
    [ -n "$url" ] && break
    sleep 1
  done
  [ -n "$url" ] || die "no tunnel URL for $1 (see $STATE/tunnel-$1.log)"
  echo "$url"
}

waitfor() { # url seconds
  for _ in $(seq 1 "$2"); do curl -fsS -o /dev/null "$1" 2>/dev/null && return 0; sleep 1; done
  return 1
}

start() {
  [ -f "$STATE/info.txt" ] && die "already running (scripts/phone-round.sh status | stop)"
  for c in docker supabase cloudflared node pnpm curl; do command -v "$c" >/dev/null || die "$c not found"; done
  docker info >/dev/null 2>&1 || die "Docker is not running"
  stop_all; mkdir -p "$STATE"
  trap 'echo "phone-round: failed, tearing down" >&2; stop_all' ERR INT

  say "1/6 tunnels"
  WEB_URL="$(tunnel web "$WEB_PORT")"; API_URL="$(tunnel api "$API_PORT")"; MAIL_URL="$(tunnel mail "$MAIL_PORT")"
  echo "  app $WEB_URL"; echo "  api $API_URL"; echo "  mail $MAIL_URL"

  say "2/6 Supabase stack ($PROJECT_ID, ports 598xx)"
  mkdir -p "$WORK/supabase"
  cp -R "$ROOT/supabase/migrations" "$ROOT/supabase/functions" "$ROOT/supabase/templates" "$ROOT/supabase/seed.sql" "$WORK/supabase/"
  cp "$ROOT/scripts/phone-round/seed.sql" "$WORK/supabase/seed-phone.sql"
  # The repo's config.toml is only read: ports 543NN become 598NN, the inspector leaves 8083, the auth URLs are the
  # tunnels' (the app's, so a code or a link lands there), the mail limit goes up (two an hour is no round) and the
  # test members' seed follows the dev seed.
  sed -E \
    -e "s/^project_id = .*/project_id = \"$PROJECT_ID\"/" \
    -e 's/^([a-z_]*port = )543([0-9]{2})/\1598\2/' \
    -e 's/^inspector_port = .*/inspector_port = 59883/' \
    -e "s#^site_url = .*#site_url = \"$WEB_URL\"#" \
    -e "s#^additional_redirect_urls = .*#additional_redirect_urls = [\"$WEB_URL\", \"$WEB_URL/**\"]#" \
    -e 's/^email_sent = .*/email_sent = 1000/' \
    -e 's#^sql_paths = .*#sql_paths = ["./seed.sql", "./seed-phone.sql"]#' \
    "$ROOT/supabase/config.toml" >"$WORK/supabase/config.toml"
  grep -q "^project_id = \"$PROJECT_ID\"" "$WORK/supabase/config.toml" || die "config rewrite failed"
  sb start >"$STATE/supabase-start.log" 2>&1 || { tail -20 "$STATE/supabase-start.log"; die "supabase start failed"; }
  ANON_KEY="$(sb status -o env 2>/dev/null | sed -nE 's/^ANON_KEY="?([^"]*)"?$/\1/p')"
  [ -n "$ANON_KEY" ] || die "no anon key"

  say "3/6 push: VAPID keys + the push function"
  read -r VAPID_PUB VAPID_PRIV < <(node -e '
    const c=require("node:crypto"),k=c.generateKeyPairSync("ec",{namedCurve:"prime256v1"}).privateKey.export({format:"jwk"});
    const b=(s)=>s;const pub=Buffer.concat([Buffer.from([4]),Buffer.from(k.x,"base64url"),Buffer.from(k.y,"base64url")]).toString("base64url");
    console.log(pub,k.d)')
  cat >"$STATE/functions.env" <<SECRETS
VAPID_PUBLIC_KEY=$VAPID_PUB
VAPID_PRIVATE_KEY=$VAPID_PRIV
VAPID_SUBJECT=mailto:keepupwithnina@web.de
PUSH_WEBHOOK_SECRET=local-push-webhook-secret
CHAT_MEDIA_SWEEP_SECRET=local-chat-media-sweep-secret
PUSH_EXTRA_ENDPOINT_HOSTS=${PHONE_ROUND_PUSH_EXTRA_HOSTS:-}
SECRETS
  nohup supabase --workdir "$WORK" functions serve --env-file "$STATE/functions.env" >"$STATE/functions.log" 2>&1 &
  echo $! >"$STATE/functions.pid"
  # The trigger side needs nothing: the dev seed's Vault holds http://kong:8000/functions/v1/push and the same secret.
  for _ in $(seq 1 90); do   # any answer but a gateway error (a GET is refused with 4xx) means it serves
    code="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$API_PORT/functions/v1/push" || true)"
    case "$code" in 000|502|503|504) sleep 1 ;; *) break ;; esac
  done
  echo "  push function answers HTTP $code"

  say "4/6 build the app (nuxt generate, production: the service worker and the manifest need it)"
  ( cd "$ROOT/web" && { [ -d node_modules ] || pnpm install --frozen-lockfile; } \
    && NUXT_PUBLIC_SUPABASE_URL="$API_URL" NUXT_PUBLIC_SUPABASE_ANON_KEY="$ANON_KEY" NUXT_PUBLIC_VAPID_PUBLIC_KEY="$VAPID_PUB" \
       pnpm build >"$STATE/build.log" 2>&1 ) || { tail -20 "$STATE/build.log"; die "build failed"; }
  [ -f "$ROOT/web/.output/public/200.html" ] || die "no web/.output/public/200.html"

  say "5/6 serve the app on $WEB_PORT"
  nohup node "$ROOT/scripts/phone-round/serve.mjs" "$ROOT/web/.output/public" "$WEB_PORT" >"$STATE/web.log" 2>&1 &
  echo $! >"$STATE/web.pid"
  waitfor "http://127.0.0.1:$WEB_PORT/" 15 || die "static server did not start"

  say "6/6 check the tunnels"
  waitfor "$WEB_URL/" 60 || die "$WEB_URL not reachable"
  waitfor "$API_URL/auth/v1/health" 60 || die "$API_URL not reachable"
  waitfor "$MAIL_URL/" 60 || die "$MAIL_URL not reachable"

  cat >"$STATE/info.txt" <<INFO

=== Phone round ready ===
App (open on the phone; Safari → Teilen → Zum Home-Bildschirm, then open it from there):
  $WEB_URL
Mail (Mailpit, the six-digit sign-in codes):  $MAIL_URL
  or on this machine: scripts/phone-round.sh code <email>
API tunnel (for reference):  $API_URL     Studio: http://127.0.0.1:$((API_PORT+2))

Sign in with the e-mail, then the code from Mailpit. Everyone is complete and connected:
  ida@trappist.local     Ida Lehmann     author of the Feed call „Wer liest mit?“ (Stolz und Vorurteil)
  berit@trappist.local   Berit Albrecht  joined the call; member of the group „Lesekreis Leipzig“
  clara@trappist.local   Clara Weber     joined the call; made the group „Lesekreis Leipzig“
  mira@trappist.local    Mira Hoffmann   in the group
  lena@trappist.local    Lena Schmidt    in the group
  orga@trappist.local    Orga/admin      (nina@trappist.local is admin and host)
  dev@trappist.local     Dev Testerin    the dev seed's account, connected to all five
The URLs change on every start: install the home-screen app again from this round's URL (delete the old one).
Stop: scripts/phone-round.sh stop
INFO
  trap - ERR INT
  cat "$STATE/info.txt"
}

case "${1:-start}" in
  start) start ;;
  status) [ -f "$STATE/info.txt" ] && cat "$STATE/info.txt" || die "not running" ;;
  code)
    [ -n "${2:-}" ] || die "usage: phone-round.sh code <email>"
    curl -fsS "http://127.0.0.1:$MAIL_PORT/api/v1/search?query=$(node -e 'console.log(encodeURIComponent("to:"+process.argv[1]))' "$2")&limit=1" \
      | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const m=JSON.parse(s).messages?.[0];const c=m&&(m.Snippet.match(/\b\d{6}\b/)||[])[0];if(!c){console.error("no mail yet");process.exit(1)}console.log(c)})' ;;
  stop) stop_all; echo "stopped" ;;
  *) die "usage: phone-round.sh [start|status|code <email>|stop]" ;;
esac
