# The sign-in mail through our own hook: Resend first, Brevo when Resend's day is over

Status: **built, switched off** (§9: the Orga is told when mail has trouble). Nothing is enabled and no mail is sent by this change; the owner turns the hook on by hand
(§8). Written 2026-10-15; §9 added 2026-10-15.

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


**What the log line says about Resend's quota** (added 2026-10-15 on the owner's request: he wants to see where Resend's
cap stands, not open the dashboard). One line per invocation, and it now carries Resend's own numbers:

```
send-auth-email: sent via resend [resend=sent daily=37 monthly=412]
send-auth-email: sent via brevo [resend=daily_quota_exceeded daily=100 monthly=412 brevo=sent]
send-auth-email: sent via resend [resend=sent daily=none monthly=412]
```

The numbers are read from the **answer of the send itself**, and a refusal carries the same headers: Resend's "Usage
Limits" (resend.com/docs/api-reference/rate-limit, "Email Quotas → Response Headers") documents
`x-resend-daily-quota` as "Your used daily email sending quota. Only sent to free plan users." and
`x-resend-monthly-quota` as "Your used monthly email sending quota". Both are the **used** count; the docs name no
limit in them. So the line prints what the answer said and nothing invented: `37` is 37 mails used today, and if a
header ever spelled out a pair (`37/100`) the line would print that pair (the parser is in `delivery.ts`:
`quotaCount`, `resendQuota`, `quotaWords`). A header that is missing, empty or not a number is no number — never a 0,
never `undefined`.

**`daily=none` means: this answer carried no daily number.** Resend sends that header to free-plan teams only, so its
absence says the team has an active sending subscription and **no daily cap** ("Paid sending plans have no daily
quota, only the monthly limit", the same page). The monthly number is then the only wall. On the free plan the two
walls are the documented 100 a day and 3,000 a month ("What are Resend account quotas and limits?",
resend.com/docs/knowledge-base/account-quotas-and-limits), which the owner reads against the number in the line. The
daily header's presence is also what makes the numbers readable without guessing a plan: paid teams never carry one.

**Why the limits themselves are not in the line:** `GET /usage` (`{ daily: { used, limit, sent, received, resets_at },
monthly: { … } }`, resend.com/docs/api-reference/usage/retrieve-usage) would name them, but it needs a **full access**
key ("Call `GET /usage` with a full access API key", resend.com/changelog/account-usage-api; a sending key is answered
with `401 restricted_api_key`), the function's key is a sending one by design (§5), and a second request on the
sign-in path for a log line is not worth its latency or its failure mode. The numbers therefore cost nothing: they
ride on the send the function was making anyway.

Privacy is unchanged (§3, §9): the two account numbers are all that is added — never the address, the code, the mail
body or a provider's raw error body (`daily_quota_exceeded`, the error *name* the code already logged and already
reports to the Orga, stays the only thing taken from a refusal's body). The quota is not handed to the Orga either:
`mail_trouble_report` still carries provider, status and word per attempt.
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
signed event and prints the function's own log line and the answer (README, "Sign-in mail through the hook, locally").
`--resend paid` answers like a team with a sending subscription (no daily number: the line reads `daily=none`).
`web/tests/send-auth-email.test.ts`
(pure decisions, stub `fetch`) runs in `pnpm test`; `send-auth-email-function.test.ts` runs the real function the same way
and is skipped without Deno. No real provider is ever called.

## 8. What the owner does (manual, in this order)

1. **Brevo** (free: 300 a day, a Brevo footer in the mail, accepted): create the account; Senders, Domains & dedicated IPs →
   authenticate `bookretreats-with-nina.com` (Brevo shows its DKIM/verification records; add them in Cloudflare; **leave the
   apex SPF and `_dmarc` alone**, README "Mail DNS"); add the sender `login@bookretreats-with-nina.com` (the verification mail
   arrives through Email Routing); SMTP & API → API keys → create a v3 key.
   The privacy policy names Brevo as the fallback sender (`web/app/content/legal/datenschutz.md`, Stand 2026-10-14: Brevo GmbH,
   Berlin; the address and the code mail, only when Resend fails). Its data processing agreement is part of Brevo's terms.
2. **Resend**: a sending-access key for the function.
3. `supabase secrets set RESEND_API_KEY=… BREVO_API_KEY=… SEND_EMAIL_HOOK_SECRET='v1,whsec_…' --project-ref mtgmjgogkmjhsdzsuegl`
   (make the hook secret with `openssl rand -base64 32` and prefix `v1,whsec_`, or take the one the dashboard generates; set it
   as a function secret **before** step 5).
4. The function is deployed by the next release like every function; by hand: `supabase functions deploy send-auth-email --use-api`.
5. **Enable:** Dashboard → Authentication → Hooks → Send Email → HTTPS, URL
   `https://mtgmjgogkmjhsdzsuegl.supabase.co/functions/v1/send-auth-email`, the same secret, on. Or: set `enabled = true` in
   `deploy/supabase/config.toml` and `SEND_EMAIL_HOOK_SECRET=… supabase config push --workdir deploy --project-ref …`.
6. Sign in once with a real address: the mail arrives and the function's log (Dashboard → Edge Functions → `send-auth-email`
   → Logs) says `sent via resend [resend=sent daily=37 monthly=412]` — the line §3 describes, with Resend's own numbers
   for the day and the month, so the owner sees where the cap stands without the dashboard. To see the fallback for real,
   wait for a day Resend refuses (the log says `sent via brevo [resend=daily_quota_exceeded daily=100 monthly=412
   brevo=sent]`). Both lines appear with the first mail sent after the function is deployed (§8 step 4): the release
   after this change, or a hand-run `supabase functions deploy send-auth-email --use-api`.

