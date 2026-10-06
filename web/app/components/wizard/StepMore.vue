<script setup lang="ts">
import { moreCopy as copy, DRINK_LABELS, HOBBY_LABELS, READING_LANGUAGE_LABELS } from '~/copy/more'
import { checkMore } from '~/data/checks'
import type { MoreValues } from '~/data/draft'
import {
  DRINKS,
  DRINKS_MAX,
  GOODREADS_MAX,
  HOBBIES,
  HOBBIES_MAX,
  OTHER_MAX,
  READING_LANGUAGES,
  SCREEN_TITLE_MAX,
  type Drink,
  type Hobby,
  type ReadingLanguage,
} from '~/data/more'
import { useWizardStore } from '~/stores/wizard'
import BookRowsInput from './BookRowsInput.vue'
import type { StepHandle, WizardMode } from '~/composables/useWizardStep'

/**
 * Step 7, "Mehr über dich" (SPEC.md §4.2, optional, the last step): Top 3
 * Serien & Filme, SuB-Leichen, Lesesprache, Drink der Wahl, Lieblings-Emojis,
 * Hobbys, and Instagram and Goodreads/READO, which only connected members see.
 * Every field may stay empty; "Überspringen" leaves it all as it is. Leaving
 * the step (either way) completes the profile in the wizard.
 */
const props = defineProps<{ mode: WizardMode }>()

const wizard = useWizardStore()
const { errors, clear, take, add, any } = useWizardErrors()
useStepRefusal(() => 'more', props.mode, errors)

const form = reactive<MoreValues>(wizard.formValues('more', props.mode))

if (props.mode === 'wizard') {
  watch(form, () => wizard.edit('more', JSON.parse(JSON.stringify(form)) as MoreValues), { deep: true })
}

// A fourth drink or a sixth hobby changes nothing and says so, calmly, until the choice changes.
const drinksLimit = ref(false)
const hobbiesLimit = ref(false)

function pickLanguage(key: ReadingLanguage) {
  delete errors.readingLanguage
  form.readingLanguage = form.readingLanguage === key ? null : key
}

function toggle<K extends string>(list: K[], key: K, max: number, limit: Ref<boolean>, field: 'drinks' | 'hobbies'): K[] {
  delete errors[field]
  if (list.includes(key)) {
    limit.value = false
    return list.filter((other) => other !== key)
  }
  if (list.length >= max) {
    limit.value = true
    return list
  }
  limit.value = false
  return [...list, key]
}

function toggleDrink(key: Drink) {
  form.drinks = toggle(form.drinks, key, DRINKS_MAX, drinksLimit, 'drinks')
  if (!form.drinks.includes('andere')) delete errors.drinkOther
}

function toggleHobby(key: Hobby) {
  form.hobbies = toggle(form.hobbies, key, HOBBIES_MAX, hobbiesLimit, 'hobbies')
  if (!form.hobbies.includes('andere')) delete errors.hobbyOther
}

watch(() => form.emojis, () => delete errors.emojis)
watch(() => form.instagram, () => delete errors.instagram)
watch(() => form.goodreads, () => delete errors.goodreads)
watch(() => [...form.screens], () => delete errors.screens)

function save(): boolean {
  clear()
  add(checkMore(form))
  if (any()) return false
  const values = JSON.parse(JSON.stringify(form)) as MoreValues
  if (props.mode === 'wizard') {
    wizard.submit('more', values)
    return true
  }
  return take(wizard.submitEdit('more', values))
}

defineExpose<StepHandle>({ save })

const inputClass =
  'h-(--size-field) w-full rounded-md bg-surface-lowest px-input-h text-body text-ink placeholder:text-ink-faint focus:border-(length:--stroke-focus) focus:border-accent focus:outline-none'
const border = (bad: boolean) =>
  bad ? 'border-(length:--stroke-focus) border-error' : 'border-(length:--stroke-hairline) border-outline'
