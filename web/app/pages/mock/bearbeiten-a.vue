<script setup lang="ts">
// Design round r4, variant A — „Ein Blatt“: every part of her profile on one page, every field
// open and editable in place, no subpages and no „Speichern“. A change is saved by itself (the
// save queue, per field: on leaving a text field or after a pause in typing; a choice, a book, the
// photo at once); the top bar says „Gespeichert“. Glass chips float under the bar and jump to the
// parts of the long page.
import { drinkOptions, genreOptions, hobbyOptions, initialLinks, languageOptions, lena } from '~/mock/data'

definePageMeta({ layout: false })
useHead({ title: 'Profil bearbeiten · A' })

const route = useRoute()
const name = ref(lena.name)
const job = ref(lena.job)
const birth = ref(lena.birthDate)
const bio = ref(lena.bio)
const emojis = ref(lena.emojis.join(''))
const genres = ref<string[]>([...lena.genres])
const drinks = ref<string[]>([...lena.drinks])
const hobbies = ref<string[]>([...lena.hobbies])
const language = ref(lena.language)
const favourites = ref([...lena.favourites])
const hate = ref([...lena.hate])
const sub = ref([...lena.sub])
const screens = ref(lena.screens.map((title) => ({ title, author: '', cover: null })))
const links = ref(initialLinks())

const toggle = (list: Ref<string[]>, key: string, max: number) => {
  list.value = list.value.includes(key) ? list.value.filter((k) => k !== key) : list.value.length < max ? [...list.value, key] : list.value
  saved()
}

// The top bar's quiet word: „Speichert …“ while a write is under way, then „Gespeichert“.
const status = ref<'idle' | 'saving' | 'saved' | 'offline'>((route.query.status as 'saved' | 'offline') ?? 'saved')
let timer: ReturnType<typeof setTimeout> | undefined
function saved() {
  status.value = 'saving'
  clearTimeout(timer)
  timer = setTimeout(() => (status.value = 'saved'), 700)
}

const parts = [
  { id: 'foto', label: 'Foto' },
  { id: 'ueber', label: 'Über dich' },
  { id: 'lesen', label: 'Lesen' },
  { id: 'buecher', label: 'Bücher' },
  { id: 'mehr', label: 'Mehr' },
  { id: 'links', label: 'Links' },
]
const current = ref('foto')
function jump(id: string) {
  current.value = id
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}
// The chip of the part in view follows the scroll.
const scrolled = ref(false)
function follow() {
  scrolled.value = window.scrollY > 60
  const line = window.innerHeight * 0.35
  let id = parts[0]!.id
  for (const part of parts) {
    const el = document.getElementById(part.id)
    if (el && el.getBoundingClientRect().top < line) id = part.id
  }
  current.value = id
}
onMounted(() => window.addEventListener('scroll', follow, { passive: true }))
onBeforeUnmount(() => window.removeEventListener('scroll', follow))
const nameEmpty = computed(() => name.value.trim() === '')
</script>

