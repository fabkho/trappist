<script setup lang="ts">
import { de } from '~/copy/de'
import { myEmail } from '../../data'
import { useVariantClasses } from '../../variants'
import Bow from '../../kit/Bow.vue'
import Button from '../../kit/Button.vue'
import Sheet from '../../kit/Sheet.vue'
import SparkleItem from '../../kit/SparkleItem.vue'
import SparkleList from '../../kit/SparkleList.vue'
import AuthShell from './AuthShell.vue'
import Wordmark from './Wordmark.vue'

/**
 * Shown once, right after the first sign-in: Trappist is a PWA, so it only
 * becomes an app — and only gets push — once it sits on the home screen.
 * A sheet over the just-signed-in screen, dismissible, never shown again.
 */
const steps = [
  'Tippe unten in der Leiste auf Teilen.',
  'Wähle „Zum Home-Bildschirm“.',
  'Tippe oben rechts auf „Hinzufügen“.',
]

const { heading, prose } = useVariantClasses()
</script>

<template>
  <div class="relative h-full">
    <AuthShell align="top">
      <Wordmark :intro="false" />
      <div class="flex flex-col items-center gap-xs text-center">
        <p class="text-body text-ink-muted" :class="prose">{{ de.home.signedInAs(myEmail) }}</p>
        <p class="text-body text-ink-muted" :class="prose">{{ de.home.next }}</p>
      </div>
    </AuthShell>

    <Sheet>
      <div class="flex flex-col gap-md px-[20px] pt-md pb-[40px]">
        <div class="flex flex-col items-center gap-xs text-center">
          <Bow :size="32" />
          <span class="flex size-[44px] items-center justify-center rounded-md bg-accent-soft text-accent">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 3.4v11.2M8.4 7l3.6-3.6L15.6 7" />
              <path d="M6.4 11.2H5.2a1.6 1.6 0 0 0-1.6 1.6v6.4a1.6 1.6 0 0 0 1.6 1.6h13.6a1.6 1.6 0 0 0 1.6-1.6v-6.4a1.6 1.6 0 0 0-1.6-1.6h-1.2" />
            </svg>
          </span>
          <h2 class="mt-xs text-title font-medium text-balance text-ink" :class="heading">
            Trappist auf den Startbildschirm
          </h2>
          <p class="text-body text-balance text-ink-muted" :class="prose">
            So liegt Trappist bei dir wie eine App, und neue Nachrichten erreichen dich auch, wenn du
            gerade nicht liest.
          </p>
        </div>

        <SparkleList gap="sm" class="mt-xs">
          <SparkleItem v-for="(step, index) in steps" :key="step" :index="index + 1">{{ step }}</SparkleItem>
        </SparkleList>

        <div class="mt-xs flex flex-col gap-xs">
          <Button tone="primary">Verstanden</Button>
          <Button tone="tertiary">Später</Button>
        </div>
      </div>
    </Sheet>
  </div>
</template>
