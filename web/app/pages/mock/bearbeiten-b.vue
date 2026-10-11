<script setup lang="ts">
// Design round r4, variant B — „Karten“: the page reads like her profile, part by part, each part a
// raised card that shows what is in it the way the others see it. „Bearbeiten“ on a card opens it
// in place (the others stay as they are, one card open at a time); the card's own „Speichern“
// writes that part through the save queue and closes it, „Abbrechen“ puts it back.
import { drinkOptions, genreOptions, hobbyOptions, initialLinks, languageOptions, lena, platforms } from '~/mock/data'

definePageMeta({ layout: false })
useHead({ title: 'Profil bearbeiten · B' })

const route = useRoute()
type Card = 'ueber' | 'lesen' | 'lieblings' | 'nicht' | 'mehr' | 'links'
const open = ref<Card | null>((route.query.open as Card) ?? null)
const toast = ref<string | null>(null)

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
}
const labelOf = (options: { key: string; label: string }[], keys: string[]) =>
  keys.map((k) => options.find((o) => o.key === k)?.label ?? k).join(', ')
const languageLabel = computed(() => languageOptions.find((l) => l.value === language.value)?.label ?? '')

function save() {
  open.value = null
  toast.value = 'Gespeichert'
  setTimeout(() => (toast.value = null), 1600)
}
const scrolled = ref(false)
const onScroll = () => (scrolled.value = window.scrollY > 40)
onMounted(() => {
  window.addEventListener('scroll', onScroll, { passive: true })
  onScroll()
})
onBeforeUnmount(() => window.removeEventListener('scroll', onScroll))
const filledLinks = computed(() => platforms.filter((p) => links.value[p.key].trim() !== ''))
</script>

