<script setup lang="ts">
import { moreCopy as copy, READING_LANGUAGE_LABELS } from '~/copy/more'
import { OTHER_LABEL } from '~/copy/options'
import { checkMore } from '~/data/checks'
import type { MoreValues } from '~/data/draft'
import {
  DRINKS_MAX,
  GOODREADS_LINK_MAX,
  HOBBIES_MAX,
  OTHER_MAX,
  READING_LANGUAGES,
  SCREEN_TITLE_MAX,
  type Drink,
  type Hobby,
  type ReadingLanguage,
} from '~/data/more'
import { OTHER_KEY, type OptionKind } from '~/data/options'
import { useOptionsStore } from '~/stores/options'
import { useWizardStore } from '~/stores/wizard'
import BookRowsInput from './BookRowsInput.vue'
import type { StepHandle, WizardMode } from '~/composables/useWizardStep'

/**
 * Step 7, "Mehr über dich" (SPEC.md §4.2, optional, the last step): Top 3
 * Serien & Filme, SuB-Leichen, Lesesprache, Drink der Wahl, Lieblings-Emojis,
 * Hobbys, and Instagram and Goodreads/READO, which only connected members see.
 * Every field may stay empty; "Überspringen" leaves it all as it is. Leaving
 * the step (either way) completes the profile in the wizard. Drinks and hobbies
 * are the Orga's lists (`useOptionsStore`, read fresh when the step opens); one
 * the Orga removed that she still has stands after them, chosen.
 */
const props = defineProps<{ mode: WizardMode }>()

const wizard = useWizardStore()
const { errors, clear, take, add, any } = useWizardErrors()
useStepRefusal(() => 'more', props.mode, errors)

const form = reactive<MoreValues>(wizard.formValues('more', props.mode))

const options = useOptionsStore()
onMounted(() => void options.refresh())
// What she had when the step opened decides which removed options still stand here.
const had = { drink: [...form.drinks], hobby: [...form.hobbies] }
const chipsOf = (kind: Exclude<OptionKind, 'genre'>) => [
  ...options.choices(kind, had[kind]).map((o) => ({ key: o.key, label: o.label })),
  { key: OTHER_KEY, label: OTHER_LABEL },
]
const drinkChips = computed(() => chipsOf('drink'))
const hobbyChips = computed(() => chipsOf('hobby'))
useLiveForm('more', props.mode, () => form)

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
</script>

