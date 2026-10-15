# Orga sees who is connected with whom (r10-orga-connections)

> **DECIDED (owner, 2026-10-13): variant (a) only.** Build plan = the last section, "Build plan for (a)". (b) and (c) stay as ideas below; do not build them.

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
- `connection_request_log` was the rate limit's log, never shown; since 2026-10-15 nothing writes it.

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

## Build plan for (a) (decided)

Scope: counter on Mitglieder rows, filters „Ohne Verbindung“ / „Nur eine“, group „Verbunden mit“ on the member page, Datenschutz + in-app line. Mock phones a1-a3 are the visual target (Papier + Blau).

### 1. Migration `supabase/migrations/<ts>_orga_connections.sql` (timestamp after the latest, currently `20270322120000`)
- Helper `public.admin_connection_pairs()` returns `(member_id uuid, other_id uuid, since timestamptz)` — both directions of every `connections` row with `status='accepted'`, both accounts not banned (`accounts.banned_at is null`). `security definer`, `set search_path = public, pg_catalog`, **revoke all from public, anon, authenticated** (only the other admin_* functions call it). Comment on it: never message data.
- `admin_members(p_search, p_filter)`: **drop + recreate** (return type grows) from its latest definition in `20261229120000_hidden_admin.sql` (check no later migration redefined it: `grep admin_members supabase/migrations`). New column `connection_count integer` (count of pairs for that member). New filters `alone` (count = 0) and `single` (count = 1); both apply to non-banned members who are not admins-without-profile (i.e. `completed_at is not null` or role member that completed; an admin who never filled a profile is excluded from `alone`). Else `admin_filter_invalid`. Re-grant execute to authenticated, revoke public/anon, update comment.
- `admin_member(p_id)`: new key `connections`: array of `{id, name, avatar_path, updated_at, since, shared_volumes int[], volumes int[]}` ordered by `since desc`; build on its latest definition (`20270318120000_profile_fields_autobuy_authors.sql`, re-check by grep). `shared_volumes` = intersection of both members' `weekends.volume` via `profile_weekends`; `volumes` = the other's volumes (for the "Vol. 1 × Vol. 3" rendering). Keep everything else byte-identical.
- No change to RLS or grants of `connections`. No new table, so `export_my_data` unchanged (assert in pgTAP that it stays so).

### 2. pgTAP `supabase/tests/admin_connections_test.sql` (pattern: `orga_test.sql`, `tests.signup`)
Member and visitor refused (`admin_only`) on `admin_members` filters and `admin_member`; helper not executable by authenticated; accepted pair counted for both sides, pending / declined / withdrawn not; banned side drops the pair; filters `alone` / `single` / invalid; `shared_volumes` right (same Volume, cross Volume, none); `admin_member().connections` order and shape, no message keys; relative counts only (seed has members); update existing `orga_test.sql` plan counts if the added column breaks them.

### 3. Data layer (`web/app/data/admin.ts`)
`MemberFilter` += `'alone' | 'single'`; `AdminMemberRow.connectionCount`; member detail type gets `connections: AdminConnection[]` (`id, name, avatarUrl, since, sharedVolumes, volumes`). Map snake_case in the existing mapper (avatar URL like the other rows). Store (`app/stores/orga.ts`): `MemberView` follows; `MEMBER_VIEW_PARAMS` += `ohne-verbindung` and `eine-verbindung`. The two new filters are the second pill row in the page, orthogonal to the four segments? **No: keep it simple, they are views of the same `view` state**; selecting a pill resets the segment to Alle (mock a1/a2: pills row under the segments; "Alle" pill = no connection filter). Implement pills with `UiPill` (Libellus), `data-testid="orgaMembers.connFilter.*"`.

### 4. UI
- `web/app/pages/orga/mitglieder/index.vue`: pills row, trailing counter per row (link icon + mono number, `0` in accent, `OrgaRow #trail` next to the badges, `data-testid="orgaMembers.connections"`), eyebrow „6 ohne Verbindung“ for the `alone` view, caption „Zählt nur angenommene Verbindungen. Offene Anfragen zählen nicht.“ Empty states for both views. Needs a `link` icon in `UiIcon` if missing (additive, README list).
- `web/app/pages/orga/mitglieder/[id].vue`: group „Verbunden mit · N“ (OrgaGroup + OrgaRow, `MemberAvatar`, sub „seit 12. Okt · Vol. 2 gemeinsam“ / „Vol. 1 × Vol. 3“, row links to `/orga/mitglieder/<id>`), then the lock note „Nur für die Orga sichtbar. Ihre Nachrichten siehst du nie.“ (mock a3; the note says „du“ = the admin). Hidden when she has none? No: show „Noch keine Verbindung.“ so the host sees the gap.
- Copy in `app/copy/orga.ts` (German, „du“, never „Match“); Volumes as „Vol. N“ like elsewhere (check how `weekends` volumes are formatted in copy).
- Connect sheet / profile: one line under the connect button: „Die Orga sieht, wer verbunden ist, nie eure Nachrichten.“ (`app/copy`, find the connect button's component by grep `request_connection` / connect copy).
- Libellus check (owner rule r4): pills = Libellus UiPill; rows/group/segments as the existing Orga. Report what was taken over / deviates.

### 5. Datenschutz + What's new
`web/app/content/legal/datenschutz.md`, line „Die Orga“ (~l.39): add „… und wer mit wem verbunden ist (nur angenommene Verbindungen, mit dem Datum). Offene oder abgelehnte Anfragen und deine Nachrichten sieht sie nicht.“ Keep „Deine Nachrichten (außer denen an sie selbst) … sieht sie nicht“ intact. Bump the legal "Stand" date if the file has one. Add a „Was ist neu“ entry per the repo's pattern (grep `whats-new`). Remember: existing members only learn through this text, so mention in the PR description that the owner should tell the group.

### 6. Tests / gates
- Vitest: data mapper (counts, connections), store view params, copy shape (`satisfies Record<MemberFilter, string>` forces the new filter labels), component tests for the row counter, pills and the „Verbunden mit“ group.
- e2e: one step in the existing orga flow (find the spec with `grep -rl orgaMembers web/e2e`): admin opens Mitglieder → pill „Ohne Verbindung“ lists a fresh member → after the flow made a connection (or via seeded dev accounts) the counter shows 1 and the member page lists the other. Distinct `TEST_DOMAIN`, clear the dev request log first.
- Screenshots 390x844 Papier + Blau of the three real screens to `~/orca/specs/trappist/shots/<branch>/` + `web/test-results/shots/`, open with `orca file open`.
- Gates: `pnpm --dir web build`, `node design/build.mjs --check`, whole Vitest, full `pnpm e2e` (47/47 or more), docs (SPEC §4.6 Orga members, `docs/parity.md`, `web/AGENTS.md` if a rule changed). Commit `feat(orga): show who is connected with whom` (split: migration+pgTAP, data layer+UI, Datenschutz).

### Decisions I took (owner may overrule)
Only accepted pairs; banned excluded; open requests not counted and not shown; hidden-admin accounts stay visible to the Orga as before; no new table so no export change; the new filters sit as pills (not a 5th segment) to keep the segments readable at 390 px.
