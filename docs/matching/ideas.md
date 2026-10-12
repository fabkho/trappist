# Matching between members — ideas

Design round, not implementation. Input: Nina's test feedback —

> „Matching zwischen Usern (später, niedrige Priorität): Profile anhand aller Felder vergleichen und
> einen Match-Prozentwert berechnen. Muss ausprobiert werden, wie gut das funktioniert. Anzeige
> entweder in neuem Tab ‚Friends' oder in der Inbox (Tab umbenennen, Inbox + Friends zusammen).“

Companions: [scoring.md](scoring.md) (how a score is computed and how it spreads on fake data),
[prototypes/](prototypes/index.html) (clickable, six directions), `decision.md` (once picked).

All examples come from 50 **fictional** members ([fake-members.mjs](fake-members.mjs)); no real data.

## 0. Two facts that shape everything

1. **The house style forbids the word.** docs/DESIGN.md §9: *„Never ‚Match‘.“* The feature needs a
   name that is not dating: „Was euch verbindet“, „Gemeinsamkeiten“, „Leserinnen“, „Lies mal mit …“,
   „Lesezirkel“, „Buchzwilling“. The prototypes use those; nowhere does a member read „Match“.
2. **A plain percentage reads badly on this data.** Comparing all fields the obvious way (scoring.md,
   variant A) puts 80 % of all pairs between 6 and 21 %. The best pair in the whole community is 39 %.
   Even the tuned score (variant C) has its median at 17 % and its best at 56 %. „Ihr passt zu 17 %
   zusammen“ is a sentence nobody in a 50-woman community should read about a woman she spent a
   weekend with. A number is only possible if it is stretched (rank-based), and then it no longer
   means what it says. → Lead with **reasons**, not numbers (details §3).

## 1. Directions — *what* is shown

| # | Direction | What she sees | Strong | Weak |
|---|---|---|---|---|
| 1 | **Score** | „78 %“ next to a face | What Nina asked for; sortable; easy to build on top of 2 | Bunches low (see 0.2); hurts when low; invites comparing; says nothing about *why* |
| 2 | **Was euch verbindet** | 2–4 sentences: „Ihr liebt beide ‚Altes Land‘.“ „Ihr wart beide bei ‚Atem der Küste‘.“ | Explains itself; a ready first message; nothing to feel bad about | Needs good sentences per field; no single sort key visible |
| 3 | **Words instead of %** | „Viel gemeinsam“ / „Einiges gemeinsam“ | Softer than a number, still a sort | Still a ranking; „Etwas gemeinsam“ is a polite „low“ |
| 4 | **Buchzwillinge** | Only exact shared Top-3 books („Du und Ida: beide ‚Stolz und Vorurteil‘“) | The strongest, most bookish signal; zero maths | Rare: 6 % of pairs share a Top-3 book (28 % share a weekend); free-text titles must match |
| 5 | **„Lies mal mit …“** | One suggestion a week (push + Inbox tile), with the reason and an opener | Feels like Nina introducing two people; no list, no ranking visible | Few good suggestions per person in 50 people → monthly after a while |
| 6 | **Lesezirkel** | Groups of 3–6 around one book (Top 3 *or* SuB) | Nobody compared with anybody; uses the SuB-Leichen; buddy reads | Needs group chat (does not exist) or stays a list |
| 7 | **Gesprächsstoff** | „Sie liebt ‚Fourth Wing‘, du konntest nichts damit anfangen.“ | Fun, very book-club; „Nicht meins“ finally does something | Must stay playful; never a reason to *not* connect |
| 8 | **Openers** | „Zum Anfangen: Frag Laura, was sie an ‚Das lyrische Stenogrammheft‘ mag.“ | Lowers the barrier after „Verbinden“ | Can read canned; optional garnish on 2 or 5 |

2 is the backbone of every prototype. 1/3 are a display switch on top of it (the prototypes have the
switch). 4 and 7 are kinds of reasons inside 2. 5 and 6 are formats.

## 2. Places — *where* it lives