<template>
  <main class="safe-x mx-auto flex min-h-dvh w-full max-w-(--size-max-content) flex-col bg-surface">
    <UiTopBar back-label="Zurück zum Profil" back-testid="mock.back">
      <template #trailing>
        <span
          class="glass flex h-(--size-button-sm) items-center gap-xs rounded-pill px-ms shadow-float figures text-meta text-ink-muted"
          role="status"
          data-testid="mock.status"
        >
          <template v-if="status === 'saving'">Speichert …</template>
          <template v-else-if="status === 'offline'"><UiIcon name="offline" :size="14" />Später gespeichert</template>
          <template v-else><UiIcon name="check" :size="14" bold />Gespeichert</template>
        </span>
      </template>
    </UiTopBar>

    <div class="flex flex-1 flex-col px-screen pb-xxl">
      <header class="pt-bar">
        <h1 class="text-large-title">Profil bearbeiten</h1>
        <p class="mt-xs text-caption text-ink-faint">Änderungen werden sofort gespeichert.</p>
      </header>

      <!-- The jump chips: stick under the bar while the long page scrolls. -->
      <!-- Once the large title has gone, a veil over the blurred page carries the bar and the chips. -->
      <div class="band pointer-events-none fixed inset-x-0 top-0 z-10" :class="scrolled && 'on'" aria-hidden="true" />
      <nav class="jump pointer-events-none sticky z-20 -mx-screen mt-md" aria-label="Teile deines Profils">
        <div class="scrollbar-none flex gap-sm overflow-x-auto px-screen py-xs">
          <button
            v-for="part in parts"
            :key="part.id"
            type="button"
            class="pointer-events-auto shrink-0 rounded-pill"
            :aria-current="current === part.id ? 'true' : undefined"
            @click="jump(part.id)"
          >
            <span class="chip glass edge" :class="current === part.id && 'chosen'">{{ part.label }}</span>
          </button>
        </div>
      </nav>

      <!-- Foto -->
      <section id="foto" class="part flex flex-col items-center gap-ms pt-lg">
        <span class="inline-flex rounded-pill shadow-cover">
          <MemberAvatar :member-id="lena.id" :name="name" :photo="null" size="xl" solid />
        </span>
        <div class="flex gap-sm">
          <UiButton tone="secondary" size="sm">Foto wählen</UiButton>
        </div>
      </section>

      <!-- Über dich -->
      <section id="ueber" class="part flex flex-col gap-lg pt-xl">
        <h2 class="part-title text-title">Über dich</h2>
        <UiField id="a-name" v-model="name" label="Name" :error="nameEmpty ? 'Bitte gib deinen Namen ein. Bis dahin bleibt „Lena Sommer“.' : null" @blur="saved" />
        <UiField id="a-job" v-model="job" label="Beruf" placeholder="z. B. Lehrerin, Hebamme, Studentin" hint="Freiwillig. Steht unter deinem Namen." maxlength="60" @blur="saved" />
        <UiField
          id="a-birth"
          v-model="birth"
          type="date"
          label="Geburtstag"
          hint="Die anderen sehen dein Alter und deinen Geburtstag (12. März). Das Jahr sieht nur die Orga."
          @change="saved"
        />
        <div class="flex flex-col gap-xs">
          <span class="text-footnote text-ink-faint">Wohnort</span>
          <div class="flex min-h-(--size-touch) items-center gap-ms border-b-(length:--stroke-rule) border-hairline-strong pb-xs">
            <UiIcon name="check" :size="18" class="text-ink-muted" />
            <span class="flex-1 text-input text-ink">{{ lena.city }}</span>
            <button type="button" class="text-caption text-accent-ink">Ändern</button>
          </div>
        </div>
        <UiTextArea id="a-bio" v-model="bio" label="Über mich" hint="bis 300 Zeichen" @blur="saved" />
      </section>

      <!-- Lesen: Wochenenden und Genres -->
      <section id="lesen" class="part flex flex-col gap-lg pt-xl">
        <h2 class="part-title text-title">Wochenenden & Genres</h2>
        <div class="flex flex-col gap-sm">
          <span class="text-footnote text-ink-faint">Deine Wochenenden</span>
          <UiRowGroup as="ul">
            <UiRow v-for="w in lena.weekends" :key="w" icon="calendar" :label="w" role="listitem" />
            <UiRow as="button" icon="ticket" label="Einladungscode einlösen" chevron />
          </UiRowGroup>
        </div>
        <div class="flex flex-col gap-sm">
          <span class="text-footnote text-ink-faint">Lieblingsgenres · bis zu drei</span>
          <div class="flex flex-wrap gap-sm">
            <UiPill v-for="g in genreOptions" :key="g.key" :pressed="genres.includes(g.key)" @click="toggle(genres, g.key, 3)">{{ g.label }}</UiPill>
          </div>
        </div>
      </section>

      <!-- Bücher -->
      <section id="buecher" class="part flex flex-col gap-md pt-xl">
        <h2 class="part-title text-title">Bücher</h2>
        <MockShelf label-look="field" label="Lieblingsbücher" hint="Mindestens drei, höchstens zehn." :books="favourites" :min="3" :max="10" @remove="(i) => { favourites.splice(i, 1); saved() }" />
        <MockShelf label-look="field" label="Nicht meins" :books="hate" :min="0" :max="10" faded @remove="(i) => { hate.splice(i, 1); saved() }" />
        <MockShelf label-look="field" label="SuB-Leichen" hint="Bücher, die zu lange ungelesen rumliegen." :books="sub" :min="0" :max="10" @remove="(i) => { sub.splice(i, 1); saved() }" />
      </section>

      <!-- Mehr über dich -->
      <section id="mehr" class="part flex flex-col gap-lg pt-xl">
        <h2 class="part-title text-title">Mehr über dich</h2>
        <MockShelf label-look="field" label="Lieblings-Serien & Filme" :books="screens" :min="0" :max="10" kind="screen" @remove="(i) => { screens.splice(i, 1); saved() }" />
        <div class="flex flex-col gap-sm">
          <span class="text-footnote text-ink-faint">Lesesprache</span>
          <div class="flex flex-wrap gap-sm" role="radiogroup" aria-label="Lesesprache">
            <UiPill v-for="l in languageOptions" :key="l.value" radio :pressed="language === l.value" @click="language = l.value; saved()">{{ l.label }}</UiPill>
          </div>
        </div>
        <div class="flex flex-col gap-sm">
          <span class="text-footnote text-ink-faint">Drink der Wahl · bis zu drei</span>
          <div class="flex flex-wrap gap-sm">
            <UiPill v-for="d in drinkOptions" :key="d.key" :pressed="drinks.includes(d.key)" @click="toggle(drinks, d.key, 3)">{{ d.label }}</UiPill>
          </div>
        </div>
        <div class="flex flex-col gap-sm">
          <span class="text-footnote text-ink-faint">Hobbys · bis zu fünf</span>
          <div class="flex flex-wrap gap-sm">
            <UiPill v-for="h in hobbyOptions" :key="h.key" :pressed="hobbies.includes(h.key)" @click="toggle(hobbies, h.key, 5)">{{ h.label }}</UiPill>
          </div>
        </div>
        <UiField id="a-emojis" v-model="emojis" label="Top 3 Lieblings-Emojis" hint="Bis zu drei, mit der Emoji-Tastatur." @blur="saved" />
      </section>

      <!-- Externe Links -->
      <section id="links" class="part flex flex-col gap-lg pt-xl">
        <div class="flex flex-col gap-xs">
          <h2 class="part-title text-title">Externe Links</h2>
          <p class="text-caption text-ink-faint">Sehen nur Mitglieder, mit denen du verbunden bist.</p>
        </div>
        <MockLinks v-model="links" look="fields" @saved="saved" />
      </section>
    </div>
  </main>
