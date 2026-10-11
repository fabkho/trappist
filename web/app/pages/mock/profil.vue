<script setup lang="ts">
// Design round r4 (throwaway): Lena's profile as a connected member sees it in the member sheet —
// with the new Beruf under her name, her birthday (day and month) next to her age, the book
// piles as cover rows (Lieblingsbücher 3–10, Nicht meins 0–10), Serien & Filme as posters, and
// „Online“: one row per platform she filled in, each a deep link out.
import { drinkOptions, genreOptions, hobbyOptions, initialLinks, lena, platforms } from '~/mock/data'

definePageMeta({ layout: false })
useHead({ title: 'Profil · Lena' })

const route = useRoute()
// ?links=all fills every platform, to see the full list.
const links = computed(() =>
  route.query.links === 'all'
    ? { goodreads: 'goodreads.com/lenaliest', reado: 'lena.liest', storygraph: 'lenaliest', instagram: 'lena.liest', tiktok: 'lena.liest' }
    : { ...initialLinks(), storygraph: 'lenaliest' },
)
const shown = computed(() => platforms.filter((p) => links.value[p.key]))
const display = (key: string, v: string) => (key === 'goodreads' ? 'Profil öffnen' : `@${v}`)
const labelOf = (options: { key: string; label: string }[], keys: string[]) =>
  keys.map((k) => options.find((o) => o.key === k)?.label ?? k).join(', ')
const screens = lena.screens.map((title) => ({ title, author: '', cover: null }))
</script>

<template>
  <div class="stage min-h-dvh bg-surface-stage">
    <main class="sheet safe-x relative mx-auto flex min-h-dvh max-w-(--size-max-content) flex-col rounded-t-sheet bg-surface-sheet shadow-sheet">
      <div class="flex justify-center pt-(--spacing-grabber) pb-sm" aria-hidden="true">
        <span class="h-(--size-grabber-height) w-(--size-grabber) rounded-pill bg-ink-ghost" />
      </div>
      <div class="absolute top-sm right-xs"><UiRoundButton icon="more" label="Mehr" /></div>

      <!-- The head: face, name, Beruf, then age · birthday · town in mono, emojis, her words. -->
      <header class="flex flex-col items-center px-screen pt-ms pb-lg text-center" data-testid="mock.head">
        <span class="inline-flex rounded-pill shadow-cover">
          <MemberAvatar :member-id="lena.id" :name="lena.name" :photo="null" size="xl" solid />
        </span>
        <h2 class="mt-md text-title text-ink">{{ lena.name }}</h2>
        <p class="mt-xxs text-subhead text-ink-muted" data-testid="mock.job">{{ lena.job }}</p>
        <p class="head-meta mt-xs flex flex-wrap items-center justify-center gap-x-xs figures text-meta text-ink-faint" data-testid="mock.meta">
          <span>{{ lena.age }}</span>
          <span aria-hidden="true">·</span>
          <span class="inline-flex items-center gap-xxs" :aria-label="`Geburtstag ${lena.birthday}`">
            <UiIcon name="cake" :size="13" aria-hidden="true" />{{ lena.birthday }}
          </span>
          <span aria-hidden="true">·</span>
          <span>{{ lena.city }}</span>
        </p>
        <p class="head-emojis mt-sm" aria-hidden="true">
          <span v-for="e in lena.emojis" :key="e">{{ e }}</span>
        </p>
        <p class="quote mt-sm px-md text-callout text-ink">{{ lena.bio }}</p>
      </header>

      <div class="flex flex-col gap-xl px-screen pb-(--size-cover-xl)">
        <dl class="facts">
          <dt class="eyebrow">Liest</dt><dd class="text-subhead text-ink">{{ labelOf(genreOptions, lena.genres) }} · Deutsch & Englisch</dd>
          <dt class="eyebrow">Trinkt</dt><dd class="text-subhead text-ink">{{ labelOf(drinkOptions, lena.drinks) }}</dd>
          <dt class="eyebrow">Hobbys</dt><dd class="text-subhead text-ink">{{ labelOf(hobbyOptions, lena.hobbies) }}</dd>
          <dt class="eyebrow">Dabei</dt><dd class="text-subhead text-ink">{{ lena.weekends.join(', ') }}</dd>
        </dl>

        <!-- Online: one row per platform she filled in, each a link out (connected members only). -->
        <section aria-labelledby="mock-online" data-testid="mock.online">
          <div class="flex h-(--size-touch) items-center">
            <h2 id="mock-online" class="eyebrow">Online</h2>
          </div>
          <UiRowGroup as="ul">
            <li v-for="(p, index) in shown" :key="p.key" class="link relative" :class="index > 0 && 'divided'">
              <a :href="p.url(links[p.key]) ?? '#'" target="_blank" rel="noopener noreferrer" class="flex min-h-(--size-row) items-center gap-ms px-inset">
                <span class="flex-1 text-body text-ink">{{ p.label }}</span>
                <span class="truncate text-subhead text-ink-muted">{{ display(p.key, links[p.key]) }}</span>
                <UiIcon name="arrow" :size="16" class="out shrink-0 text-ink-ghost" />
              </a>
            </li>
          </UiRowGroup>
        </section>

        <MockShelf label="Lieblingsbücher" :books="lena.favourites" :min="3" :max="10" readonly />
        <MockShelf label="Nicht meins" :books="lena.hate" :min="0" :max="10" faded readonly />
        <MockShelf label="SuB-Leichen" :books="lena.sub" :min="0" :max="10" readonly />
        <MockShelf label="Lieblings-Serien & Filme" :books="screens" :min="0" :max="10" kind="screen" readonly />
      </div>

      <!-- The pinned action area of the member sheet. -->
      <footer class="footer fixed inset-x-0 bottom-0 z-20 mx-auto max-w-(--size-max-content) px-screen pt-md">
        <UiButton block>Nachricht</UiButton>
      </footer>
    </main>
  </div>
</template>

<style scoped>
.stage {
  padding-top: calc(var(--bar-top) + var(--spacing-sm));
}
.head-meta {
  font-family: var(--font-mono);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.head-emojis {
  display: flex;
  gap: 0.35em;
  font-size: 24px;
  line-height: 1.2;
}
.quote {
  font-family: var(--font-serif);
  font-style: italic;
}
.facts {
  display: grid;
  grid-template-columns: 6rem minmax(0, 1fr);
  margin: 0;
  border-top: var(--stroke-hairline) solid var(--color-hairline-strong);
}
.facts dt,
.facts dd {
  margin: 0;
  padding-block: 11px;
  line-height: 20px;
  border-bottom: var(--stroke-hairline) solid var(--color-hairline);
}
.divided::before {
  position: absolute;
  top: 0;
  right: 0;
  left: var(--spacing-inset);
  height: var(--stroke-hairline);
  content: '';
  background: var(--color-hairline-strong);
}
.out {
  transform: rotate(-45deg);
}
.footer {
  padding-bottom: calc(var(--safe-area-bottom) + var(--spacing-md));
  background: var(--color-surface-sheet);
  border-top: var(--stroke-hairline) solid var(--color-hairline);
}
</style>
