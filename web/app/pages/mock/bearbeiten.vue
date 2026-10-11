<script setup lang="ts">
// Design round r4, the owner's direction: „Profil bearbeiten“ as Libellus' Profile → Account —
// one page of settings groups (eyebrow over an inset UiRowGroup), every field its own labelled row
// with its icon, its value at the end and a chevron. A row opens a small sheet with just that field
// (Libellus' Name sheet, Book links sheet): its action „Sichern“ at the top right writes through the
// save queue and closes it. What fits in the row is changed in the row and saved at once: the
// birthday (Libellus' DateRow: the native picker laid over the row), the reading language
// (Libellus' compact segmented, as its Glass setting).
import type { MockBook } from '~/mock/data'
import { drinkOptions, genreOptions, hobbyOptions, initialLinks, lena, platforms, suggestionsFor, type Platform } from '~/mock/data'

definePageMeta({ layout: false })
useHead({ title: 'Profil bearbeiten' })

const route = useRoute()
const name = ref(lena.name)
const job = ref(lena.job)
const birth = ref(lena.birthDate)
const bio = ref(lena.bio)
const emojis = ref(lena.emojis.join(''))
const genres = ref<string[]>([...lena.genres])
const drinks = ref<string[]>([...lena.drinks])
const hobbies = ref<string[]>([...lena.hobbies])
const language = ref<'deutsch' | 'englisch' | 'beides'>('beides')
const shelves = reactive<Record<'top' | 'hate' | 'sub' | 'screens', MockBook[]>>({
  top: [...lena.favourites],
  hate: [...lena.hate],
  sub: [...lena.sub],
  screens: lena.screens.map((title) => ({ title, author: '', cover: null })),
})
const links = ref(initialLinks())

const months = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']
const birthText = computed(() => {
  const [y, m, d] = birth.value.split('-').map(Number)
  return y ? `${d}. ${months[m! - 1]} ${y}` : ''
})
const labelOf = (options: { key: string; label: string }[], keys: string[]) =>
  keys.map((k) => options.find((o) => o.key === k)?.label ?? k).join(', ')
const languageOptions = [
  { value: 'deutsch' as const, label: 'DE' },
  { value: 'englisch' as const, label: 'EN' },
  { value: 'beides' as const, label: 'Beides' },
]

// ---- the one sheet, filled by the row that opened it
type ShelfKey = 'top' | 'hate' | 'sub' | 'screens'
type Editing =
  | { kind: 'text'; key: 'name' | 'job' | 'emojis'; title: string; label: string; hint?: string; placeholder?: string }
  | { kind: 'bio' }
  | { kind: 'city' }
  | { kind: 'pills'; key: 'genres' | 'drinks' | 'hobbies'; title: string; hint: string; max: number }
  | { kind: 'shelf'; key: ShelfKey; title: string; hint: string; min: number }
  | { kind: 'link'; key: Platform }

const texts = { name, job, emojis }
const pills = { genres, drinks, hobbies }
const pillOptions = { genres: genreOptions, drinks: drinkOptions, hobbies: hobbyOptions }

const editing = ref<Editing | null>(null)
const draft = ref('')
const draftList = ref<string[]>([])
const sheetOpen = computed({
  get: () => editing.value !== null,
  set: (open: boolean) => {
    if (!open) editing.value = null
  },
})
const sheetTitle = computed(() => {
  const e = editing.value
  if (!e) return ''
  if (e.kind === 'bio') return 'Über mich'
  if (e.kind === 'city') return 'Wohnort'
  if (e.kind === 'link') return platforms.find((p) => p.key === e.key)!.label
  return e.title
})

function edit(e: Editing) {
  if (e.kind === 'text') draft.value = texts[e.key].value
  if (e.kind === 'bio') draft.value = bio.value
  if (e.kind === 'link') draft.value = links.value[e.key]
  if (e.kind === 'pills') draftList.value = [...pills[e.key].value]
  editing.value = e
}
function save() {
  const e = editing.value
  if (!e) return
  if (e.kind === 'text') texts[e.key].value = draft.value
  if (e.kind === 'bio') bio.value = draft.value
  if (e.kind === 'link') links.value = { ...links.value, [e.key]: draft.value.trim().replace(/^@/, '') }
  if (e.kind === 'pills') pills[e.key].value = draftList.value
  editing.value = null
}
function togglePill(key: string, max: number) {
  const list = draftList.value
  draftList.value = list.includes(key) ? list.filter((k) => k !== key) : list.length < max ? [...list, key] : list
}