<template>
  <div class="flex flex-col gap-xl">
    <ErrorBanner v-if="errors.form" data-testid="wizardMore.error">{{ errors.form }}</ErrorBanner>

    <!-- Top 3 Serien & Filme: three titles in one quiet box, in the serif like every title. -->
    <section class="flex flex-col gap-sm">
      <h2 id="wizard-more-screens" class="eyebrow">{{ copy.screens }}</h2>
      <div
        class="field-box flex flex-col rounded-md bg-fill px-inset"
        :class="errors.screens ? 'invalid' : 'edge-faint'"
        role="group"
        aria-labelledby="wizard-more-screens"
      >
        <input
          v-for="(_, index) in form.screens"
          :key="index"
          v-model="form.screens[index]"
          type="text"
          class="h-(--size-row) w-full bg-transparent font-serif text-callout font-medium text-ink caret-accent outline-none placeholder:font-sans placeholder:font-normal placeholder:text-ink-faint"
          :class="index ? 'border-t-(length:--stroke-hairline) border-hairline' : ''"
          :placeholder="copy.screensPlaceholder"
          :aria-label="copy.screensTitle(index + 1)"
          :aria-invalid="errors.screens && index === 0 ? true : undefined"
          :maxlength="SCREEN_TITLE_MAX"
          autocapitalize="sentences"
          enterkeyhint="next"
          data-testid="wizardMore.screen"
        />
      </div>
      <p v-if="errors.screens" class="text-footnote text-error" data-testid="wizardMore.screensError">{{ errors.screens }}</p>
    </section>

    <!-- SuB-Leichen: the same rows as every book list -->
    <section class="flex flex-col gap-sm">
      <h2 id="wizard-more-sub" class="eyebrow">{{ copy.sub }}</h2>
      <p class="text-caption text-ink-muted">{{ copy.subHint }}</p>
      <BookRowsInput
        v-model="form.subBooks"
        screen="wizardMore.sub"
        labelledby="wizard-more-sub"
        :error="errors.books"
        error-id="wizard-more-sub-error"
        @input="delete errors.books"
      />
    </section>

    <!-- Lesesprache: exactly one, or none (a second tap lets it go) -->
    <section class="flex flex-col gap-ms">
      <h2 id="wizard-more-language" class="eyebrow">{{ copy.readingLanguage }}</h2>
      <div class="flex flex-wrap gap-sm" role="radiogroup" aria-labelledby="wizard-more-language">
        <UiPill
          v-for="key in READING_LANGUAGES"
          :key="key"
          radio
          :pressed="form.readingLanguage === key"
          :data-testid="`wizardMore.language.${key}`"
          @click="pickLanguage(key)"
        >
          {{ READING_LANGUAGE_LABELS[key] }}
        </UiPill>
      </div>
    </section>

    <!-- Drink der Wahl -->
    <section class="flex flex-col gap-ms">
      <h2 id="wizard-more-drinks" class="eyebrow">{{ copy.drinks }}</h2>
      <div class="flex flex-wrap gap-sm" role="group" aria-labelledby="wizard-more-drinks" aria-describedby="wizard-more-drinks-hint">
        <UiPill
          v-for="chip in drinkChips"
          :key="chip.key"
          :pressed="form.drinks.includes(chip.key)"
          :data-testid="`wizardMore.drink.${chip.key}`"
          @click="toggleDrink(chip.key)"
        >
          {{ chip.label }}
        </UiPill>
      </div>
      <p v-if="errors.drinks" id="wizard-more-drinks-hint" class="text-footnote text-error" role="alert">{{ errors.drinks }}</p>
      <p
        v-else
        id="wizard-more-drinks-hint"
        class="text-footnote"
        :class="drinksLimit ? 'text-ink' : 'text-ink-faint'"
        aria-live="polite"
        data-testid="wizardMore.drinksHint"
      >
        {{ drinksLimit ? copy.drinksLimit : copy.drinksHint }}
      </p>
      <UiField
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
    <UiField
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

    <!-- Hobbys -->
    <section class="flex flex-col gap-ms">
      <h2 id="wizard-more-hobbies" class="eyebrow">{{ copy.hobbies }}</h2>
      <div class="flex flex-wrap gap-sm" role="group" aria-labelledby="wizard-more-hobbies" aria-describedby="wizard-more-hobbies-hint">
        <UiPill
          v-for="chip in hobbyChips"
          :key="chip.key"
          :pressed="form.hobbies.includes(chip.key)"
          :data-testid="`wizardMore.hobby.${chip.key}`"
          @click="toggleHobby(chip.key)"
        >
          {{ chip.label }}
        </UiPill>
      </div>
      <p v-if="errors.hobbies" id="wizard-more-hobbies-hint" class="text-footnote text-error" role="alert">{{ errors.hobbies }}</p>
      <p
        v-else
        id="wizard-more-hobbies-hint"
        class="text-footnote"
        :class="hobbiesLimit ? 'text-ink' : 'text-ink-faint'"
        aria-live="polite"
        data-testid="wizardMore.hobbiesHint"
      >
        {{ hobbiesLimit ? copy.hobbiesLimit : copy.hobbiesHint }}
      </p>
      <UiField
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
    <section class="flex flex-col gap-lg" aria-labelledby="wizard-more-online">
      <div class="flex flex-col gap-xs">
        <h2 id="wizard-more-online" class="eyebrow">{{ copy.online }}</h2>
        <p class="flex items-center gap-xs text-caption text-ink-muted" data-testid="wizardMore.onlineNote">
          <UiIcon name="lock" :size="14" aria-hidden="true" />
          {{ copy.onlineNote }}
        </p>
      </div>
      <UiField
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
      <UiField
        id="wizard-more-goodreads"
        v-model="form.goodreads"
        :label="copy.goodreads"
        :placeholder="copy.goodreadsPlaceholder"
        :hint="copy.goodreadsHint"
        :error="errors.goodreads"
        error-testid="wizardMore.goodreadsError"
        :maxlength="GOODREADS_LINK_MAX"
        autocapitalize="none"
        autocorrect="off"
        spellcheck="false"
        data-testid="wizardMore.goodreads"
      />
    </section>
  </div>
</template>

<style scoped>
/* The titles' box takes the lamp ring while one has the keyboard (as the book rows do). */
.field-box {
  transition: box-shadow var(--duration-quick) var(--ease-standard);
}
.field-box:focus-within {
  box-shadow: inset 0 0 0 var(--stroke-rule) var(--color-accent);
}
.field-box.invalid {
  box-shadow: inset 0 0 0 var(--stroke-rule) var(--color-error);
}
</style>
