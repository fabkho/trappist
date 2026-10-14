# Was ist neu (member-facing release notes)

One file per release that members will notice: `<version>.md`, **in German, "du"**, short and friendly,
no technical words, no commit hashes. `CHANGELOG.md` (release-please) is developer English and stays
out of the app; this is what members read.

```md
---
date: 2026-10-08
---
- Reaktionen im Chat: Halte eine Nachricht gedrückt und antworte mit einem Emoji.
- …
```

- The file name is the version it describes (`1.2.0.md`, as in `version.txt`); `date` is the release day.
- Five to seven bullets, a sentence or two each: what a member notices, not what changed in the code.
  Plain text only (no Markdown inside a bullet).
- A bullet may carry up to two lines **under** it, indented by two spaces (the richer form,
  `docs/plans/whats-new-rich.md`): `title:` a short heading and `art:` the name of a picture this build
  draws (`app/utils/whatsNewArt.ts`, one component per name in `app/components/whats-new/art/`). Both are
  optional and per bullet, and the bullet's own sentence stays the whole sentence: an app that knows
  neither key — an older build, a native port — reads the same note it always read.

```md
- Neu im Feed: Kommentare. Schreib unter einen Beitrag, antworte auf Kommentare, …
  title: Kommentare im Feed
  art: feed-comments
```

- **A picture is rare, and that is the point**: it is for what a member has to *see* — a gesture, a
  thread of answers. A cue, a hint, a limit, a fix stay a sentence, because a drawing beside them is
  noise in a sheet that is read once, next to a sentence nobody needed a picture for. Adding a picture
  is one component in `app/components/whats-new/art/` and one name in `app/utils/whatsNewArt.ts`; a note
  may name a picture this build does not have (nothing is drawn, the sentence is still there).
- `nuxt.config.ts` embeds, at build time, the note of the version in `version.txt` (`appConfig.release`).
  Without a note for that version the version line still shows, no sheet opens by itself, and
  "Was ist neu" opens the newest older note. A note for a version that is not released yet is ignored.
- Write it in an ordinary pull request **before** the release pull request is merged (README, "Releases").
  A release that only fixes things needs none.
- The rules are in `app/utils/whatsNew.ts`, checked by `tests/whats-new.test.ts` (which also reads these files).