// Externe Links: the chip under an empty platform's field, from a name she gave elsewhere.
const chips = computed(() => {
  const e = editing.value
  if (e?.kind !== 'link' || draft.value.trim() !== '') return []
  return suggestionsFor({ ...links.value, [e.key]: '' }, e.key)
})

const shelfRows: { key: ShelfKey; icon: 'heart' | 'slash' | 'stack' | 'eye'; label: string; hint: string; min: number }[] = [
  { key: 'top', icon: 'heart', label: 'Lieblingsbücher', hint: 'Mindestens drei, höchstens zehn.', min: 3 },
  { key: 'hate', icon: 'slash', label: 'Nicht meins', hint: 'Bis zu zehn. Darf auch leer bleiben.', min: 0 },
  { key: 'sub', icon: 'stack', label: 'SuB-Leichen', hint: 'Bücher, die zu lange ungelesen rumliegen. Bis zu zehn.', min: 0 },
]

// For the shots: ?sheet=job | bio | genres | top | link-tiktok opens that row's sheet.
onMounted(() => {
  const s = route.query.sheet as string | undefined
  if (s === 'job') edit({ kind: 'text', key: 'job', title: 'Beruf', label: 'Beruf', hint: 'Freiwillig, bis 60 Zeichen. Steht unter deinem Namen.', placeholder: 'z. B. Lehrerin, Hebamme, Studentin' })
  if (s === 'bio') edit({ kind: 'bio' })
  if (s === 'genres') edit({ kind: 'pills', key: 'genres', title: 'Lieblingsgenres', hint: 'Bis zu drei.', max: 3 })
  if (s === 'top') edit({ kind: 'shelf', key: 'top', title: 'Lieblingsbücher', hint: 'Mindestens drei, höchstens zehn.', min: 3 })
  if (s?.startsWith('link-')) edit({ kind: 'link', key: s.slice(5) as Platform })
})
</script>

