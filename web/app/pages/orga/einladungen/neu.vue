<script setup lang="ts">
import { orga } from '~/copy/orga'
import { orgaContent as copy } from '~/copy/orga-content'
import { translateAdminError } from '~/data/admin'
import { useOrgaContentStore } from '~/stores/orga-content'
import ContentIcon from '~/components/orga/content/ContentIcon.vue'
import { addDays, endOfDayInGermany, todayIso } from '~/components/orga/content/format'

// Neuer Code (SPEC.md §4.6, #24; Orga prototype C "Neuer Code"): Bezeichnung,
// the code (empty: the database makes a readable one, `STILLE26`), how often it
// may be used, optionally an expiry, and the weekend it belongs to: whoever
// signs up with it, or redeems it in her profile, gets that weekend. The weekend
// is the normal choice and comes preselected (`?wochenende=<id>` from a
// weekend's page, else the first one offered); "Ohne Wochenende (nur für die
// Orga)" is the explicit exception, for onboarding another admin. The device checks the
// database's rules with the data layer's sentences, the database checks them
// again (a taken code is only known there). Once made, the code opens with its
// QR code in place of this screen.
definePageMeta({ layout: 'tabs', pageTransition: { name: 'push', mode: 'out-in' } })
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

const stepClass =
  'flex size-(--size-touch) items-center justify-center rounded-pill bg-surface-low text-ink focus-visible:outline-2 focus-visible:outline-accent disabled:text-ink-faint'
</script>

<template>
  <div data-testid="inviteNew.screen">
    <ShellNavBar :title="copy.invites.newTitle" back-to="/orga/einladungen" :back-label="copy.invites.title" />

    <form class="flex flex-col gap-md" novalidate @submit.prevent="submit">
      <p class="text-body text-ink-muted">{{ copy.invites.newLead }}</p>
      <ErrorBanner v-if="errors.form" data-testid="inviteNew.error">{{ errors.form }}</ErrorBanner>

      <TextField
        id="invite-label"
        v-model="label"
        :label="copy.invites.labelLabel"
        :placeholder="copy.invites.labelPlaceholder"
        :error="errors.label"
        error-testid="inviteNew.labelError"
        maxlength="80"
        data-testid="inviteNew.label"
      />
      <TextField
        id="invite-code"
        v-model="code"
        :label="copy.invites.codeLabel"
        :placeholder="copy.invites.codePlaceholder"
        :hint="copy.invites.codeHint"
        :error="errors.code"
        error-testid="inviteNew.codeError"
        maxlength="32"
        autocapitalize="characters"
        autocorrect="off"
        autocomplete="off"
        spellcheck="false"
        class="font-semibold tracking-overline uppercase placeholder:font-regular placeholder:tracking-normal placeholder:normal-case"
        data-testid="inviteNew.code"
      />

      <!-- Wie oft nutzbar: a stepper around a number field (1 to 1000). -->
      <div class="flex flex-col gap-xs">
        <FieldLabel input-id="invite-max-uses">{{ copy.invites.maxUsesLabel }}</FieldLabel>
        <div class="flex items-center gap-sm">
          <button type="button" :class="stepClass" :disabled="maxUses <= 1" :aria-label="copy.invites.maxUsesDown" data-testid="inviteNew.maxUsesDown" @click="step(-1)">
            <ContentIcon name="minus" size="sm" />
          </button>
          <input
            id="invite-max-uses"
            v-model.number="maxUses"
            type="number"
            inputmode="numeric"
            min="1"
            :max="MAX_USES"
            :aria-invalid="errors.maxUses ? true : undefined"
            :aria-describedby="errors.maxUses ? 'invite-max-uses-error' : undefined"
            class="invite-number h-(--size-field) w-full min-w-0 flex-1 rounded-md bg-surface-lowest px-input-h text-center text-body text-ink tabular-nums focus:border-(length:--stroke-focus) focus:border-accent focus:outline-none"
            :class="errors.maxUses ? 'border-(length:--stroke-focus) border-error' : 'border-(length:--stroke-hairline) border-outline'"
            data-testid="inviteNew.maxUses"
          />
          <button type="button" :class="stepClass" :disabled="maxUses >= MAX_USES" :aria-label="copy.invites.maxUsesUp" data-testid="inviteNew.maxUsesUp" @click="step(1)">
            <ContentIcon name="plus" size="sm" />
          </button>
        </div>
        <p v-if="errors.maxUses" id="invite-max-uses-error" class="text-caption text-error" data-testid="inviteNew.maxUsesError">{{ errors.maxUses }}</p>
      </div>

      <TextField
        id="invite-expires"
        v-model="expiresOn"
        type="date"
        :min="tomorrow"
        :label="copy.invites.expiresLabel"
        :hint="copy.invites.expiresHint"
        :error="errors.expires"
        error-testid="inviteNew.expiresError"
        data-testid="inviteNew.expires"
      />

      <div class="flex flex-col gap-xs">
        <FieldLabel input-id="invite-weekend">{{ copy.invites.weekendLabel }}</FieldLabel>
        <div class="relative">
          <select
            id="invite-weekend"
            v-model="weekendId"
            :disabled="weekendId === null"
            aria-describedby="invite-weekend-hint"
            class="h-(--size-field) w-full appearance-none truncate rounded-md border-(length:--stroke-hairline) border-outline bg-surface-lowest pr-xxl pl-input-h text-body text-ink focus:border-(length:--stroke-focus) focus:border-accent focus:outline-none"
            data-testid="inviteNew.weekend"
          >
            <option v-if="weekendId === null" :value="null">{{ orga.loading }}</option>
            <option v-for="w in weekendOptions" :key="w.id" :value="w.id">{{ w.title }}</option>
            <option :value="NO_WEEKEND">{{ copy.invites.weekendNone }}</option>
          </select>
          <span class="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-input-h text-ink-faint" aria-hidden="true">
            <ContentIcon name="chevronRight" size="sm" class="rotate-90" />
          </span>
        </div>
        <p id="invite-weekend-hint" class="text-caption text-ink-faint" data-testid="inviteNew.weekendHint">
          {{
            weekendId !== NO_WEEKEND
              ? copy.invites.weekendHint
              : weekendOptions.length
                ? copy.invites.weekendNoneHint
                : copy.invites.weekendEmpty
          }}
        </p>
      </div>

      <p class="text-caption text-ink-faint">{{ copy.invites.createNote }}</p>
      <AppButton type="submit" :busy="busy" data-testid="inviteNew.submit">{{ copy.invites.create }}</AppButton>
    </form>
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
