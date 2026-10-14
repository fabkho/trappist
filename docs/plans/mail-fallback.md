# The sign-in mail through our own hook: Resend first, Brevo when Resend's day is over

Status: **built, switched off.** Nothing is enabled and no mail is sent by this change; the owner turns the hook on by hand
(§8). Written 2026-10-15.

## 1. Why

The sign-in code is sent by Supabase Auth over custom SMTP to `smtp.resend.com` (`deploy/supabase/config.toml`,
`[auth.email.smtp]`). Resend's free plan allows **100 mails a day** (a UTC day: it resets at 00:00 UTC; sent *and* received
mails count). With about 95 members a busy day reaches the cap, and from then on `signInWithOtp` fails: nobody can sign in
until midnight UTC.

## 2. What the hook does

Supabase's **Send Email Hook** (Auth → Hooks) replaces Supabase's own sending: Auth POSTs every auth mail as an event to an
HTTPS endpoint, signed with standardwebhooks, and **the endpoint's answer is the delivery** (an empty `200` = sent; a non-2xx
with `{ "error": { "http_code", "message" } }` = failed, which Auth reports to the app). The endpoint is the Edge Function
`supabase/functions/send-auth-email`. Supabase still generates the code and the rate limits and the app still calls
`signInWithOtp`; only the delivery moves.

**Why this cannot live in Supabase's SMTP settings:** Auth takes exactly one SMTP host. A second provider as a fallback needs
code that can see Resend's refusal, and only the hook gives us that.

## 3. The function

