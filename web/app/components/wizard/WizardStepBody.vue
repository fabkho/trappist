<script setup lang="ts">
import type { PassableStep } from '~/data/profile'
import type { StepHandle, WizardMode } from '~/composables/useWizardStep'
import StepAbout from './StepAbout.vue'
import StepAboutEdit from './StepAboutEdit.vue'
import StepBio from './StepBio.vue'
import StepBooks from './StepBooks.vue'
import StepMore from './StepMore.vue'
import StepPhoto from './StepPhoto.vue'
import StepWeekendsGenre from './StepWeekendsGenre.vue'

/**
 * The form of one step, the same in the wizard and in edit mode; only the
 * page around it differs. Hands the step's `StepHandle` through.
 */
const props = defineProps<{ step: PassableStep; mode: WizardMode }>()

const inner = ref<StepHandle | null>(null)

const view = computed(() => {
  switch (props.step) {
    case 'about':
      // Profil bearbeiten's „Über dich“ holds her words too (StepAboutEdit); the wizard asks them on a step of their own.
      return { component: props.mode === 'edit' ? StepAboutEdit : StepAbout, props: {} }
    case 'photo':
      return { component: StepPhoto, props: {} }
    case 'weekends-genre':
      return { component: StepWeekendsGenre, props: {} }
    case 'top':
      return { component: StepBooks, props: { kind: 'top' } }
    case 'hate':
      return { component: StepBooks, props: { kind: 'hate' } }
    case 'more':
      return { component: StepMore, props: {} }
    default:
      return { component: StepBio, props: {} }
  }
})

defineExpose<StepHandle>({
  get step() {
    return props.step
  },
  save: async () => (inner.value ? await inner.value.save() : false),
  get primary() {
    return inner.value?.primary ?? null
  },
})
</script>

<template>
  <component :is="view.component" ref="inner" :key="step" :mode="mode" v-bind="view.props" />
</template>
