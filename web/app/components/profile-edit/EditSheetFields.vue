<script setup lang="ts">
import { checkMore } from '~/data/checks'
import { useWizardStore } from '~/stores/wizard'
import FieldPets from '../wizard/FieldPets.vue'
import FieldReadingFormat from '../wizard/FieldReadingFormat.vue'
import FieldSubSize from '../wizard/FieldSubSize.vue'

/**
 * The sheets of Lese-Format, SuB-Höhe and Haustiere: the same field parts as the wizard's „Mehr über dich“
 * (`wizard/Field*.vue`) without their heading, and „Sichern“ writes the whole step as every sheet of this
 * page does (`submitEdit('more')`: checked on the device, queued, closed at once).
 */
const props = defineProps<{ kind: 'format' | 'subsize' | 'pets' }>()

const wizard = useWizardStore()
const { errors, clear, take, add, any } = useWizardErrors()
useStepRefusal(() => 'more', 'edit', errors)

const moreForm = wizard.formValues('more', 'edit')
const form = reactive({
  readingFormats: [...moreForm.readingFormats],
  pets: [...moreForm.pets],
  subRange: moreForm.subRange,
  subCount: moreForm.subCount,
})

function save(): boolean {
  clear()
  const next = { ...moreForm, ...(props.kind === 'format' ? { readingFormats: form.readingFormats } : props.kind === 'pets' ? { pets: form.pets } : { subRange: form.subRange, subCount: form.subCount }) }
  add(checkMore(next))
  if (any()) return false
  return take(wizard.submitEdit('more', next))
}

defineExpose({ save })
</script>

<template>
  <div class="flex flex-col gap-md pt-xs pb-lg">
    <ErrorBanner v-if="errors.form">{{ errors.form }}</ErrorBanner>
    <FieldReadingFormat
      v-if="kind === 'format'"
      v-model="form.readingFormats"
      :heading="false"
      testid="profileEdit.sheet"
      :error="errors.readingFormats"
      @change="delete errors.readingFormats"
    />
    <FieldSubSize
      v-else-if="kind === 'subsize'"
      v-model:range="form.subRange"
      v-model:count="form.subCount"
      :heading="false"
      testid="profileEdit.sheet"
      id="profile-edit-sub-size"
      :error="errors.subCount"
      @change="delete errors.subCount"
    />
    <FieldPets v-else v-model="form.pets" :heading="false" testid="profileEdit.sheet" :error="errors.pets" @change="delete errors.pets" />
  </div>
</template>
