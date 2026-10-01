<script setup lang="ts">
import { de } from '~/copy/de'
import { useVariantClasses } from '../../variants'
import Bow from '../../kit/Bow.vue'

// The app's name as the first thing a member sees. The bow sits above it in
// Briefpapier and in Mitte — the sign-in screen is one of Mitte's two signature
// places for it.
withDefaults(defineProps<{ intro?: boolean }>(), { intro: true })

const { heading, prose } = useVariantClasses()
</script>

<template>
  <header class="flex flex-col items-center gap-sm text-center">
    <Bow signature :size="36" class="mb-[2px]" />
    <h1 class="text-[34px] leading-[40px] font-medium tracking-display text-ink" :class="heading">
      {{ de.app.name }}
    </h1>
    <p v-if="intro" class="text-body text-balance text-ink-muted" :class="prose">{{ de.signIn.intro }}</p>
  </header>
</template>