<template>
  <main class="safe-x mx-auto flex min-h-dvh w-full max-w-(--size-max-content) flex-col bg-surface">
    <div class="band pointer-events-none fixed inset-x-0 top-0 z-20" :class="scrolled && 'on'" aria-hidden="true" />
    <UiTopBar back-label="Zurück zum Profil" back-testid="mock.back" title="Profil bearbeiten" />

    <div class="flex flex-1 flex-col gap-md px-screen pt-md pb-xxl">
      <!-- Her head, as the others see it; the photo changes right here. -->
      <section class="flex flex-col items-center pb-md text-center">
        <button type="button" class="relative inline-flex rounded-pill shadow-cover" aria-label="Foto ändern">
          <MemberAvatar :member-id="lena.id" :name="name" :photo="null" size="xl" solid />
          <span class="absolute right-0 bottom-0 flex size-(--size-button-sm) items-center justify-center rounded-pill glass shadow-float text-ink">
            <UiIcon name="camera" :size="16" />
          </span>
        </button>
        <h1 class="mt-md text-title text-ink">{{ name }}</h1>
        <p class="mt-xxs text-subhead text-ink-muted">{{ job }} · {{ lena.city }}</p>
      </section>

      <!-- Über dich -->
      <article class="card" :class="open === 'ueber' && 'is-open'" data-testid="mock.card.ueber">
        <header class="card-head">
          <h2 class="book-title text-callout text-ink">Über dich</h2>
          <button v-if="open !== 'ueber'" type="button" class="edit" @click="open = 'ueber'">Bearbeiten</button>
        </header>
        <template v-if="open !== 'ueber'">
          <dl class="facts">
            <dt class="eyebrow">Name</dt><dd class="text-subhead text-ink">{{ name }}</dd>
            <dt class="eyebrow">Beruf</dt><dd class="text-subhead text-ink">{{ job || '–' }}</dd>
            <dt class="eyebrow">Geburtstag</dt><dd class="text-subhead text-ink">{{ lena.birthday }} · {{ lena.age }}</dd>
            <dt class="eyebrow">Wohnort</dt><dd class="text-subhead text-ink">{{ lena.city }}</dd>
          </dl>
          <p class="quote mt-ms text-callout text-ink">{{ bio }}</p>
        </template>
        <div v-else class="flex flex-col gap-lg pt-xs">
          <UiField id="b-name" v-model="name" label="Name" />
          <UiField id="b-job" v-model="job" label="Beruf" placeholder="z. B. Lehrerin, Hebamme, Studentin" hint="Freiwillig. Steht unter deinem Namen." maxlength="60" />
          <UiField id="b-birth" v-model="birth" type="date" label="Geburtstag" hint="Die anderen sehen dein Alter und deinen Geburtstag (12. März). Das Jahr sieht nur die Orga." />
          <div class="flex flex-col gap-xs">
            <span class="text-footnote text-ink-faint">Wohnort</span>
            <div class="flex min-h-(--size-touch) items-center gap-ms border-b-(length:--stroke-rule) border-hairline-strong pb-xs">
              <UiIcon name="check" :size="18" class="text-ink-muted" />
              <span class="flex-1 text-input text-ink">{{ lena.city }}</span>
              <button type="button" class="text-caption text-accent-ink">Ändern</button>
            </div>
          </div>
          <UiTextArea id="b-bio" v-model="bio" label="Über mich" hint="bis 300 Zeichen" />
          <footer class="card-foot">
            <UiButton tone="quiet" size="md" @click="open = null">Abbrechen</UiButton>
            <UiButton size="md" @click="save">Speichern</UiButton>
          </footer>
        </div>
      </article>

      <!-- Wochenenden & Genres -->
      <article class="card" :class="open === 'lesen' && 'is-open'">
        <header class="card-head">
          <h2 class="book-title text-callout text-ink">Wochenenden & Genres</h2>
          <button v-if="open !== 'lesen'" type="button" class="edit" @click="open = 'lesen'">Bearbeiten</button>
        </header>
        <dl v-if="open !== 'lesen'" class="facts">
          <dt class="eyebrow">Dabei</dt><dd class="text-subhead text-ink">{{ lena.weekends.join(', ') }}</dd>
          <dt class="eyebrow">Liest</dt><dd class="text-subhead text-ink">{{ labelOf(genreOptions, genres) }}</dd>
        </dl>
        <div v-else class="flex flex-col gap-lg pt-xs">
          <UiRowGroup as="ul">
            <UiRow v-for="w in lena.weekends" :key="w" icon="calendar" :label="w" role="listitem" />
            <UiRow as="button" icon="ticket" label="Einladungscode einlösen" chevron />
          </UiRowGroup>
          <div class="flex flex-wrap gap-sm">
            <UiPill v-for="g in genreOptions" :key="g.key" :pressed="genres.includes(g.key)" @click="toggle(genres, g.key, 3)">{{ g.label }}</UiPill>
          </div>
          <footer class="card-foot">
            <UiButton tone="quiet" size="md" @click="open = null">Abbrechen</UiButton>
            <UiButton size="md" @click="save">Speichern</UiButton>
          </footer>
        </div>
      </article>

      <!-- Lieblingsbücher -->
      <article class="card" :class="open === 'lieblings' && 'is-open'">
        <header class="card-head">
          <h2 class="book-title text-callout text-ink">Bücher</h2>
          <button v-if="open !== 'lieblings'" type="button" class="edit" @click="open = 'lieblings'">Bearbeiten</button>
        </header>
        <div class="flex flex-col gap-xs">
          <MockShelf label="Lieblingsbücher" :books="favourites" :min="3" :max="10" :readonly="open !== 'lieblings'" @remove="(i) => favourites.splice(i, 1)" />
          <MockShelf v-if="hate.length || open === 'lieblings'" label="Nicht meins" :books="hate" :min="0" :max="10" faded :readonly="open !== 'lieblings'" @remove="(i) => hate.splice(i, 1)" />
          <MockShelf v-if="sub.length || open === 'lieblings'" label="SuB-Leichen" :books="sub" :min="0" :max="10" :readonly="open !== 'lieblings'" @remove="(i) => sub.splice(i, 1)" />
        </div>
        <footer v-if="open === 'lieblings'" class="card-foot pt-md">
          <UiButton tone="quiet" size="md" @click="open = null">Abbrechen</UiButton>
          <UiButton size="md" @click="save">Speichern</UiButton>
        </footer>
      </article>

      <!-- Mehr über dich -->
      <article class="card" :class="open === 'mehr' && 'is-open'">
        <header class="card-head">
          <h2 class="book-title text-callout text-ink">Mehr über dich</h2>
          <button v-if="open !== 'mehr'" type="button" class="edit" @click="open = 'mehr'">Bearbeiten</button>
        </header>
        <template v-if="open !== 'mehr'">
          <MockShelf label="Lieblings-Serien & Filme" :books="screens" :min="0" :max="10" kind="screen" readonly />
          <dl class="facts mt-sm">
            <dt class="eyebrow">Sprache</dt><dd class="text-subhead text-ink">{{ languageLabel }}</dd>
            <dt class="eyebrow">Trinkt</dt><dd class="text-subhead text-ink">{{ labelOf(drinkOptions, drinks) }}</dd>
            <dt class="eyebrow">Hobbys</dt><dd class="text-subhead text-ink">{{ labelOf(hobbyOptions, hobbies) }}</dd>
            <dt class="eyebrow">Emojis</dt><dd class="text-subhead text-ink">{{ emojis }}</dd>
          </dl>
        </template>
        <div v-else class="flex flex-col gap-lg">
          <MockShelf label="Lieblings-Serien & Filme" :books="screens" :min="0" :max="10" kind="screen" @remove="(i) => screens.splice(i, 1)" />
          <div class="flex flex-col gap-sm">
            <span class="text-footnote text-ink-faint">Lesesprache</span>
            <div class="flex flex-wrap gap-sm" role="radiogroup">
              <UiPill v-for="l in languageOptions" :key="l.value" radio :pressed="language === l.value" @click="language = l.value">{{ l.label }}</UiPill>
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
          <UiField id="b-emojis" v-model="emojis" label="Top 3 Lieblings-Emojis" hint="Bis zu drei, mit der Emoji-Tastatur." />
          <footer class="card-foot">
            <UiButton tone="quiet" size="md" @click="open = null">Abbrechen</UiButton>
            <UiButton size="md" @click="save">Speichern</UiButton>
          </footer>
        </div>
      </article>

      <!-- Externe Links -->
      <article class="card" :class="open === 'links' && 'is-open'" data-testid="mock.card.links">
        <header class="card-head">
          <h2 class="book-title text-callout text-ink">Externe Links</h2>
          <button v-if="open !== 'links'" type="button" class="edit" @click="open = 'links'">Bearbeiten</button>
        </header>
        <template v-if="open !== 'links'">
          <dl class="facts">
            <template v-for="p in platforms" :key="p.key">
              <dt class="eyebrow">{{ p.label }}</dt>
              <dd class="text-subhead" :class="links[p.key] ? 'text-ink' : 'text-ink-faint'">{{ links[p.key] ? `@${links[p.key]}` : 'Noch leer' }}</dd>
            </template>
          </dl>
          <p class="mt-sm text-caption text-ink-faint">Sehen nur Mitglieder, mit denen du verbunden bist.</p>
        </template>
        <div v-else class="flex flex-col gap-md pt-xs">
          <MockLinks v-model="links" look="rows" />
          <p class="text-caption text-ink-faint">Sehen nur Mitglieder, mit denen du verbunden bist.</p>
          <footer class="card-foot">
            <UiButton tone="quiet" size="md" @click="open = null">Abbrechen</UiButton>
            <UiButton size="md" @click="save">Speichern</UiButton>
          </footer>
        </div>
      </article>
    </div>

    <Transition name="toast">
      <p v-if="toast" class="toast glass fixed inset-x-0 mx-auto w-fit rounded-pill px-md py-sm text-caption text-ink shadow-float" role="status">
        <UiIcon name="check" :size="14" bold class="mr-xs inline" />{{ toast }}
      </p>
    </Transition>
  </main>
