<script setup lang="ts">
import { orga } from '~/copy/orga'
import { orgaContent as copy } from '~/copy/orga-content'
import { weekendCodeBase, weekendLabel } from '~/copy/volumes'
import { translateAdminError } from '~/data/admin'
import { useOrgaContentStore } from '~/stores/orga-content'
import { addDays, endOfDayInGermany, todayIso } from '~/components/orga/dates'

// Neuer Code (SPEC.md §4.6, #24; layout C, docs/design-sketches/orga): the large
// title and its lead sentence over Bezeichnung and the code (empty: the database
// makes a readable one from the weekend's name, `STILLE26`/`WEEKENDLONDON`; mono, letter-spaced)
// as UiFields, how often
// it may be used as a stepper (round minus and plus around the number, which
// stays a real input), optionally an expiry (the platform's date picker drawn
// as a field), and the weekend it belongs to as a row with its select: whoever
// signs up with it, or redeems it in her profile, gets that weekend. The weekend
// is the normal choice and comes preselected (`?wochenende=<id>` from a
// weekend's page, else the first one offered); "Ohne Wochenende (nur für die
// Orga)" is the explicit exception, for onboarding another admin. One ink button
// at the foot. The device checks the database's rules with the data layer's
// sentences, the database checks them again (a taken code is only known there).
// Once made, the code opens with its QR code in place of this screen.
definePageMeta({ layout: 'tabs' })
useHead({ title: copy.invites.newTitle })

const store = useOrgaContentStore()
const route = useRoute()
onMounted(() => {
  if (store.weekendsStatus !== 'ready') void store.loadWeekends()
})

const MAX_USES = 1000
const label = ref('')
const code = ref('')
const maxUses = ref(20)
const expiresOn = ref('')
/** The weekend's id; '' is "Ohne Wochenende", null until a choice was made or preselected. */
const weekendId = ref<string | null>(null)
const NO_WEEKEND = ''

/** Weekends a code can still be for: active ones, coming first (soonest), then past ones (newest). */
const weekendOptions = computed(() =>
  store.weekends.filter((w) => w.isActive).sort((a, b) => (a.state === b.state ? 0 : a.state === 'upcoming' ? -1 : 1)),
)

// Preselected once the weekends are there: the one asked for, else the first.
// Without any weekend, only "Ohne Wochenende" is left.
watch(
  [weekendOptions, () => store.weekendsStatus],
  () => {
    if (weekendId.value !== null || store.weekendsStatus !== 'ready') return
    const asked = typeof route.query.wochenende === 'string' ? route.query.wochenende : null
    weekendId.value = weekendOptions.value.find((w) => w.id === asked)?.id ?? weekendOptions.value[0]?.id ?? NO_WEEKEND
  },
  { immediate: true },
)

/** What an empty code becomes for the chosen weekend (the database adds „-2“ if it is taken). */
const codePlaceholder = computed(() => {
  const w = weekendOptions.value.find((o) => o.id === weekendId.value)
  return w ? weekendCodeBase(w) : copy.invites.codePlaceholder
})

type Field = 'label' | 'code' | 'maxUses' | 'expires' | 'form'
const errors = reactive<Partial<Record<Field, string>>>({})
const busy = ref(false)
watch(label, () => delete errors.label)
watch(code, () => delete errors.code)
watch(maxUses, () => delete errors.maxUses)
watch(expiresOn, () => delete errors.expires)

const CODE_SHAPE = /^[A-Z0-9-]{4,32}$/
const tomorrow = addDays(todayIso(), 1)

function step(by: 1 | -1) {
  const next = (Number.isFinite(maxUses.value) ? maxUses.value : 1) + by
  maxUses.value = Math.min(MAX_USES, Math.max(1, next))
}

function check(): boolean {
  for (const key of Object.keys(errors) as Field[]) delete errors[key]
  if (label.value.trim().length > 80) errors.label = translateAdminError('admin_invite_label_too_long')
  const c = code.value.trim().toUpperCase()
  if (c && !CODE_SHAPE.test(c)) errors.code = translateAdminError('admin_invite_code_invalid')
  if (!Number.isInteger(maxUses.value) || maxUses.value < 1 || maxUses.value > MAX_USES) {
    errors.maxUses = translateAdminError('admin_invite_max_uses_invalid')
  }
  if (expiresOn.value && expiresOn.value < todayIso()) errors.expires = translateAdminError('admin_invite_expiry_past')
  // Not chosen yet (the weekends did not load): never a code without a weekend by accident.
  if (weekendId.value === null) errors.form = orga.loadFailed
  return Object.keys(errors).length === 0
}

function placeRefusal(sentence: string) {
  if (sentence === translateAdminError('admin_invite_code_invalid') || sentence === translateAdminError('admin_invite_code_taken')) errors.code = sentence
  else if (sentence === translateAdminError('admin_invite_label_too_long')) errors.label = sentence
  else if (sentence === translateAdminError('admin_invite_max_uses_invalid')) errors.maxUses = sentence
  else if (sentence === translateAdminError('admin_invite_expiry_past')) errors.expires = sentence
  else errors.form = sentence
}

async function submit() {
  if (busy.value || !check()) return
  busy.value = true
  const result = await store.createInvite({
    label: label.value.trim() || null,
    code: code.value.trim().toUpperCase() || null,
    maxUses: maxUses.value,
    expiresAt: expiresOn.value ? endOfDayInGermany(expiresOn.value) : null,
    weekendId: weekendId.value || null,
  })
  busy.value = false
  if (result.error !== null) return placeRefusal(result.error)
  await navigateTo(`/orga/einladungen/${result.data.id}`, { replace: true })
}
</script>

