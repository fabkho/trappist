<script setup lang="ts">
import { checkMore } from '~/data/checks'
import type { Platform } from '~/data/more'
import { useWizardStore } from '~/stores/wizard'
import PlatformField from './PlatformField.vue'

/**
 * One platform of „Externe Links“ (Libellus' Book links sheet): its field, and under an empty one the chips
 * „@name übernehmen“ for a name she gave on another platform. The write goes out with the rest of „Mehr über
 * dich“ as it stands; the names for the chips come from there too.
 */
const props = defineProps<{ platform: Platform }>()
const emit = defineEmits<{ submit: [] }>()

const wizard = useWizardStore()
const { errors, clear, take, add, any } = useWizardErrors()
useStepRefusal(() => 'more', 'edit', errors)

const more = wizard.formValues('more', 'edit')
const names = { reado: more.reado, storygraph: more.storygraph, instagram: more.instagram, tiktok: more.tiktok, goodreads: more.goodreads }
const value = ref(more[props.platform] ?? '')
watch(value, () => delete errors[props.platform])

function save(): boolean {
  clear()
  const next = { ...more, [props.platform]: value.value.trim() }
  add(checkMore(next))
  if (any()) return false
  return take(wizard.submitEdit('more', next))
}

defineExpose({ save })
</script>

<template>
  <form novalidate class="flex flex-col gap-md pt-xs pb-lg" @submit.prevent="emit('submit')">
    <ErrorBanner v-if="errors.form">{{ errors.form }}</ErrorBanner>
    <PlatformField
      v-model="value"
      :platform="platform"
      :id="`profile-edit-${platform}`"
      :names="names"
      :error="errors[platform]"
      testid="profileEdit.sheet.link"
      autofocus
    />
  </form>
</template>
