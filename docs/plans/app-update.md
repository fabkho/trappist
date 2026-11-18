# Update-Tipp: „Jetzt aktualisieren“ war eine Sackgasse, der Sheet geht — Befund

Datum: 2026-11-18. Status: umgesetzt (Branch `fix/background-update`). Dieselbe Sache wurde in Libellus
zuerst diagnostiziert und behoben (`fabkho/libellus#595`, `docs/proposals/app-update-2026-11-18.md`);
Trappists `utils/appUpdate.ts`, `stores/appUpdate.ts` und `plugins/app-update.client.ts` sind derselbe
Code (die Libellus-Dateien sind aus diesen geforkt), also trägt der Befund hier unverändert.

## Ursache (exakt)

`applyUpdate` lud **bedingungslos** neu:

```ts
if (!deps.registration?.waiting) await deps.check()
if (deps.registration?.waiting) { await deps.activateWaiting(); await sleep(4s) }
deps.reload()          // ← lief auch, wenn nichts zu aktivieren war
```

Mit `outdated` true (der Server liefert eine andere Build-Id als die laufende Seite) und **ohne wartenden
Worker** wurde der mittlere Zweig übersprungen und die letzte Zeile lief trotzdem: `window.location.reload()`.
Die neu geladene Seite läuft auf denselben alten Build (der aktive Worker beantwortet `/` aus seinem
Precache), `check()` findet dieselbe neuere Id, `outdated` ist wieder true, und der Sheet kam zurück, weil
`available = waiting || outdated`. Fünfzig Tipps = fünfzig Reloads desselben alten Shells.

Die Testsuite hatte den Fehler als gewolltes Verhalten festgeschrieben:
`web/tests/app-update.test.ts`, *„still reloads with no worker to activate (dev, or a deploy the browser has
not picked up)“*. Deshalb hat er Reviews überlebt. Die Zusicherung ist mit der Änderung gelöscht, nicht
abgeschwächt.

Auf iOS ist der kaputte Zustand der **normale**: eine installierte App kommt ohne Navigation zurück, und der
Browser sucht nur nach seinem eigenen Zeitplan nach einem neuen Worker — deshalb „zwei, drei Minuten lang
passiert nichts“.

## Die Entscheidung des Owners, die das Design festlegt

**`skipWaiting` bleibt aus.** `registerType: 'prompt'` und `skipWaiting: false` (`web/nuxt.config.ts`) sind
richtig und bleiben. Der Worker wartet auf den Seitenersatz; der passiert beim nächsten Start, still. Kein
Sheet, kein erzwungener Refresh, kein Reload unter den Füßen eines Mitglieds.

**Das bleibt sichtbar, und wird nicht versteckt:** ohne wartenden Worker kann kein Knopf ein Update
installieren. „Ein Update ist bereit“ zu sagen, während nichts getan werden kann, *war* der Fehler.

## Was jetzt gilt

1. **Kein Sheet.** `ShellUpdateSheet.vue`, sein Mount (`app.vue`), die Store-Oberfläche, die es nur zum
   Hochziehen gab (`sheetOpen`, `pending`, `open`, `dismiss`, `dismissed`, `reopen`), die hochziehende Hälfte
   des Plugins (`isTyping`, `canInterrupt`, `useModalShown` — in Trappist nirgends sonst benutzt, anders als
   in Libellus) und die `update.*`-Copy sind weg.
2. **`applyUpdate` lädt nie ohne wartenden Worker neu.** Es gibt `true` zurück, wenn es einen Worker aktiviert
   und neu geladen hat, sonst `false`.
3. **Einstellungen → App behält den manuellen Auslöser und sagt die Wahrheit.** Die „Neu laden“-Zeile
   (der Hard Reload) ist **entfernt**: sie war genau der erzwungene Reload, den der Owner nicht will, und sie
   lud denselben alten Shell, sobald kein Worker wartete. Die eine Zeile tut jetzt, was hier `check → apply`
   tut: nachsehen; wartet ein Worker, aktivieren und in den neuen Build laden („Wird aktualisiert …“, bis die
   Seite zurückkommt); ist der Build nur ausgerollt, sagt sie es: *„Ein Update ist unterwegs. Es wird beim
   nächsten Öffnen der App installiert.“*
4. **Was ist neu** bleibt unverändert: die Notizen sind die des *laufenden* Builds (`appConfig.release`, beim
   Bauen aus `version.txt` und `app/content/whats-new/` eingebettet), ein älterer Build kann die Notizen einer
   neueren Version also nicht zeigen. Ein Test hält das jetzt fest (`tests/whats-new.test.ts`).

Nichts läuft auf einem Timer, der neu lädt: das Plugin **sieht nur nach** (Start, Rückkehr in den Vordergrund,
`online`, alle 30 Minuten), und `applyUpdate` wiederholt sich nicht.

## Was ein Mitglied in den drei Fällen sieht

| Fall | Zeile in Einstellungen → App | Was ein Tipp tut |
|---|---|---|
| Update wartet (`registration.waiting`) | „Es gibt eine neue Version.“ | aktiviert den Worker, die Seite lädt in den neuen Build, die Zeile sagt solange „Wird aktualisiert …“ |
| Update nur ausgerollt (`outdated`, kein Worker) | „Ein Update ist unterwegs. Es wird beim nächsten Öffnen der App installiert.“ | nichts: kein Reload, keine Navigation, keine Spur in `sessionStorage` |
| Nichts Neues | „Du hast die neueste Version.“ | nichts |

Der Sheet kam außerdem von selbst; jetzt kommt gar nichts von selbst. Ein Update installiert sich im
Hintergrund und ist beim nächsten Start da — erzählt von „Was ist neu“, über die Version, die dann läuft.

## Prüfungen

`npx tsc --noEmit -p .` grün · `npx vitest run --project unit --project components`: 81 Dateien,
1094 Tests grün, 2 übersprungen · `npx nuxi generate` grün (223 Precache-Einträge) · kein e2e öffnet
`settings.app` oder die Update-Zeile (nur Kommentare nennen sie), also keine e2e-Änderung nötig.
Ein `scripts/i18n/run.mjs verify` gibt es hier nicht: Trappist hat keine i18n-JSON-Schicht, die Copy liegt in
`app/copy/*.ts` (web/AGENTS.md).
