<script setup lang="ts">
// The head of a profile, for Mein Profil and the member sheet alike (layout C, the owner's
// option 4 of layout-sketches/c-profil): centred, her face in a ring, her name, one mono line
// (age · town), her emojis large and her own words in the serif italic. Nothing below repeats
// them (ProfileBody). The slot sits under the name: the host's label, or "Für Mitglieder
// ausgeblendet" on an admin's own profile.
defineProps<{
  memberId: string
  name: string | null
  photo: string | null
  /** "34 · Freiburg im Breisgau", or null while there is nothing to say. */
  meta: string | null
  emojis: string[]
  about: string | null
  heading?: 'h1' | 'h2'
  /** The prefix of the name's and meta line's test ids (`profile`, `member`). */
  testid: string
}>()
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
    <slot />
    <p v-if="meta" class="head-meta mt-xs figures text-meta text-ink-faint" :data-testid="`${testid}.meta`">{{ meta }}</p>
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
