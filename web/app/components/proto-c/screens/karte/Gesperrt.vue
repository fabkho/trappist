<script setup lang="ts">
import Icon from '~/components/proto/Icon.vue'
import { useVariantClasses } from '../../variants'
import Button from '../../kit/Button.vue'
import TabBar from '../../kit/TabBar.vue'
import MapCanvas from './MapCanvas.vue'
import MapMarkers from './MapMarkers.vue'

/**
 * SPEC.md §4.1 U5 — the profile gate. The map stays visible, but out of focus:
 * you can see that something is there without seeing who. The card says what is
 * missing and leads back into the wizard; Karte and Inbox carry the lock.
 */
const { card, heading, prose } = useVariantClasses()
</script>

<template>
  <div class="relative h-full overflow-hidden bg-surface">
    <div class="pointer-events-none absolute inset-0 blur-[6px]">
      <MapCanvas />
      <MapMarkers />
    </div>
    <div class="absolute inset-0 bg-surface/45" />

    <div class="absolute inset-0 flex items-center justify-center px-[20px]">
      <div class="w-full p-card text-center" :class="card">
        <span
          class="mx-auto flex size-[48px] items-center justify-center rounded-pill bg-accent-soft text-accent"
        >
          <Icon name="lock" :size="24" :stroke="1.6" />
        </span>

        <h2 class="mt-md text-heading font-semibold text-ink" :class="heading">
          Die Karte ist noch zu
        </h2>
        <p class="mt-sm text-body text-balance text-ink-muted" :class="prose">
          Sie öffnet sich, sobald dein Profil vollständig ist. Es fehlen noch deine Wochenenden und
          dein Lieblingsgenre.
        </p>

        <div class="mt-lg">
          <Button tone="primary">Profil fertig machen</Button>
        </div>
      </div>
    </div>

    <TabBar active="profil" :locked="['karte', 'inbox']" />
  </div>
</template>
