<script setup lang="ts">
import { moreCopy as copy, READING_LANGUAGE_LABELS } from '~/copy/more'
import { OTHER_LABEL } from '~/copy/options'
import { checkMore, checkScreens } from '~/data/checks'
import type { MoreValues } from '~/data/draft'
import {
  DREAM_CITY_MAX,
  OTHER_MAX,
  PLATFORMS,
  READING_LANGUAGES,
  type Drink,
  type Hobby,
  type ReadingLanguage,
} from '~/data/more'
import { OTHER_KEY, type OptionKind } from '~/data/options'
import { useOptionsStore } from '~/stores/options'
import { useWizardStore } from '~/stores/wizard'
import PlatformField from '../profile-edit/PlatformField.vue'
import AuthorRowsInput from './AuthorRowsInput.vue'
import BookRowsInput from './BookRowsInput.vue'
import FieldPets from './FieldPets.vue'
import FieldReadingFormat from './FieldReadingFormat.vue'
import FieldSubSize from './FieldSubSize.vue'
import ScreenRowsInput from './ScreenRowsInput.vue'
import type { StepHandle, WizardMode } from '~/composables/useWizardStep'

/**
 * Step 7, "Mehr über dich" (SPEC.md §4.2, optional, the last step): Top 3
 * Serien & Filme, SuB-Leichen, SuB-Höhe, Lesesprache, Lese-Format, Auto-Buy-Autor:innen, Drink der Wahl,
 * Lieblings-Emojis, Hobbys, and the six Externe Links (Goodreads, READO, Fable, Bookie, Instagram, TikTok), which only
 * connected members see; an empty one offers the names she gave on another platform as chips.
 * Every field may stay empty; "Überspringen" leaves it all as it is. Leaving
 * the step (either way) completes the profile in the wizard. Drinks and hobbies
 * are the Orga's lists (`useOptionsStore`, read fresh when the step opens); one
 * the Orga removed that she still has stands after them, chosen.
 */
const props = defineProps<{ mode: WizardMode }>()

const wizard = useWizardStore()
const { errors, clear, take, add, any } = useWizardErrors()
useStepRefusal(() => 'more', props.mode, errors)

const start = wizard.formValues('more', props.mode)
// A draft kept from before the new platforms has none of them.
const form = reactive<MoreValues>({ ...start, dreamCity: start.dreamCity ?? '', reado: start.reado ?? '', tiktok: start.tiktok ?? '', fable: start.fable ?? '', bookie: start.bookie ?? '' })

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

if (props.mode === 'wizard') {
  watch(form, () => wizard.edit('more', JSON.parse(JSON.stringify(form)) as MoreValues), { deep: true })
}

// A fourth drink or a sixth hobby changes nothing and says so, calmly, until the choice changes.

function pickLanguage(key: ReadingLanguage) {
  delete errors.readingLanguage
  form.readingLanguage = form.readingLanguage === key ? null : key
}

function toggle<K extends string>(list: K[], key: K, field: 'drinks' | 'hobbies'): K[] {
  delete errors[field]
  if (list.includes(key)) return list.filter((other) => other !== key)
  return [...list, key]
}

function toggleDrink(key: Drink) {
  form.drinks = toggle(form.drinks, key, 'drinks')
  if (!form.drinks.includes('andere')) delete errors.drinkOther
}

function toggleHobby(key: Hobby) {
  form.hobbies = toggle(form.hobbies, key, 'hobbies')
  if (!form.hobbies.includes('andere')) delete errors.hobbyOther
}

watch(() => form.emojis, () => delete errors.emojis)
watch(() => form.dreamCity, () => delete errors.dreamCity)
for (const platform of PLATFORMS) watch(() => form[platform], () => delete errors[platform])

function save(): boolean {
  clear()
  add(checkMore(form))
  add(checkScreens(form.screens))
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

    <!-- Lieblings-Serien & Filme: the book lists' rows, with TMDB behind the search; none, or three to ten. -->
    <section class="flex flex-col gap-sm">
      <h2 id="wizard-more-screens" class="eyebrow">{{ copy.screens }}</h2>
      <p class="text-caption text-ink-muted">{{ copy.screensHint }}</p>
      <ScreenRowsInput
        v-model="form.screens"
        screen="wizardMore.screen"
        labelledby="wizard-more-screens"
        :error="errors.screens"
        error-id="wizard-more-screens-error"
        @input="delete errors.screens"
      />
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

    <!-- SuB-Höhe: one range and, if she likes, the exact number -->
    <FieldSubSize v-model:range="form.subRange" v-model:count="form.subCount" :error="errors.subCount" @change="delete errors.subCount" />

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

    <!-- Lese-Format: any of three -->
    <FieldReadingFormat v-model="form.readingFormats" :error="errors.readingFormats" @change="delete errors.readingFormats" />

    <!-- Auto-Buy-Autor:innen: the book lists' rows with names, Open Library behind the search -->
    <section class="flex flex-col gap-sm">
      <h2 id="wizard-more-authors" class="eyebrow">{{ copy.autobuy }}</h2>
      <p class="text-caption text-ink-muted">{{ copy.autobuyHint }}</p>
      <AuthorRowsInput
        v-model="form.autobuyAuthors"
        author="wizardMore.author"
        labelledby="wizard-more-authors"
        :error="errors.autobuyAuthors"
        error-id="wizard-more-authors-error"
        @input="delete errors.autobuyAuthors"
      />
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
        class="text-footnote text-ink-faint"
        aria-live="polite"
        data-testid="wizardMore.drinksHint"
      >
        {{ copy.drinksHint }}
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
        class="text-footnote text-ink-faint"
        aria-live="polite"
        data-testid="wizardMore.hobbiesHint"
      >
        {{ copy.hobbiesHint }}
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

    <!-- Haustiere: emoji chips and „Keine“ -->
    <FieldPets v-model="form.pets" :error="errors.pets" @change="delete errors.pets" />

    <!-- Würde gern leben in: one line of text, no place search (no pin, not on the map) -->
    <UiField
      id="wizard-more-dream-city"
      v-model="form.dreamCity"
      :label="copy.dreamCity"
      :placeholder="copy.dreamCityPlaceholder"
      :hint="copy.dreamCityHint"
      :error="errors.dreamCity"
      error-testid="wizardMore.dreamCityError"
      autocomplete="off"
      autocapitalize="words"
      enterkeyhint="next"
      :maxlength="DREAM_CITY_MAX"
      data-testid="wizardMore.dreamCity"
    />

    <!-- Externe Links: only connected members see them -->
    <section class="flex flex-col gap-lg" aria-labelledby="wizard-more-online">
      <div class="flex flex-col gap-xs">
        <h2 id="wizard-more-online" class="eyebrow">{{ copy.online }}</h2>
        <p class="flex items-center gap-xs text-caption text-ink-muted" data-testid="wizardMore.onlineNote">
          <UiIcon name="lock" :size="14" aria-hidden="true" />
          {{ copy.onlineNote }}
        </p>
      </div>
      <PlatformField
        v-for="platform in PLATFORMS"
        :key="platform"
        v-model="form[platform]"
        :platform="platform"
        :id="`wizard-more-${platform}`"
        :names="form"
        :error="errors[platform]"
        :testid="`wizardMore.${platform}`"
        heading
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