1. Verify the signature (`standardwebhooks` 1.0.0, secret `SEND_EMAIL_HOOK_SECRET` = `v1,whsec_<base64>`; five minutes of
   clock tolerance, the library's). Wrong or stale: `401`, nothing sent.
2. Build the mail: `email_action_type` is `magiclink` (a returning member) or `signup` (the confirmation of a new one); both
   are the one six-digit mail the app has today. The HTML is **the repo's own template**: `design/emails.mjs` now also writes
   it as a module, `supabase/functions/send-auth-email/magic_link.ts` (a deployed function cannot read
   `supabase/templates/`), so the tokens still generate it, `pnpm emails:check` guards it, and a unit test asserts its HTML
   is byte-identical to `supabase/templates/magic_link.html`. `{{ .Token }}` is replaced by `email_data.token`. Same subject
   („Dein Anmelde-Code für Bookretreats“), same sender (`Bookretreats <login@bookretreats-with-nina.com>`). Any other action
   type (recovery, invite, email change, reauthentication) is refused with `400`: the app has no such flow and there is no
   designed mail for it (the dashboard's "Invite user" would now fail; members get in by invite code).
3. **Resend first**: `POST https://api.resend.com/emails`, `Authorization: Bearer RESEND_API_KEY`.
4. **Brevo second** if Resend did not send: `POST https://api.brevo.com/v3/smtp/email`, `api-key: BREVO_API_KEY`, same
   subject and HTML.
5. Answer `200 {}` when one accepted it. **Both refusing: `502`** with
   `{"error":{"http_code":502,"message":"The sign-in mail could not be sent (resend: daily_quota_exceeded; brevo: unauthorized)."}}`
   (the two reasons, never the address or the code). No `retry-after` header on purpose: Supabase retries only a 429/503 that
   carries one, and its whole budget for a hook is 5 s. The app shows its generic „Da ist etwas schiefgegangen. Bitte
   versuch es noch einmal.“ (`translateAuthError`; a test keeps the 502's wording from tripping its rate-limit or code
   sentences); a dedicated sentence would touch the sign-in flow and is left out.

Each provider gets **2 s** (`PROVIDER_TIMEOUT_MS`), so a hung Resend still leaves Brevo its turn inside the 5 s.

## 4. "Resend's day is over"

Resend's API docs (resend.com/docs/api-reference/errors, "`daily_quota_exceeded`"; resend.com/docs/api-reference/rate-limit,
"Email Quotas"): **HTTP `429`, error `name: "daily_quota_exceeded"`**, message „You have exceeded your daily email sending
quota.“ (the body is `{ "statusCode": 429, "name": "daily_quota_exceeded", "message": … }`). `isResendDailyCap(status, body)`
tests exactly that pair. The *decision* does not depend on it: **any** Resend failure (another 429 such as
`rate_limit_exceeded` or `monthly_quota_exceeded`, 4xx, 5xx, timeout, network, missing key) falls back to Brevo; the daily-cap
check only names the reason in the logs and in the 502. Brevo's refusals are not classified: any non-2xx is "no".

## 5. Secrets

All on the function (`supabase secrets set … --project-ref mtgmjgogkmjhsdzsuegl`); none in the repo.

| Secret | What |
|---|---|
| `SEND_EMAIL_HOOK_SECRET` | `v1,whsec_<base64>`; the same value in the hook's settings (§8). The config file reads it as `env(SEND_EMAIL_HOOK_SECRET)` for `config push` |
| `RESEND_API_KEY` | a Resend API key with sending access (the SMTP password of today is a Resend key; a key of its own named for this function is cleaner) |
| `BREVO_API_KEY` | a Brevo **API v3** key (not the SMTP key) |
| `RESEND_API_URL`, `BREVO_API_URL` | **local tests only**: stubs instead of the providers. Never set on the hosted project |

Imports: `npm:standardwebhooks@1.0.0` (Supabase's docs use `esm.sh` for the same package; `npm:` is pinned and does not need
a third host). Nothing else; **no new app dependency**.

## 6. Both providers refuse

`502` as in §3. The member sees the generic sentence and may ask again (the resend cooldown is untouched). Nothing is queued:
a code is useful for an hour (`otp_expiry`), and a late code after a "failed" screen only confuses.

## 7. Rollback, development

**Rollback, one step, no deploy:** Dashboard → Authentication → Hooks → Send Email → switch it **off**. Supabase's SMTP path
(Resend, unchanged in `deploy/supabase/config.toml`) is back at once. The function can stay deployed: with the hook off nobody
calls it. If the hook was enabled by `config push`, `deploy/supabase/config.toml` still says `enabled = false`, so the next
`config diff` shows the drift until it is pushed.

**Local development.** The local stack keeps sending to Mailpit (`supabase/config.toml` sets no hook; it only declares
`[functions.send-auth-email] verify_jwt = false`). To run the function: `node supabase/functions/send-auth-email/local.mjs
--resend daily --brevo ok` starts stubs of both providers, the function under Deno on port 3107 with fake secrets, posts one
signed event and prints answers (README, "Sign-in mail through the hook, locally"). `web/tests/send-auth-email.test.ts`
(pure decisions, stub `fetch`) runs in `pnpm test`; `send-auth-email-function.test.ts` runs the real function the same way
and is skipped without Deno. No real provider is ever called.

## 8. What the owner does (manual, in this order)

1. **Brevo** (free: 300 a day, a Brevo footer in the mail, accepted): create the account; Senders, Domains & dedicated IPs →
   authenticate `bookretreats-with-nina.com` (Brevo shows its DKIM/verification records; add them in Cloudflare; **leave the
   apex SPF and `_dmarc` alone**, README "Mail DNS"); add the sender `login@bookretreats-with-nina.com` (the verification mail
   arrives through Email Routing); SMTP & API → API keys → create a v3 key.
2. **Resend**: a sending-access key for the function.
3. `supabase secrets set RESEND_API_KEY=… BREVO_API_KEY=… SEND_EMAIL_HOOK_SECRET='v1,whsec_…' --project-ref mtgmjgogkmjhsdzsuegl`
   (make the hook secret with `openssl rand -base64 32` and prefix `v1,whsec_`, or take the one the dashboard generates; set it
   as a function secret **before** step 5).
4. The function is deployed by the next release like every function; by hand: `supabase functions deploy send-auth-email --use-api`.
5. **Enable:** Dashboard → Authentication → Hooks → Send Email → HTTPS, URL
   `https://mtgmjgogkmjhsdzsuegl.supabase.co/functions/v1/send-auth-email`, the same secret, on. Or: set `enabled = true` in
   `deploy/supabase/config.toml` and `SEND_EMAIL_HOOK_SECRET=… supabase config push --workdir deploy --project-ref …`.
6. Sign in once with a real address: the mail arrives and the function's log (Dashboard → Edge Functions → `send-auth-email`
   → Logs) says `sent via resend`. To see the fallback for real, wait for a day Resend refuses (the log says
   `sent via brevo [resend=daily_quota_exceeded …]`).

## 9. Not done, on purpose

No queue, no retries with backoff (Supabase's budget is 5 s; a retry would only delay the fallback), no third provider, no
per-member quota, no counting of today's sends (Resend tells us when it is over, which is cheaper than being right about the
count), no dedicated app sentence for a failed send, no mail for the other action types. The hourly `email_sent` limit
(`[auth.rate_limit]`, 100) is untouched; Supabase documents it for SMTP, so whether Auth still counts it with the hook on is
**not verified** (it is a limit, not a failure mode). Resend's quota counts *received* mails too (§1); Email Routing is
Cloudflare's, so none arrive there.
