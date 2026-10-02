<script setup lang="ts">
import { shell } from '~/copy/shell'
import { useProfileStore } from '~/stores/profile'
import { missingParts } from './missing'

// SPEC.md §4.1 U5, the profile gate. The screen stays visible but out of focus:
// you can tell something is there without seeing who. The card says what is
// missing and leads back into the wizard. A decorative picture only — the one
// place besides the tab bar that blurs, because blur is what "locked" means.
const props = defineProps<{ kind: 'karte' | 'inbox' }>()

const profile = useProfileStore()
const copy = computed(() => shell.locked[props.kind])
const missing = computed(() => shell.missing.sentence(missingParts(profile.profile)))

const faces = [
  'top-1/4 left-1/6 bg-avatar1',
  'top-1/3 right-1/4 bg-avatar3',
  'top-1/2 left-1/3 bg-avatar5',
  'top-2/3 right-1/6 bg-avatar2',
  'top-3/5 left-1/12 bg-avatar6',
  'top-1/6 right-1/12 bg-avatar4',
]
</script>

<template>
  <div>
    <div aria-hidden="true" class="pointer-events-none fixed inset-0 overflow-hidden bg-surface blur-sm">
      <template v-if="kind === 'karte'">
        <span class="absolute -top-xl -left-xl h-1/3 w-3/4 -rotate-12 rounded-pill bg-map-water" />
        <span class="absolute right-0 bottom-1/4 h-1/4 w-1/2 rotate-6 rounded-pill bg-map-water" />
        <span
          v-for="face in faces"
          :key="face"
          class="absolute size-(--size-avatar-md) rounded-pill ring-2 ring-surface-lowest"
          :class="face"
        />
      </template>
      <div v-else class="screen-inset flex flex-col gap-sm">
        <p class="font-serif text-display font-medium tracking-display text-ink italic">
          {{ shell.inbox.heading }}
        </p>
        <div class="grid grid-cols-2 gap-sm">
          <span class="h-(--size-avatar-xl) rounded-xl bg-surface-lowest" />
          <span class="h-(--size-avatar-xl) rounded-xl bg-accent-soft" />
        </div>
        <span class="h-(--size-avatar-xl) rounded-xl bg-surface-lowest" />
        <span class="h-xxl rounded-xl bg-surface-lowest" />
        <span class="h-xxl rounded-xl bg-surface-lowest" />
        <span class="h-xxl rounded-xl bg-surface-lowest" />
      </div>
    </div>
    <div aria-hidden="true" class="pointer-events-none fixed inset-0 bg-surface/45" />

    <section
      class="pointer-events-none fixed inset-0 z-10 flex items-center justify-center px-(--spacing-screen)"
      :aria-labelledby="`locked-${kind}-title`"
      :data-testid="`locked.${kind}`"
    >
      <AppCard class="pointer-events-auto w-full max-w-(--size-max-content) text-center">
        <span
          class="mx-auto flex size-xxl items-center justify-center rounded-pill bg-accent-soft text-accent"
        >
          <ShellIcon name="lock" />
        </span>
        <h2
          :id="`locked-${kind}-title`"
          class="mt-md font-serif text-heading font-medium text-ink italic"
        >
          {{ copy.title }}
        </h2>
        <p class="mt-sm text-body text-balance text-ink-muted" data-testid="locked.missing">
          {{ copy.text }} {{ missing }}
        </p>
        <div class="mt-lg">
          <AppButton data-testid="locked.finish" @click="navigateTo('/profil/assistent')">
            {{ shell.locked.finish }}
          </AppButton>
        </div>
      </AppCard>
    </section>
  </div>
</template>