const chipButton =
  'rounded-pill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
</script>

<template>
  <div class="flex flex-col gap-lg">
    <ErrorBanner v-if="errors.form" data-testid="wizardMore.error">{{ errors.form }}</ErrorBanner>

    <!-- Top 3 Serien & Filme -->
    <section class="flex flex-col gap-sm">
      <FieldLabel id="wizard-more-screens">{{ copy.screens }}</FieldLabel>
      <div class="flex flex-col gap-sm" role="group" aria-labelledby="wizard-more-screens">
        <input
          v-for="(_, index) in form.screens"
          :key="index"
          v-model="form.screens[index]"
          type="text"
          :class="[inputClass, border(!!errors.screens && index === 0)]"
          :placeholder="copy.screensPlaceholder"
          :aria-label="copy.screensTitle(index + 1)"
          :maxlength="SCREEN_TITLE_MAX"
          autocapitalize="sentences"
          enterkeyhint="next"
          data-testid="wizardMore.screen"
        />
      </div>
      <p v-if="errors.screens" class="text-caption text-error" data-testid="wizardMore.screensError">{{ errors.screens }}</p>
    </section>

    <!-- SuB-Leichen: the same rows as every book list -->
    <section class="flex flex-col gap-sm">
      <FieldLabel id="wizard-more-sub">{{ copy.sub }}</FieldLabel>
      <p class="-mt-xs text-caption text-ink-faint">{{ copy.subHint }}</p>
      <BookRowsInput
        v-model="form.subBooks"
        screen="wizardMore.sub"
        labelledby="wizard-more-sub"
        :error="errors.books"
        error-id="wizard-more-sub-error"
        @input="delete errors.books"
      />
    </section>

    <!-- Lesesprache: exactly one, or none -->
    <section class="flex flex-col gap-sm">
      <FieldLabel id="wizard-more-language">{{ copy.readingLanguage }}</FieldLabel>
      <div class="flex flex-wrap gap-sm" role="radiogroup" aria-labelledby="wizard-more-language">
        <button
          v-for="key in READING_LANGUAGES"
          :key="key"
          type="button"
          role="radio"
          :class="chipButton"
          :aria-checked="form.readingLanguage === key"
          :data-testid="`wizardMore.language.${key}`"
          @click="pickLanguage(key)"
        >
          <AppChip :selected="form.readingLanguage === key">{{ READING_LANGUAGE_LABELS[key] }}</AppChip>
        </button>
      </div>
    </section>

    <!-- Drink der Wahl -->
    <section class="flex flex-col gap-sm">
      <FieldLabel id="wizard-more-drinks">{{ copy.drinks }}</FieldLabel>
      <div class="flex flex-wrap gap-sm" role="group" aria-labelledby="wizard-more-drinks" aria-describedby="wizard-more-drinks-hint">
        <button
          v-for="key in DRINKS"
          :key="key"
          type="button"
          :class="chipButton"
          :aria-pressed="form.drinks.includes(key)"
          :data-testid="`wizardMore.drink.${key}`"
          @click="toggleDrink(key)"
        >
          <AppChip :selected="form.drinks.includes(key)">{{ DRINK_LABELS[key] }}</AppChip>
        </button>
      </div>
      <p v-if="errors.drinks" id="wizard-more-drinks-hint" class="text-caption text-error" role="alert">{{ errors.drinks }}</p>
      <p
        v-else
        id="wizard-more-drinks-hint"
        class="text-caption"
        :class="drinksLimit ? 'text-ink' : 'text-ink-faint'"
        aria-live="polite"
        data-testid="wizardMore.drinksHint"
      >
        {{ drinksLimit ? copy.drinksLimit : copy.drinksHint }}
      </p>
      <TextField
        v-if="form.drinks.includes('andere')"
        id="wizard-more-drink-other"
        v-model="form.drinkOther"
        :label="copy.drinkOtherLabel"
        :placeholder="copy.drinkOtherPlaceholder"
        :error="errors.drinkOther"
        error-testid="wizardMore.drinkOtherError"
        :maxlength="OTHER_MAX"
        data-testid="wizardMore.drinkOther"
      />
    </section>

    <!-- Top 3 Lieblings-Emojis: typed with the phone's emoji keyboard -->
    <section class="flex flex-col gap-sm">
      <TextField
        id="wizard-more-emojis"
        v-model="form.emojis"
        :label="copy.emojis"
        :placeholder="copy.emojisPlaceholder"
        :hint="copy.emojisHint"
        :error="errors.emojis"
        error-testid="wizardMore.emojisError"
        autocomplete="off"
        autocorrect="off"
        spellcheck="false"
        data-testid="wizardMore.emojis"
      />
    </section>

    <!-- Hobbys -->
    <section class="flex flex-col gap-sm">
      <FieldLabel id="wizard-more-hobbies">{{ copy.hobbies }}</FieldLabel>
      <div class="flex flex-wrap gap-sm" role="group" aria-labelledby="wizard-more-hobbies" aria-describedby="wizard-more-hobbies-hint">
        <button
          v-for="key in HOBBIES"
          :key="key"
          type="button"
          :class="chipButton"
          :aria-pressed="form.hobbies.includes(key)"
          :data-testid="`wizardMore.hobby.${key}`"
          @click="toggleHobby(key)"
        >
          <AppChip :selected="form.hobbies.includes(key)">{{ HOBBY_LABELS[key] }}</AppChip>
        </button>
      </div>
      <p v-if="errors.hobbies" id="wizard-more-hobbies-hint" class="text-caption text-error" role="alert">{{ errors.hobbies }}</p>
      <p
        v-else
        id="wizard-more-hobbies-hint"
        class="text-caption"
        :class="hobbiesLimit ? 'text-ink' : 'text-ink-faint'"
        aria-live="polite"
        data-testid="wizardMore.hobbiesHint"
      >
        {{ hobbiesLimit ? copy.hobbiesLimit : copy.hobbiesHint }}
      </p>
      <TextField
        v-if="form.hobbies.includes('andere')"
        id="wizard-more-hobby-other"
        v-model="form.hobbyOther"
        :label="copy.hobbyOtherLabel"
        :placeholder="copy.hobbyOtherPlaceholder"
        :error="errors.hobbyOther"
        error-testid="wizardMore.hobbyOtherError"
        :maxlength="OTHER_MAX"
        data-testid="wizardMore.hobbyOther"
      />
    </section>

    <!-- Online: only connected members see these two -->
    <section class="flex flex-col gap-sm" aria-labelledby="wizard-more-online">
      <SectionLabel id="wizard-more-online">{{ copy.online }}</SectionLabel>
      <p class="-mt-xs flex items-center gap-xs text-caption text-ink-muted" data-testid="wizardMore.onlineNote">
        <ShellIcon name="lock" size="xs" aria-hidden="true" />
        {{ copy.onlineNote }}
      </p>
      <TextField
        id="wizard-more-instagram"
        v-model="form.instagram"
        :label="copy.instagram"
        :placeholder="copy.instagramPlaceholder"
        :error="errors.instagram"
        error-testid="wizardMore.instagramError"
        autocapitalize="none"
        autocomplete="off"
        autocorrect="off"
        spellcheck="false"
        inputmode="url"
        data-testid="wizardMore.instagram"
      />
      <TextField
        id="wizard-more-goodreads"
        v-model="form.goodreads"
        :label="copy.goodreads"
        :placeholder="copy.goodreadsPlaceholder"
        :error="errors.goodreads"
        error-testid="wizardMore.goodreadsError"
        :maxlength="GOODREADS_MAX"
        autocapitalize="none"
        autocorrect="off"
        spellcheck="false"
        data-testid="wizardMore.goodreads"
      />
    </section>
  </div>
</template>
