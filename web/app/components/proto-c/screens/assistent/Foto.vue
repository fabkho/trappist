<script setup lang="ts">
import Icon from '~/components/proto/Icon.vue'
import { fallbackFills } from '~/components/proto-b/shared'
import { me } from '../../data'
import { useVariantClasses } from '../../variants'
import Avatar from '../../kit/Avatar.vue'
import Button from '../../kit/Button.vue'
import WizardShell from './WizardShell.vue'

/**
 * Field #0 of SPEC.md §4.2: the photo is optional, so the generated fallback
 * avatar (initials on one of the six warm fills) is already a finished answer.
 * The screen shows it as what it is — a placeholder you may keep.
 */
const withoutPhoto = { ...me, photo: undefined }

/**
 * `kit/Avatar.vue` paints the fallback with `var(--color-avatar1…6)`, and
 * Tailwind drops those variables because no utility class uses them — the circle
 * comes out blank. Putting them back on this subtree is the smallest fix that
 * does not touch the kit.
 */
const avatarVars = Object.fromEntries(fallbackFills.map((fill, index) => [`--color-avatar${index + 1}`, fill]))

const { card, prose } = useVariantClasses()
</script>

<template>
  <WizardShell
    :step="1"
    :back="false"
    title="Dein Foto"
    lead="Ein Foto macht es leichter, dich auf der Karte wiederzuerkennen. Du kannst es jederzeit ändern."
  >
    <div class="flex h-full flex-col items-center justify-center gap-lg">
      <div class="relative" :style="avatarVars">
        <Avatar :member="withoutPhoto" size="xl" />
        <span
          class="absolute -right-[2px] -bottom-[2px] flex size-[36px] items-center justify-center rounded-pill bg-accent text-on-accent ring-[3px] ring-surface"
        >
          <Icon name="camera" :size="19" :stroke="1.7" />
        </span>
      </div>

      <div class="w-full px-md py-md text-center" :class="card">
        <p class="text-body text-balance text-ink-muted" :class="prose">
          Bis dahin stehen deine Initialen für dich. Das reicht auch, wenn du lieber ohne Bild dabei
          bist.
        </p>
      </div>
    </div>

    <template #footer>
      <Button tone="primary">Foto wählen</Button>
      <Button tone="tertiary" class="mt-[6px]">Später</Button>
    </template>
  </WizardShell>
</template>