</template>

<style scoped>
.jump {
  top: calc(var(--bar-top) + var(--size-touch) + var(--spacing-xs));
}
/* The map's filter chips (MapFilter.vue): glass pills, the chosen one with the strong fill. */
.chip {
  display: inline-flex;
  height: var(--size-button-md);
  align-items: center;
  padding-inline: var(--spacing-md);
  border-radius: var(--radius-pill);
  font-size: var(--text-subhead);
  color: var(--color-ink-muted);
  white-space: nowrap;
}
.chip.chosen {
  background-image: linear-gradient(var(--color-fill-strong), var(--color-fill-strong));
  color: var(--color-ink);
}
.band {
  height: calc(var(--bar-top) + var(--size-touch) + var(--spacing-xs) + var(--size-button-md) + var(--spacing-sm) * 2);
  opacity: 0;
  background: var(--color-veil);
  -webkit-backdrop-filter: blur(var(--blur-chrome));
  backdrop-filter: blur(var(--blur-chrome));
  border-bottom: var(--stroke-hairline) solid var(--color-hairline);
  transition: opacity var(--duration-quick) var(--ease-standard);
}
.band.on {
  opacity: 1;
}
.part-title {
  padding-top: var(--spacing-lg);
  border-top: var(--stroke-hairline) solid var(--color-hairline-strong);
}
.part {
  scroll-margin-top: calc(var(--bar-top) + var(--size-touch) + var(--size-touch) + var(--spacing-md));
}
</style>
