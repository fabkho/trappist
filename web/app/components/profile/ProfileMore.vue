<script setup lang="ts">
import { drinkNames, hobbyNames, moreCopy as copy, READING_LANGUAGE_LABELS } from '~/copy/more'
import { hasHandles, instagramUrl, type Handles, type MoreAboutMe } from '~/data/more'

// "Mehr über dich" in a profile (SPEC.md §4.2), in two parts so `ProfileBody`
// can place them in the app's order: `reading` (SuB-Leichen, Top 3 Serien &
// Filme) right after the books, `rest` (Lesesprache and Emojis side by side,
// Drink der Wahl and Hobbys side by side, then Online) after "Über mich".
// Whatever she left empty is simply not there. The handles come only where
// the viewer may see them (herself, a connected member, the Orga); `own` adds
// the line who else sees them.
const props = withDefaults(
  defineProps<{
    more: MoreAboutMe
    handles?: Handles | null
    part: 'reading' | 'rest'
    own?: boolean
    layout?: 'kacheln' | 'offen'
  }>(),
  { handles: null, own: false, layout: 'kacheln' },
)

const drinks = computed(() => drinkNames(props.more))
const hobbies = computed(() => hobbyNames(props.more))
const language = computed(() => (props.more.readingLanguage ? READING_LANGUAGE_LABELS[props.more.readingLanguage] : null))
const firstPair = computed(() => !!language.value || props.more.emojis.length > 0)
const secondPair = computed(() => drinks.value.length > 0 || hobbies.value.length > 0)
const online = computed(() => hasHandles(props.handles))
const offen = computed(() => props.layout === 'offen')
const sectionClass = 'border-t-(length:--stroke-hairline) border-outline/50 py-md'
const AppTile = resolveComponent('AppTile')
const tag = computed(() => (offen.value ? 'section' : AppTile))
</script>

<template>
  <template v-if="part === 'reading'">
    <component :is="tag" v-if="more.subBooks.length" :class="offen ? sectionClass : ''" data-testid="profile.sub">
      <SectionLabel>{{ copy.sub }}</SectionLabel>
      <SparkleList class="mt-sm">
        <SparkleItem v-for="book in more.subBooks" :key="book.title">
          <span class="text-ink">{{ book.title }}</span>
          <span v-if="book.author" class="text-ink-muted"> — {{ book.author }}</span>
        </SparkleItem>
      </SparkleList>
    </component>

    <component :is="tag" v-if="more.screens.length" :class="offen ? sectionClass : ''" data-testid="profile.screens">
      <SectionLabel>{{ copy.screens }}</SectionLabel>
      <SparkleList class="mt-sm">
        <SparkleItem v-for="title in more.screens" :key="title" data-testid="profile.screen">{{ title }}</SparkleItem>
      </SparkleList>
    </component>
  </template>

  <template v-else>
    <div v-if="firstPair" :class="offen ? '' : ['grid gap-sm', language && more.emojis.length ? 'grid-cols-2' : 'grid-cols-1']">
      <component :is="tag" v-if="language" :class="offen ? sectionClass : ''" data-testid="profile.readingLanguage">
        <SectionLabel>{{ copy.readingLanguage }}</SectionLabel>
        <p class="mt-sm text-body text-ink">{{ language }}</p>
      </component>
      <component :is="tag" v-if="more.emojis.length" :class="offen ? sectionClass : ''" data-testid="profile.emojis">
        <SectionLabel>{{ copy.emojisShort }}</SectionLabel>
        <p class="mt-sm flex gap-sm text-heading" :aria-label="more.emojis.join(' ')">
          <span v-for="emoji in more.emojis" :key="emoji" data-testid="profile.emoji">{{ emoji }}</span>
        </p>
      </component>
    </div>

    <div v-if="secondPair" :class="offen ? '' : ['grid gap-sm', drinks.length && hobbies.length ? 'grid-cols-2' : 'grid-cols-1']">
      <component :is="tag" v-if="drinks.length" :class="offen ? sectionClass : ''" data-testid="profile.drinks">
        <SectionLabel>{{ copy.drinks }}</SectionLabel>
        <SparkleList class="mt-sm">
          <SparkleItem v-for="name in drinks" :key="name" compact data-testid="profile.drink">{{ name }}</SparkleItem>
        </SparkleList>
      </component>
      <component :is="tag" v-if="hobbies.length" :class="offen ? sectionClass : ''" data-testid="profile.hobbies">
        <SectionLabel>{{ copy.hobbies }}</SectionLabel>
        <SparkleList class="mt-sm">
          <SparkleItem v-for="name in hobbies" :key="name" compact data-testid="profile.hobby">{{ name }}</SparkleItem>
        </SparkleList>
      </component>
    </div>

    <component :is="tag" v-if="online && handles" :class="offen ? sectionClass : ''" data-testid="profile.online">
      <SectionLabel>{{ copy.online }}</SectionLabel>
      <dl class="mt-sm flex flex-col gap-sm">
        <div v-if="handles.instagram" class="flex flex-col">
          <dt class="text-caption text-ink-muted">{{ copy.instagram }}</dt>
          <dd class="flex min-h-(--size-touch) min-w-0 items-center">
            <a
              :href="instagramUrl(handles.instagram)"
              target="_blank"
              rel="noopener noreferrer"
              class="block min-w-0 truncate text-body font-medium text-accent underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent"
              :aria-label="copy.instagramLabel(handles.instagram)"
              data-testid="profile.instagram"
            >
              {{ copy.instagramLink(handles.instagram) }}
            </a>
          </dd>
        </div>
        <div v-if="handles.goodreads" class="flex flex-col">
          <dt class="text-caption text-ink-muted">{{ copy.goodreads }}</dt>
          <dd class="truncate text-body text-ink" data-testid="profile.goodreads">{{ handles.goodreads }}</dd>
        </div>
      </dl>
      <p v-if="own" class="mt-xs flex items-center gap-xs text-caption text-ink-faint" data-testid="profile.onlineNote">
        <ShellIcon name="lock" size="xs" aria-hidden="true" />
        {{ copy.onlineOwnNote }}
      </p>
    </component>
  </template>
</template>