</template>

<style scoped>
.band {
  height: calc(var(--bar-top) + var(--size-touch) + var(--spacing-xs));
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
.card {
  display: flex;
  flex-direction: column;
  padding: var(--spacing-xs) var(--spacing-inset) var(--spacing-inset);
  border-radius: var(--radius-lg);
  background: var(--color-surface-raised);
  box-shadow: var(--shadow-raised);
  outline: var(--stroke-hairline) solid var(--color-hairline);
  transition: box-shadow var(--duration-quick) var(--ease-standard);
}
.card.is-open {
  outline: var(--stroke-rule) solid var(--color-accent);
}
.card-head {
  display: flex;
  min-height: var(--size-touch);
  align-items: center;
  justify-content: space-between;
}
.edit {
  min-height: var(--size-touch);
  font-size: var(--text-caption);
  color: var(--color-accent-ink);
}
.card-foot {
  display: flex;
  justify-content: flex-end;
  gap: var(--spacing-sm);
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
  padding-block: 10px;
  line-height: 20px;
  border-bottom: var(--stroke-hairline) solid var(--color-hairline);
}
.facts dt {
  display: flex;
  align-items: center;
}
.quote {
  font-family: var(--font-serif);
  font-style: italic;
}
.toast {
  bottom: calc(var(--safe-area-bottom) + var(--spacing-xl));
  z-index: 40;
}
.toast-enter-active,
.toast-leave-active {
  transition: opacity var(--duration-quick) var(--ease-standard);
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
}
</style>
