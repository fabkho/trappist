# Orga sees who is connected with whom (r10-orga-connections)

Phase 1: proposals only, no app code. Mock: [`docs/design-sketches/orga-verbindungen.html`](../design-sketches/orga-verbindungen.html)
(renders: `~/orca/specs/trappist/shots/fabkho-r10-orga-connections/`). The owner picks (a), (b), (c) or a mix; phase 2 builds it.

## What Nina wants to learn

Who found friends, who is still alone (people to introduce), whether the Volumes mix, how much is happening. Never:
what anyone wrote, who asked whom, who said no.

| | Shows | Answers | Effort |
|---|---|---|---|
| **a** per member | counter on every Mitglieder row, filter „Ohne Verbindung“ / „Nur eine“, group „Verbunden mit“ on the member page (since, shared Volume) | who is alone, who is well connected, who knows Anna | S (~1 d) |
| **b** pair list | page `/orga/verbindungen`: one row per pair, since, Volumes; search, filter Alle / Gleiche Volume / Übergreifend, sort | what happened lately, do Volumes mix, "are A and B connected?" | M (~2 d) |
| **c** network | SVG, circles by Volume cluster, lines = connections, cross-Volume in accent, lonely ones dashed; tap highlights | the whole picture | L (~3-4 d), risky on a phone: readable only through tap + a list alongside |

Recommendation: **a + b** (a answers the "introduce" question, b the "what's happening" one; they share one RPC). c is
a nice extra but costs the most, has no Libellus pattern and is least readable at 390 px.

## Data

- `connections`: one row per unordered pair (`requester_id`, `addressee_id`, `status` pending|accepted|declined,
  `created_at`, `responded_at`, `withdrawn_at`). **Only `accepted` rows are shown**, "since" = `responded_at`.
  Pending and declined never appear (a decline is never revealed, not even to the Orga; open requests are not counted either).
- Volumes: `weekends.volume` via `profile_weekends` (a member's Volumes). "Gleiche Volume" = pair shares ≥ 1; "übergreifend" = none shared.
- Skipped: banned members (a ban hides her connections as everywhere), hidden accounts (`accounts.hidden`), not-completed profiles
  (they cannot have connections anyway). Host and admins count as members (the host can write without a connection, that is no connection row).
- `connection_request_log` is a rate-limit log, not shown.

## RPC / RLS

- `public.admin_connections(p_search text default null, p_filter text default 'all')` returns
  `(a_id, a_name, a_avatar_path, a_updated_at, b_id, b_name, …, since timestamptz, shared_volumes int[], a_volumes int[], b_volumes int[])`,
  `security definer`, `set search_path = public, pg_catalog`, first line `perform public.require_admin();`, filters
  `all | same | cross` (else `admin_filter_invalid`), accepted + both sides not banned + visible, newest first, canonical pair order (smaller id = a).
- For (a): `admin_members` gains `connection_count integer` and the filter values `alone` / `single`; `admin_member(p_id)` gains
  `connections: [{id, name, avatar_path, since, shared_volumes}]` (builds on its latest definition, `20270318120000`). Both reuse one helper
  `admin_connection_pairs()` (security definer, revoked from public, authenticated), so the rules live once.
- RLS: unchanged. `connections` stays unreadable for members/admins directly (all via security-definer functions); the Orga never gets a table grant.
- No message content: no join to `messages`/`conversations`, ever (pgTAP asserts the function's result shape has no such column).

## Privacy / Datenschutz

Members today expect "connected" to be between them. Wording to add in `web/app/content/legal/datenschutz.md`, „Wer deine Daten sieht“, line „Die Orga“:
„… und **wer mit wem verbunden ist** (nur angenommene Verbindungen, mit dem Datum). Offene oder abgelehnte Anfragen und deine Nachrichten sieht sie nicht.“
No new data kind (`Verbindungen und Nachrichten` stays), only a new reader. In the app: one line under the connect button on a profile, „Die Orga sieht, wer verbunden ist, nie eure Nachrichten.“;
the new text goes into „Was ist neu“. Owner to confirm before release: Nina sees this from day one for existing members (announce in the group).

## Tests (phase 2)

- pgTAP `supabase/tests/admin_connections_test.sql`: member and visitor refused (`admin_only`); admin sees accepted pairs only (pending, declined,
  withdrawn absent); banned and hidden excluded; filters same/cross/alone/single; `shared_volumes` right; search by name; the result has no message columns;
  `admin_member().connections` matches; `export_my_data` unchanged (no new personal data stored).
- Vitest: data layer mapper (`app/data/admin.ts`), store filter state, copy; component test for the row counter / pair row.
- e2e: one step in the orga flow (admin opens Mitglieder → „Ohne Verbindung“ → member page shows „Verbunden mit“; or the Verbindungen page lists the pair made earlier in the same run).
- Gates: build, `node design/build.mjs --check`, whole Vitest, full `pnpm e2e`.

## Libellus patterns

Taken over: large title + mono eyebrow, round search, Segmented, UiPill, UiRowGroup/UiRow, Sheet. Deviates: nothing for (a)/(b); (c) has no Libellus counterpart (new `UiNetwork`, additive, README).
