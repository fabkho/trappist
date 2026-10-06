<script setup lang="ts">
import CAvatar from '../ui/CAvatar.vue'

// The head of a profile in layout C, for "Mein Profil" and the member sheet alike (the owner's
// option 4 of layout-sketches/c-profil): centred, her face in a ring, her name, one mono line
// (age · town), her emojis large and her own words in the serif italic. Nothing below repeats
// them. The slot sits under the name, for the host badge or "Profil verborgen".
defineProps<{
  memberId: string
  name: string | null
  photo: string | null
  meta: string | null
  emojis: string[]
  about: string | null
  heading?: 'h1' | 'h2'
  testid: string
}>()
</script>

<template>
  <div class="flex flex-col items-center text-center">
    <CAvatar :member-id="memberId" :name="name" :photo="photo" size="xl" class="shadow-cover" />
    <component :is="heading ?? 'h2'" class="mt-md max-w-full truncate text-title" :data-testid="`${testid}.name`">
      {{ name }}
    </component>
    <slot />
    <p v-if="meta" class="meta mt-xs text-meta text-ink-faint" :data-testid="`${testid}.meta`">{{ meta }}</p>
    <p v-if="emojis.length" class="emojis mt-sm" :aria-label="emojis.join(' ')" data-testid="profile.emojis">
      <span v-for="emoji in emojis" :key="emoji" aria-hidden="true">{{ emoji }}</span>
    </p>
    <p v-if="about" class="quote mt-sm px-md text-callout text-ink" data-testid="profile.about">{{ about }}</p>
  </div>
</template>

<style scoped>
.meta {
  font-family: var(--font-mono);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.emojis {
  display: flex;
  gap: 0.35em;
  margin-bottom: 0;
  font-size: 24px;
  line-height: 1.2;
}
.quote {
  font-family: var(--font-serif);
  font-style: italic;
  margin-bottom: 0;
  text-wrap: balance;
}
</style>
