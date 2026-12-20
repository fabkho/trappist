<script setup lang="ts">
import { computed } from 'vue'
import { featureIntroArt } from './featureIntroArt'

const props = defineProps<{ art: string }>()

const drawing = computed(() => featureIntroArt[props.art] ?? null)
</script>

<template>
  <component :is="drawing" v-if="drawing" :data-art="art" data-testid="featureIntro.artDrawing" />
  <UiIcon v-else name="chat" :size="24" aria-hidden="true" :data-art="art" data-testid="featureIntro.artFallback" />
</template>