## 9. Telling the Orga

Added on the owner's request (2026-10-14): he wants to hear when mail goes wrong, not find out from a member. The function
tells the database **after** it has answered Supabase (`EdgeRuntime.waitUntil`: Supabase's 5 s budget never waits for it, and
the answer never depends on it), whenever Resend did not do it alone:

- **A row** in the Orga's own log, `admin_log` (the Protokoll, spec 4.6), through `mail_trouble_report(kind, attempts, account)`:
  `mail_fallback` (Brevo took over) or `mail_failed` (neither sent). No actor (the Protokoll names the line „Anmelde-Mail“),
  target = the recipient's **account id** when the event named one (no name, no address), `detail.attempts` = for each provider
  its name, HTTP status and word (`resend 429 daily_quota_exceeded`, `brevo 401 unauthorized`). **Never the code, never the
  address**: the database keeps only a known provider, a three-digit status and a lowercase word, so whatever else the function
  hands over is dropped. Every fallback is a line; callable by the service role only (`revoke … grant … to service_role`).
- **A push** to every admin (not banned, with a device, switch on), through the existing queue (`push_enqueue`, so
  `push_wanted` asks again when it is sent): kinds `orga_mail_cap` („Anmelde-Mail: Resend-Limit erreicht, Brevo hat
  übernommen“, Resend's first answer was `daily_quota_exceeded`), `orga_mail_fallback` („… Resend hat nicht gesendet, Brevo hat
  übernommen“, any other Resend failure: saying "limit" then would be false) and `orga_mail_failed` („Anmelde-Mail konnte
  nicht gesendet werden“). **At most one push per kind and hour**, for all admins together: the report looks for a `push_events`
  row of that kind younger than an hour (under an advisory lock, so two reports at once take turns). A tap opens the Protokoll.
- **A switch** in Einstellungen for admins (a group „Orga“: „Probleme mit der Anmelde-Mail“, `notification_prefs.orga_mail`,
  on by default, in her export); a member never sees it, and `push_wanted` ignores it for anybody who is not an admin.
- **Seen in the Orga:** the Protokoll lines (with the providers' answers in mono under the sentence) and, on a day with
  trouble, a row „Mail: Fallback heute 3×“ on the Orga's home (`admin_mail_status()`, since midnight Berlin time) → Protokoll.
  On a quiet day nothing is shown: the home does not claim "all well" for a hook that may be off.

Tests: `supabase/tests/mail_trouble_test.sql` (the row, what it keeps and drops, who is pushed, the throttle, the switch, the
status), `web/tests/send-auth-email*.test.ts` (when the function reports and what it sends, with a stub of the project's API),
`push-payload.test.ts` (the copy). **The hook stays switched off**; none of this does anything until it is on. The migration
(`20270329120000_mail_trouble.sql`) is applied by the release like any other and is harmless with the hook off.

## 10. Not done, on purpose

No queue, no retries with backoff (Supabase's budget is 5 s; a retry would only delay the fallback), no third provider, no
per-member quota, and no counting of the day's sends on our side (Resend's own count now comes back in the log line, and
Resend tells us when the day is over: reading it is cheaper than being right about it), no dedicated app sentence for a
failed send, no mail for the other action types, no e-mail to the Orga about
e-mail trouble (a push and a Protokoll line; mail is what is broken), no push when a day merely *ends* near the cap. The hourly `email_sent` limit
(`[auth.rate_limit]`, 100) is untouched; Supabase documents it for SMTP, so whether Auth still counts it with the hook on is
**not verified** (it is a limit, not a failure mode). Resend's quota counts *received* mails too (§1); Email Routing is
Cloudflare's, so none arrive there.