| Place | Prototype | Change to the app | Notes |
|---|---|---|---|
| **New tab „Leserinnen“** | A | 4 tabs instead of 3; a new list screen | Most visible; a home for 5 (weekly tile) and 6. Ranked top 8 + alphabetical rest, so nobody is visibly „last“. |
| **Inbox renamed („Freundinnen“ / „Leserinnen“)** | B | Tab label + a section under the conversations; requests show reasons | Nina's second option. Keeps 3 tabs. Suggestions sit below the line; chat stays first. Name options in the prototype. |
| **Map: chip „Passt zu dir“** | C | One chip next to the weekend chips; non-fitting markers shrink to dots | The map is home, so it is found without a new place. Shows nearness for free. Shows *who*, not *why*, until a tap. |
| **Profile sheet** | D | A tile „Was euch verbindet“, or one line under the name, or shared items marked in the profile | Quietest; no ranking anywhere; combines with everything. Answers „why should I connect?“ exactly where the button is. |
| **Inbox top tile + push** | E | One tile, one weekly job, one push | See direction 5. |
| **Lesezirkel screen** | F | New screen (in A's tab or from the Inbox); group chat for the full version | See direction 6. |
| **Connect request** | B (request tile) | The request card shows 1–2 reasons | Small, high value: helps her say yes. Works with any option. |

## 3. Privacy and tone

- **Never show a low result.** Lists show the top few with reasons; everybody else is alphabetical
  or not listed. No „0 Gemeinsamkeiten“, no „12 %“. The sheet with nothing in common says „Noch
  nicht viel. Vielleicht findet ihr es im Gespräch heraus.“
- **Never show her how she scores for someone else.** It is *her* view; nothing says „you are
  Laura's best“ or „Laura sees you at 40 %“. Scores are symmetric anyway, so there is nothing
  extra to learn — but we do not tell.
- **Opt-out, both ways.** „Mich nicht vorschlagen“ (in Einstellungen, next to the notification
  switches) removes her from everyone's suggestions; a second switch hides the feature for her. Off
  by default? Probably on, with a one-time explanation — open question.
- **Only what both already see.** Every input is a public profile field behind the profile gate
  (member_visible). Instagram/Goodreads (connected-only), phone, date of birth, Orga data: never.
  Blocked and banned members never appear (visible_between); the hidden admin neither.
- **Age** counts a little (it is visible on the sheet) but **is never a reason** — „Ihr seid gleich
  alt“ is not a pitch, and „too old for you“ must never be inferable. Could be dropped entirely.
- **Distance** only as „Ihr wohnt beide in Köln“ / „nur etwa 30 km auseinander“, from the jittered
  pins (≈2 km), rounded to 5 km. Never „3 km“.
- **The host.** Nina is at every weekend; by weekends she would „fit“ everyone. Leave the host out
  of suggestions (she is the one who introduces people), or ignore weekends for her.
- **No dating cues.** No hearts, no swipe, no „Match“, no „Du hast ein neues Match“ push. The ✦ list
  carries the reasons because the reasons are things members wrote; the ✦ burst stays the
  connect-only animation (DESIGN.md §6).
- **Gesprächsstoff stays playful and never lowers the score.** A disagreement about a book is a
  conversation, not a mismatch.

## 4. Cold start and sparse profiles

- Required are only: name, birth date, city (genres and books are bonuses). A third of members skip
  „Mehr über dich“ (in the fake data: 14 of 50 have only the required fields).
- The score treats an empty field as **unknown, not different**, and pulls sparse pairs towards the
  community average (a prior), so two half-empty profiles cannot top each other's list on one
  lucky overlap. On fake data the sparse members still get good suggestions (avg. best 40 % vs.
  40 % for full profiles) because books, genres and weekends carry most of the weight.
- Where a member has nothing to go on, say so warmly and point to the profile: „Je mehr in deinem
  Profil steht, desto eher findet sich jemand.“ — that is also the nudge to fill in „Mehr über dich“.
- **Free-text titles are the weak spot.** Books are stored as title + author, no external id
  (book_search migration). The sketch folds case, punctuation, articles and umlauts only; „Stolz und Vorurteil“
  and „Pride and Prejudice“ meet as „Ihr mögt beide Jane Austen“. *Done in test round 4:* typos by trigram similarity
  with the same author, translations by a curated alias list (`book_aliases`); Open Library work keys were tried and
  rejected, 6 to 11 of 20 pairs (scoring.md, „Same book: typos and translations“).
- With ~50 members the pool is small: a weekly suggestion runs out of strong candidates after a few
  months. Fine — the cadence can follow the community („when someone new joins“).

## 5. My recommendation (for discussion)

**D + B‑request as the base, plus E**: show „Was euch verbindet“ on the profile sheet and on
requests (no number), and once a week „Lies mal mit …“ in the Inbox. No new tab, no ranking, no
percentage. If the feature proves itself, A (tab) or F (Lesezirkel) can follow. C is a cheap extra
if the map stays the main way in.

## 6. Open questions for Nina and Fabian

1. Is a number wanted at all, or was „Prozentwert“ just the first idea? (The prototypes have a
   switch: no number / words / raw % / stretched %.)
2. Tab: new „Leserinnen“, rename Inbox, or no new place?
3. Opt-out default: on for everyone, or ask once?
4. Lesezirkel: worth a group chat later?
5. Should the host appear in suggestions?
6. Which reasons are fun and which feel creepy (drinks? emojis? distance?)
