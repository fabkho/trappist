<script setup lang="ts">
import { birthdayLabel } from '~/copy/birthday'

// The head of a profile, for Mein Profil and the member sheet alike (layout C, the owner's
// option 4 of layout-sketches/c-profil): centred, her face in a ring, her name, one mono line
// (age · birthday · town), her emojis large and her own words in the serif italic. Nothing below repeats
// them (ProfileBody). The slot sits under the name: the host's label, or "Für Mitglieder
// ausgeblendet" on an admin's own profile.
const props = defineProps<{
  memberId: string
  name: string | null
  photo: string | null
  /** Her Beruf, a muted line under her name. */
  job?: string | null
  /** The mono line: `34 · 🎂 12. MÄRZ · FREIBURG`; whatever is missing is left out. */
  age?: number | null
  /** Day and month, `MM-DD`: never the year. */
  birthday?: string | null
  city?: string | null
  emojis: string[]
  about: string | null
  heading?: 'h1' | 'h2'
  /** The prefix of the name's and meta line's test ids (`profile`, `member`). */
  testid: string
}>()

const parts = computed(() =>
  [
    props.age != null ? { key: 'age', text: String(props.age) } : null,
    birthdayLabel(props.birthday) ? { key: 'birthday', text: birthdayLabel(props.birthday)! } : null,
    props.city ? { key: 'city', text: props.city } : null,
  ].filter((part) => part !== null),
)
</script>

<template>
  <div class="flex flex-col items-center text-center">
    <!-- Her face, lifted like a cover; the ring carries her name for assistive tech. -->
    <span class="inline-flex rounded-pill shadow-cover" role="img" :aria-label="name ?? undefined">
      <MemberAvatar
        :member-id="memberId"
        :name="name"
        :photo="photo"
        size="xl"
        solid
        :data-testid="photo ? 'profile.photo' : 'profile.initials'"
      />
    </span>
    <component :is="heading ?? 'h2'" class="mt-md max-w-full text-title break-words text-ink" :data-testid="`${testid}.name`">
      {{ name }}
    </component>
    <p v-if="job" class="mt-xxs max-w-full text-subhead break-words text-ink-muted" :data-testid="`${testid}.job`">{{ job }}</p>
    <slot />
    <p
      v-if="parts.length"
      class="head-meta mt-xs flex flex-wrap items-center justify-center gap-x-xs figures text-meta text-ink-faint"
      :data-testid="`${testid}.meta`"
    >
      <template v-for="(part, index) in parts" :key="part.key">
        <span v-if="index" aria-hidden="true">·</span>
        <span v-if="part.key === 'birthday'" class="inline-flex items-center gap-xxs" :aria-label="`Geburtstag ${part.text}`" :data-testid="`${testid}.birthday`">
          <UiIcon name="cake" :size="13" aria-hidden="true" />{{ part.text }}
        </span>
        <span v-else>{{ part.text }}</span>
      </template>
    </p>
    <p v-if="emojis.length" class="head-emojis mt-sm" :aria-label="emojis.join(' ')" data-testid="profile.emojis">
      <span v-for="emoji in emojis" :key="emoji" aria-hidden="true" data-testid="profile.emoji">{{ emoji }}</span>
    </p>
    <p v-if="about" class="head-quote mt-sm px-md text-callout text-ink" data-testid="profile.about">{{ about }}</p>
  </div>
</template>

<style scoped>
.head-meta {
  font-family: var(--font-mono);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.head-emojis {
  display: flex;
  gap: 0.35em;
  margin-bottom: 0;
  font-size: 24px;
  line-height: 1.2;
}
.head-quote {
  font-family: var(--font-serif);
  font-style: italic;
  margin-bottom: 0;
  text-wrap: balance;
}
</style>