<template>
  <main class="safe-x mx-auto flex min-h-dvh w-full max-w-(--size-max-content) flex-col bg-surface">
    <UiTopBar back-label="Zurück zum Profil" back-testid="mock.back" />

    <!-- The hero, Libellus' Profile: her face in a ring (a tap changes the photo), her name, one mono line. -->
    <section class="flex flex-col items-center px-xl pt-sm text-center">
      <button type="button" class="inline-flex rounded-pill shadow-cover" aria-label="Foto ändern">
        <MemberAvatar :member-id="lena.id" :name="name" :photo="null" size="xl" solid />
      </button>
      <h1 class="mt-md max-w-full truncate text-title">{{ name }}</h1>
      <p class="mt-xs text-body text-ink-muted">{{ job }}</p>
      <p class="eyebrow mt-sm">Profil bearbeiten</p>
    </section>

    <div class="flex flex-col gap-xl px-screen pt-xl pb-xxl">
      <!-- Über dich -->
      <section class="flex flex-col gap-sm" data-testid="mock.group.about">
        <h2 class="eyebrow">Über dich</h2>
        <UiRowGroup>
          <UiRow as="button" icon="camera" label="Foto" chevron>
            <span class="text-ink-faint">Initialen</span>
          </UiRow>
          <UiRow as="button" icon="pencil" label="Name" chevron @click="edit({ kind: 'text', key: 'name', title: 'Name', label: 'Name', placeholder: 'Vor- und Nachname' })">
            <span class="text-ink-muted">{{ name }}</span>
          </UiRow>
          <UiRow as="button" icon="person" label="Beruf" chevron data-testid="mock.row.job" @click="edit({ kind: 'text', key: 'job', title: 'Beruf', label: 'Beruf', hint: 'Freiwillig, bis 60 Zeichen. Steht unter deinem Namen.', placeholder: 'z. B. Lehrerin, Hebamme, Studentin' })">
            <span :class="job ? 'text-ink-muted' : 'text-ink-faint'">{{ job || 'Noch leer' }}</span>
          </UiRow>
          <!-- Libellus' DateRow: the row is what shows, the native date picker what is tapped. -->
          <UiRow icon="cake" label="Geburtstag" chevron class="active:bg-fill-strong">
            <span class="figures text-caption text-ink-muted">{{ birthText }}</span>
            <input v-model="birth" type="date" class="picker" aria-label="Geburtstag" />
          </UiRow>
          <UiRow as="button" icon="map" label="Wohnort" chevron @click="edit({ kind: 'city' })">
            <span class="text-ink-muted">{{ lena.city }}</span>
          </UiRow>
          <UiRow as="button" icon="quote" label="Über mich" chevron @click="edit({ kind: 'bio' })">
            <span class="quote truncate text-ink-muted">{{ bio }}</span>
          </UiRow>
        </UiRowGroup>
        <p class="px-inset text-footnote text-ink-faint">Die anderen sehen dein Alter und deinen Geburtstag (12.&nbsp;März), das Jahr nur die Orga.</p>
      </section>

      <!-- Lesen -->
      <section class="flex flex-col gap-sm">
        <h2 class="eyebrow">Lesen</h2>
        <UiRowGroup>
          <UiRow as="button" icon="calendar" label="Wochenenden" chevron>
            <span class="figures text-ink-muted">{{ lena.weekends.length }}</span>
          </UiRow>
          <UiRow as="button" icon="ticket" label="Einladungscode einlösen" chevron />
          <UiRow as="button" icon="star" label="Lieblingsgenres" chevron @click="edit({ kind: 'pills', key: 'genres', title: 'Lieblingsgenres', hint: 'Bis zu drei.', max: 3 })">
            <span class="truncate text-ink-muted">{{ labelOf(genreOptions, genres) }}</span>
          </UiRow>
          <UiRow icon="translate" label="Lesesprache">
            <template #trailing>
              <UiSegmented v-model="language" compact :options="languageOptions" label="Lesesprache" testid="mock.language" />
            </template>
          </UiRow>
        </UiRowGroup>
      </section>

      <!-- Bücher -->
      <section class="flex flex-col gap-sm" data-testid="mock.group.books">
        <h2 class="eyebrow">Bücher</h2>
        <UiRowGroup>
          <UiRow
            v-for="row in shelfRows"
            :key="row.key"
            as="button"
            :icon="row.icon"
            :label="row.label"
            chevron
            @click="edit({ kind: 'shelf', key: row.key, title: row.label, hint: row.hint, min: row.min })"
          >
            <span v-if="shelves[row.key].length" class="flex shrink-0 items-center gap-xxs" aria-hidden="true">
              <UiCover v-for="book in shelves[row.key].slice(0, 3)" :key="book.title" :title="book.title" :authors="[book.author]" :src="book.cover" size="xs" decorative />
            </span>
            <span class="figures text-caption" :class="shelves[row.key].length ? 'text-ink-muted' : 'text-ink-faint'">{{ shelves[row.key].length || 'Noch leer' }}</span>
          </UiRow>
        </UiRowGroup>
      </section>

      <!-- Mehr über dich -->
      <section class="flex flex-col gap-sm">
        <h2 class="eyebrow">Mehr über dich</h2>
        <UiRowGroup>
          <UiRow as="button" icon="eye" label="Serien & Filme" chevron @click="edit({ kind: 'shelf', key: 'screens', title: 'Lieblings-Serien & Filme', hint: 'Mindestens drei, höchstens zehn.', min: 3 })">
            <span class="flex shrink-0 items-center gap-xxs" aria-hidden="true">
              <UiCover v-for="s in shelves.screens.slice(0, 3)" :key="s.title" :title="s.title" kind="screen" size="xs" decorative />
            </span>
            <span class="figures text-caption text-ink-muted">{{ shelves.screens.length }}</span>
          </UiRow>
          <UiRow as="button" icon="drop" label="Drink der Wahl" chevron @click="edit({ kind: 'pills', key: 'drinks', title: 'Drink der Wahl', hint: 'Bis zu drei.', max: 3 })">
            <span class="truncate text-ink-muted">{{ labelOf(drinkOptions, drinks) }}</span>
          </UiRow>
          <UiRow as="button" icon="sun" label="Hobbys" chevron @click="edit({ kind: 'pills', key: 'hobbies', title: 'Hobbys', hint: 'Bis zu fünf.', max: 5 })">
            <span class="truncate text-ink-muted">{{ labelOf(hobbyOptions, hobbies) }}</span>
          </UiRow>
          <UiRow as="button" icon="heart" label="Lieblings-Emojis" chevron @click="edit({ kind: 'text', key: 'emojis', title: 'Lieblings-Emojis', label: 'Bis zu drei Emojis', hint: 'Mit der Emoji-Tastatur.' })">
            <span class="text-callout">{{ emojis }}</span>
          </UiRow>
        </UiRowGroup>
      </section>

      <!-- Externe Links: one row per platform. -->
      <section class="flex flex-col gap-sm" data-testid="mock.group.links">
        <h2 class="eyebrow">Externe Links</h2>
        <UiRowGroup>
          <UiRow
            v-for="p in platforms"
            :key="p.key"
            as="button"
            icon="globe"
            :label="p.label"
            chevron
            :data-testid="`mock.row.${p.key}`"
            @click="edit({ kind: 'link', key: p.key })"
          >
            <span :class="links[p.key] ? 'text-ink-muted' : 'text-ink-faint'">{{ links[p.key] ? `@${links[p.key]}` : 'Noch leer' }}</span>
          </UiRow>
        </UiRowGroup>
        <p class="px-inset text-footnote text-ink-faint">Sehen nur Mitglieder, mit denen du verbunden bist.</p>
      </section>
    </div>

    <!-- The one sheet: just the field of the row that opened it; „Sichern“ writes and closes. -->
    <UiSheet v-model:open="sheetOpen" :title="sheetTitle" testid="mock.sheet" action="Sichern" @action="save">
      <form novalidate class="flex flex-col gap-md pt-xs pb-lg" @submit.prevent="save">
        <template v-if="editing?.kind === 'text'">
          <UiField id="mock-sheet-text" v-model="draft" :label="editing.label" :hint="editing.hint" :placeholder="editing.placeholder" maxlength="60" autofocus />
        </template>
        <template v-else-if="editing?.kind === 'bio'">
          <UiTextArea id="mock-sheet-bio" v-model="draft" label="Ein paar Sätze, die die anderen über dich lesen" hint="bis 300" />
        </template>
        <template v-else-if="editing?.kind === 'city'">
          <UiField id="mock-sheet-city" :model-value="lena.city" label="Stadt oder Ort suchen" hint="Wir speichern nur den Ort und setzen deinen Punkt auf der Karte ein Stück daneben." />
        </template>
        <template v-else-if="editing?.kind === 'pills'">
          <p class="text-footnote text-ink-faint">{{ editing.hint }}</p>
          <div class="flex flex-wrap gap-sm">
            <UiPill
              v-for="o in pillOptions[editing.key]"
              :key="o.key"
              :pressed="draftList.includes(o.key)"
              @click="togglePill(o.key, (editing as { max: number }).max)"
            >
              {{ o.label }}
            </UiPill>
          </div>
        </template>
        <template v-else-if="editing?.kind === 'shelf'">
          <MockShelf
            :label="'Auf deinem Profil, in dieser Reihenfolge'"
            label-look="field"
            :hint="editing.hint"
            :books="shelves[editing.key]"
            :min="editing.min"
            :max="10"
            :kind="editing.key === 'screens' ? 'screen' : 'book'"
            :faded="editing.key === 'hate'"
            @remove="(i) => shelves[(editing as { key: ShelfKey }).key].splice(i, 1)"
          />
          <p class="text-footnote text-ink-faint">„+“ öffnet die Buchsuche. Ein Buch hält man gedrückt, um es zu verschieben.</p>
        </template>
        <template v-else-if="editing?.kind === 'link'">
          <UiField
            id="mock-sheet-link"
            v-model="draft"
            :label="editing.key === 'goodreads' ? 'Link zu deinem Profil' : 'Dein Name dort'"
            :hint="platforms.find((p) => p.key === (editing as { key: Platform }).key)?.hint"
            :placeholder="platforms.find((p) => p.key === (editing as { key: Platform }).key)?.placeholder"
            autocapitalize="off"
            autocomplete="off"
            spellcheck="false"
            data-testid="mock.sheet.link"
          />
          <div v-if="chips.length" class="flex flex-wrap gap-sm">
            <button
              v-for="c in chips"
              :key="c"
              type="button"
              class="chip inline-flex h-(--size-button-sm) items-center gap-xs rounded-pill bg-fill px-ms text-caption text-ink"
              data-testid="mock.chip"
              @pointerdown.prevent
              @click="draft = c"
            >
              <UiIcon name="copy" :size="15" class="text-ink-faint" />@{{ c }} übernehmen
            </button>
          </div>
        </template>
      </form>
    </UiSheet>
  </main>
</template>

<style scoped>
/* Libellus' DateRow: over the whole row, invisible. */
.picker {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  appearance: none;
}
.quote {
  max-width: 11rem;
  font-family: var(--font-serif);
  font-style: italic;
}
.chip:active {
  transform: scale(0.97);
}
</style>
