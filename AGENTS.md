# Agent rules for this repository

Read `web/AGENTS.md` first (UI, data layer, tests), then `docs/CI.md` (what runs when, and what it costs).

**E2E only when really necessary; never bloat CI with e2e.** A Playwright flow (`web/e2e/`) only for a
member-visible flow that no cheaper test (Vitest, pgTAP) can guard; prefer extending an existing flow over a
new spec file. Behaviour that lives in a rule, a query or a store belongs in Vitest or pgTAP. Do not dispatch
the CI `flows` job or any other Actions run on a branch unless the owner asked: Actions minutes are budgeted
(`docs/plans/ci-cost.md`).