<template>
  <div data-testid="inviteNew.screen">
    <OrgaScreen :title="copy.invites.newTitle" back-to="/orga/einladungen" :back-label="copy.invites.title">
      <template #lead><p class="mt-xs text-body text-ink-muted">{{ copy.invites.newLead }}</p></template>

      <form class="flex flex-col gap-md" novalidate @submit.prevent="submit">
        <ErrorBanner v-if="errors.form" data-testid="inviteNew.error">{{ errors.form }}</ErrorBanner>

        <UiField
          id="invite-label"
          v-model="label"
          :label="copy.invites.labelLabel"
          :placeholder="copy.invites.labelPlaceholder"
          :error="errors.label"
          error-testid="inviteNew.labelError"
          maxlength="80"
          data-testid="inviteNew.label"
        />
        <!-- The code in the eyebrow's tracking, the placeholder back in the scale's untracked one: the type scale carries each size's tracking, so a reset names one of its zeroes (caption 13/18). -->
        <UiField
          id="invite-code"
          v-model="code"
          :label="copy.invites.codeLabel"
          :placeholder="codePlaceholder"
          :hint="copy.invites.codeHint"
          :error="errors.code"
          error-testid="inviteNew.codeError"
          maxlength="32"
          autocapitalize="characters"
          autocorrect="off"
          autocomplete="off"
          spellcheck="false"
          class="figures tracking-(--text-eyebrow--letter-spacing) uppercase placeholder:normal-case placeholder:tracking-(--text-caption--letter-spacing)"
          data-testid="inviteNew.code"
        />

        <!-- Wie oft nutzbar: round minus and plus around a number field (1 to 1000). -->
        <div class="flex flex-col gap-xs">
          <div class="flex items-center justify-between gap-md">
            <label for="invite-max-uses" class="text-footnote text-ink-faint">{{ copy.invites.maxUsesLabel }}</label>
            <div class="-my-xs flex items-center">
              <UiRoundButton icon="minus" :label="copy.invites.maxUsesDown" :disabled="maxUses <= 1" data-testid="inviteNew.maxUsesDown" @click="step(-1)" />
              <input
                id="invite-max-uses"
                v-model.number="maxUses"
                type="number"
                inputmode="numeric"
                min="1"
                :max="MAX_USES"
                :aria-invalid="errors.maxUses ? true : undefined"
                :aria-describedby="errors.maxUses ? 'invite-max-uses-error' : undefined"
                class="invite-number figures w-(--size-query) min-w-0 bg-transparent text-center text-input caret-accent focus:outline-none"
                :class="errors.maxUses ? 'text-error' : 'text-ink'"
                data-testid="inviteNew.maxUses"
              />
              <UiRoundButton icon="plus" :label="copy.invites.maxUsesUp" :disabled="maxUses >= MAX_USES" data-testid="inviteNew.maxUsesUp" @click="step(1)" />
            </div>
          </div>
          <p v-if="errors.maxUses" id="invite-max-uses-error" class="text-footnote text-error" data-testid="inviteNew.maxUsesError">{{ errors.maxUses }}</p>
        </div>

        <UiField
          id="invite-expires"
          v-model="expiresOn"
          type="date"
          class="orga-date figures"
          :class="{ 'orga-date-empty': !expiresOn }"
          :min="tomorrow"
          :label="copy.invites.expiresLabel"
          :hint="copy.invites.expiresHint"
          :error="errors.expires"
          error-testid="inviteNew.expiresError"
          data-testid="inviteNew.expires"
        />

        <div class="flex flex-col gap-sm">
          <UiRowGroup>
            <label for="invite-weekend" class="flex min-h-(--size-row) items-center gap-ms px-inset text-body text-ink">
              <UiIcon name="calendar" :size="18" class="shrink-0 text-ink-faint" />
              <span class="shrink-0 text-ink-muted">{{ copy.invites.weekendLabel }}</span>
              <select
                id="invite-weekend"
                v-model="weekendId"
                :disabled="weekendId === null"
                aria-describedby="invite-weekend-hint"
                class="h-(--size-row) min-w-0 flex-1 appearance-none truncate bg-transparent text-right text-body text-ink [text-align-last:right] focus:outline-none"
                data-testid="inviteNew.weekend"
              >
                <option v-if="weekendId === null" :value="null">{{ orga.loading }}</option>
                <option v-for="w in weekendOptions" :key="w.id" :value="w.id">{{ weekendLabel(w) }}</option>
                <option :value="NO_WEEKEND">{{ copy.invites.weekendNone }}</option>
              </select>
              <UiIcon name="chevron" :size="15" bold class="-mr-xs shrink-0 rotate-90 text-ink-ghost" />
            </label>
          </UiRowGroup>
          <p id="invite-weekend-hint" class="text-caption text-ink-muted" data-testid="inviteNew.weekendHint">
            {{
              weekendId !== NO_WEEKEND
                ? copy.invites.weekendHint
                : weekendOptions.length
                  ? copy.invites.weekendNoneHint
                  : copy.invites.weekendEmpty
            }}
          </p>
        </div>

        <UiButton type="submit" block :aria-busy="busy" :disabled="busy" data-testid="inviteNew.submit">{{ copy.invites.create }}</UiButton>
        <p class="text-center text-caption text-ink-muted">{{ copy.invites.createNote }}</p>
      </form>
    </OrgaScreen>
  </div>
</template>

<style>
/* The stepper's buttons are the steppers; the platform's spin arrows go. */
.invite-number {
  -moz-appearance: textfield;
  appearance: textfield;
}
.invite-number::-webkit-inner-spin-button,
.invite-number::-webkit-outer-spin-button {
  -webkit-appearance: none;
  margin: 0;
}
</style>
