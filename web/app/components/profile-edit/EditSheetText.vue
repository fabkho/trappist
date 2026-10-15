<script setup lang="ts">
import { profileEditCopy as copy } from '~/copy/profileEdit'
import { moreCopy } from '~/copy/more'
import { wizardCopy } from '~/copy/wizard'
import { checkAbout, checkMore } from '~/data/checks'
import { DREAM_CITY_MAX, JOB_MAX } from '~/data/more'
import { NAME_MAX } from '~/data/profile'
import { useWizardStore } from '~/stores/wizard'

/**
 * The sheets with one line of text: Name, Beruf, Lieblings-Emojis, the city she would like to live in (Libellus' Name sheet). The field is checked on
 * the device (the database's rules, `app/data/checks.ts`; a name is never empty), the write joins the save queue
 * with everything else of its step as it stands, and the sheet closes at once (`save`).
 */
const props = defineProps<{ field: 'name' | 'job' | 'emojis' | 'dreamCity' }>()
const emit = defineEmits<{ submit: [] }>()

const wizard = useWizardStore()
const step = props.field === 'emojis' || props.field === 'dreamCity' ? 'more' : 'about'
const { errors, clear, take, add, any } = useWizardErrors()
useStepRefusal(() => step, 'edit', errors)

const about = wizard.formValues('about', 'edit')
const more = wizard.formValues('more', 'edit')
const value = ref(props.field === 'emojis' ? more.emojis : props.field === 'dreamCity' ? (more.dreamCity ?? '') : (about[props.field] ?? ''))
watch(value, () => delete errors[props.field])

function save(): boolean {
  clear()
  const text = value.value
  if (props.field === 'dreamCity') {
    const next = { ...more, dreamCity: text.trim() }
    add(checkMore(next))
    if (any()) return false
    return take(wizard.submitEdit('more', next))
  }
  if (props.field === 'emojis') {
    add(checkMore({ ...more, emojis: text }))
    if (any()) return false
    return take(wizard.submitEdit('more', { ...more, emojis: text }))
  }
  const next = { ...about, [props.field]: text.trim() }
  if (props.field === 'name' && !text.trim()) errors.name = wizardCopy.about.nameMissing
  add(checkAbout({ name: next.name, birthDate: null, job: next.job }))
  if (any()) return false
  return take(wizard.submitEdit('about', next))
}

defineExpose({ save })

const words = computed(() => {
  if (props.field === 'name') return { ...copy.sheets.name, hint: undefined }
  if (props.field === 'job') return copy.sheets.job
  if (props.field === 'dreamCity') return copy.sheets.dreamcity
  return { ...copy.sheets.emojis, placeholder: moreCopy.emojisPlaceholder }
})
</script>

<template>
  <form novalidate class="flex flex-col gap-md pt-xs pb-lg" @submit.prevent="emit('submit')">
    <ErrorBanner v-if="errors.form">{{ errors.form }}</ErrorBanner>
    <UiField
      :id="`profile-edit-${field}`"
      v-model="value"
      :label="words.label"
      :placeholder="words.placeholder"
      :hint="words.hint"
      :error="errors[field]"
      :error-testid="`profileEdit.sheet.${field}Error`"
      :maxlength="field === 'name' ? NAME_MAX : field === 'job' ? JOB_MAX : field === 'dreamCity' ? DREAM_CITY_MAX : undefined"
      :autocomplete="field === 'name' ? 'name' : 'off'"
      :autocapitalize="field === 'emojis' ? 'off' : field === 'name' ? 'words' : 'sentences'"
      :autocorrect="field === 'emojis' ? 'off' : undefined"
      :spellcheck="field === 'emojis' ? false : undefined"
      enterkeyhint="done"
      data-autofocus
      :data-testid="`profileEdit.sheet.${field}`"
    />
  </form>
</template>
