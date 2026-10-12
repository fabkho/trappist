<script setup lang="ts">
import { moreCopy } from '~/copy/more'
import { profileEditCopy as copy } from '~/copy/profileEdit'
import { OTHER_LABEL } from '~/copy/options'
import { wizardCopy } from '~/copy/wizard'
import { checkGenres, checkMore } from '~/data/checks'
import { OTHER_MAX } from '~/data/more'
import { OTHER_KEY, type OptionKind } from '~/data/options'
import { GENRE_OTHER_MAX, GENRES_MAX } from '~/data/profile'
import { useOptionsStore } from '~/stores/options'
import { useWizardStore } from '~/stores/wizard'

/**
 * The sheets that pick from the Orga's lists: Lieblingsgenres (one to three, the profile never goes below one),
 * Drink der Wahl and Hobbys (as many as she likes), each with „Andere“ asking for her own word. A key the Orga
 * has retired that she still has stands after the offered ones, chosen, so she can keep it or let it go.
 */
const props = defineProps<{ kind: 'genres' | 'drinks' | 'hobbies' }>()

const wizard = useWizardStore()
const options = useOptionsStore()
onMounted(() => void options.refresh())

const optionKind: OptionKind = props.kind === 'genres' ? 'genre' : props.kind === 'drinks' ? 'drink' : 'hobby'
const step = props.kind === 'genres' ? 'weekends-genre' : 'more'
const { errors, clear, take, add, any } = useWizardErrors()
useStepRefusal(() => step, 'edit', errors)

const genreForm = wizard.formValues('weekends-genre', 'edit')
const moreForm = wizard.formValues('more', 'edit')

const picked = ref<string[]>(
  props.kind === 'genres' ? [...genreForm.genres] : props.kind === 'drinks' ? [...moreForm.drinks] : [...moreForm.hobbies],
)
const other = ref(props.kind === 'genres' ? genreForm.genreOther : props.kind === 'drinks' ? moreForm.drinkOther : moreForm.hobbyOther)
const had = [...picked.value]

const chips = computed(() => [
  ...options.choices(optionKind, had).map((o) => ({ key: o.key, label: o.label })),
  { key: OTHER_KEY, label: OTHER_LABEL },
])
const hasOther = computed(() => picked.value.includes(OTHER_KEY))
const otherKey = props.kind === 'genres' ? 'genreOther' : props.kind === 'drinks' ? 'drinkOther' : 'hobbyOther'
const listKey = props.kind === 'genres' ? 'genres' : props.kind === 'drinks' ? 'drinks' : 'hobbies'

/** Set by a tap on a fourth genre; the hint says the limit calmly until the choice changes. */
const limitReached = ref(false)

function toggle(key: string) {
  if (picked.value.includes(key)) {
    picked.value = picked.value.filter((k) => k !== key)
    limitReached.value = false
    delete errors[listKey]
    if (key === OTHER_KEY) delete errors[otherKey]
    return
  }
  if (props.kind === 'genres' && picked.value.length >= GENRES_MAX) {
    limitReached.value = true
    return
  }
  limitReached.value = false
  delete errors[listKey]
  picked.value = [...picked.value, key]
  if (key === OTHER_KEY) {
    nextTick(() => document.getElementById('profile-edit-pills-other')?.focus({ preventScroll: false }))
  }
}

function save(): boolean {
  clear()
  if (props.kind === 'genres') {
    // A profile never goes below one genre.
    if (picked.value.length === 0) errors.genres = wizardCopy.weekendsGenre.genreMissing
    add(checkGenres(picked.value, other.value))
    if (any()) return false
    return take(wizard.submitEdit('weekends-genre', { genres: picked.value, genreOther: other.value }))
  }
  const next =
    props.kind === 'drinks'
      ? { ...moreForm, drinks: picked.value, drinkOther: other.value }
      : { ...moreForm, hobbies: picked.value, hobbyOther: other.value }
  add(checkMore(next))
  if (any()) return false
  return take(wizard.submitEdit('more', next))
}

defineExpose({ save })

const hint = computed(() => {
  if (props.kind === 'genres') return limitReached.value ? wizardCopy.weekendsGenre.genreLimit : wizardCopy.weekendsGenre.genreHint
  return props.kind === 'drinks' ? moreCopy.drinksHint : moreCopy.hobbiesHint
})
const otherLabel = computed(() =>
  props.kind === 'genres' ? wizardCopy.weekendsGenre.otherLabel : props.kind === 'drinks' ? moreCopy.drinkOtherLabel : moreCopy.hobbyOtherLabel,
)
const otherPlaceholder = computed(() =>
  props.kind === 'genres'
    ? wizardCopy.weekendsGenre.otherPlaceholder
    : props.kind === 'drinks'
      ? moreCopy.drinkOtherPlaceholder
      : moreCopy.hobbyOtherPlaceholder,
)
</script>

<template>
  <div class="flex flex-col gap-md pt-xs pb-lg">
    <ErrorBanner v-if="errors.form">{{ errors.form }}</ErrorBanner>
    <div class="flex flex-wrap gap-sm" role="group" :aria-label="copy.rows[kind]" aria-describedby="profile-edit-pills-hint">
      <UiPill
        v-for="chip in chips"
        :key="chip.key"
        :pressed="picked.includes(chip.key)"
        :data-testid="`profileEdit.sheet.${kind}.${chip.key}`"
        @click="toggle(chip.key)"
      >
        {{ chip.label }}
      </UiPill>
    </div>
    <p v-if="errors[listKey]" id="profile-edit-pills-hint" class="text-footnote text-error" role="alert" data-testid="profileEdit.sheet.listError">
      {{ errors[listKey] }}
    </p>
    <p
      v-else
      id="profile-edit-pills-hint"
      class="text-footnote"
      :class="limitReached ? 'text-ink' : 'text-ink-faint'"
      aria-live="polite"
    >
      {{ hint }}
    </p>
    <UiField
      v-if="hasOther"
      id="profile-edit-pills-other"
      v-model="other"
      :label="otherLabel"
      :placeholder="otherPlaceholder"
      :error="errors[otherKey]"
      :maxlength="kind === 'genres' ? GENRE_OTHER_MAX : OTHER_MAX"
      enterkeyhint="done"
      data-testid="profileEdit.sheet.other"
    />
  </div>
</template>
