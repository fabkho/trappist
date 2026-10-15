<script setup lang="ts">
import { settings } from '~/copy/settings'
import { shell } from '~/copy/shell'

// The drawing for `art: profile-recommend` (the dream city and the one book she recommends; the note item says
// „Neu im Profil“). Two pieces of a profile, as `components/profile/ProfileBody.vue` and `ProfileRecommend.vue`
// draw them: the facts row — the mono label „Würde gern mal leben in“ and the city beside it, a hairline above
// and under — and under it „Empfiehlt jedem“ with its card: the cover, the title in the serif, the author, and
// her one sentence as a quote in the serif italic. In the turn of the loop the two arrive one after the other,
// the way a profile is read: the row first, then the card.
//
// A drawing, not the screen: an invented city, book and sentence (copy/settings.ts → `whatsNew.demo`), no
// profile, no store, nothing to tap (the panel is `inert`). Where the app has the words the drawing uses them:
// the label and „Empfiehlt jedem“ are the profile's own (`copy/shell.ts`).
const copy = settings.whatsNew.demo.profileRecommend
const facts = shell.profile.facts
const recommend = shell.profile.recommend
</script>

<template>
  <div class="flex flex-col gap-md" inert>
    <!-- The facts row: the label column, the value, the hairlines of the facts list. -->
    <dl class="row facts m-0">
      <dt class="eyebrow">{{ facts.dreamCity }}</dt>
      <dd class="m-0 text-subhead text-ink">{{ copy.city }}</dd>
    </dl>

    <!-- „Empfiehlt jedem“, and the card under it. -->
    <section class="card flex flex-col">
      <h3 class="eyebrow flex min-h-(--size-touch) items-center">{{ recommend.heading }}</h3>
      <div class="flex items-start gap-inset rounded-md bg-fill p-inset edge-faint">
        <UiCover :title="copy.book.title" :authors="[copy.book.author]" size="md" decorative />
        <span class="flex min-w-0 flex-1 flex-col gap-xxs">
          <span class="book-title text-callout text-ink">{{ copy.book.title }}</span>
          <span class="truncate text-caption text-ink-muted">{{ copy.book.author }}</span>
          <span class="quote mt-xs font-serif text-callout text-ink-muted italic">{{ copy.book.quote }}</span>
        </span>
      </div>
    </section>
  </div>
</template>

<style scoped>
/* The facts list of the profile (ProfileBody.vue): a label column and the value, a hairline above and under. */
.facts {
  display: grid;
  grid-template-columns: 6rem minmax(0, 1fr);
  border-top: var(--stroke-hairline) solid var(--color-hairline-strong);
}
.facts dt,
.facts dd {
  padding-block: 11px;
  line-height: 20px;
  border-bottom: var(--stroke-hairline) solid var(--color-hairline);
}

/* One turn of the loop is one look at a profile: the row is there, the card comes in under it, the
   sentence is the last thing read, and it lets go for the next turn. Three turns of the app's own loop token
   (`wave`) on its `gentle` curve; it stops dead under Reduce Motion (ui.css), where nothing is hidden: the
   still is the whole profile piece at once. */
.row,
.card {
  animation-duration: calc(var(--duration-wave) * 3);
  animation-timing-function: var(--ease-gentle);
  animation-iteration-count: infinite;
}
.row {
  animation-name: whats-new-profile-row;
}
.card {
  animation-name: whats-new-profile-card;
}
.quote {
  animation: whats-new-profile-quote calc(var(--duration-wave) * 3) var(--ease-gentle) infinite;
}

@keyframes whats-new-profile-row {
  0% {
    opacity: 0;
    translate: 0 var(--spacing-xs);
  }
  8%,
  92% {
    opacity: 1;
    translate: 0 0;
  }
  100% {
    opacity: 0;
    translate: 0 0;
  }
}
@keyframes whats-new-profile-card {
  0%,
  22% {
    opacity: 0;
    translate: 0 var(--spacing-sm);
  }
  34%,
  92% {
    opacity: 1;
    translate: 0 0;
  }
  100% {
    opacity: 0;
    translate: 0 0;
  }
}
/* Her sentence is read last: it goes from the muted ink to the full one. */
@keyframes whats-new-profile-quote {
  0%,
  44% {
    color: var(--color-ink-muted);
  }
  58%,
  92% {
    color: var(--color-ink);
  }
  100% {
    color: var(--color-ink-muted);
  }
}

/* Reduce Motion: nothing is hidden, nothing travels — the row and the card, the sentence in full ink. */
@media (prefers-reduced-motion: reduce) {
  .row,
  .card {
    opacity: 1;
    translate: 0 0;
  }
  .quote {
    color: var(--color-ink);
  }
}
</style>
