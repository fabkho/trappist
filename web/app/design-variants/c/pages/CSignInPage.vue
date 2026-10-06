<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { de } from '~/copy/de'
import { legalPath } from '~/content/legal'
import { settings } from '~/copy/settings'
import { useSessionStore } from '~/stores/session'
import { useSettingsStore } from '~/stores/settings'
import CAuthFrame from '../auth/CAuthFrame.vue'
import CButton from '../ui/CButton.vue'
import CField from '../ui/CField.vue'
import CIcon from '../ui/CIcon.vue'

// Anmelden in layout C: Libellus' way in (CAuthFrame) — the wall of cloth behind the veil, the
// lamp's glow, the serif wordmark with "with Nina" under it; then the screen's eyebrow, one
// field with its rule, the lit pill, and the line that says what happens next beside the mail
// mark. Rechtliches at the foot, where Libellus puts the way to the other screen.
//
// The whole entry: an address, nothing else. Whether it leads to a code or to the invite step
// is the backend's answer, not a choice the member has to make (spec 4.1 U1).
// The logic is pages/sign-in.vue's, unchanged.
useHead({ title: de.app.name })

const session = useSessionStore()
const email = ref('')

// An invite link (`/sign-in?code=STILLE26`, the QR on a weekend's handout): the code is kept
// for the signup step, which only a new address reaches (spec 4.1 U6).
session.rememberInviteFrom(useRoute().query)

// Right after she deleted her account (#21): one calm line, once.
const account = useSettingsStore()
const farewell = account.farewell
onBeforeUnmount(() => account.clearFarewell())

// A build without a usable Supabase config has nothing to sign in to, so the screen says what
// is missing instead of offering a form that cannot work.
const config = parseAppConfig(useRuntimeConfig().public)
const configProblem = computed(() => {
  if (config.ok) return null
  return config.problem.kind === 'missing'
    ? de.signIn.configMissing(config.problem.key)
    : de.signIn.configInvalidUrl(config.problem.value)
})

async function submit() {
  const next = await session.submitEmail(email.value)
  if (next === 'verify') await navigateTo('/verify')
  if (next === 'signUp') await navigateTo('/sign-up')
}
</script>

<template>
  <CAuthFrame screen="signIn">
    <h1 class="eyebrow" data-testid="signIn.title">Anmelden</h1>

    <p
      v-if="farewell"
      class="rounded-md bg-fill p-md text-center text-caption text-ink-muted"
      role="status"
      data-testid="signIn.farewell"
    >
      {{ settings.farewell }}
    </p>

    <p v-if="configProblem" class="rounded-md bg-error-soft p-md text-caption text-error" data-testid="signIn.configProblem">
      {{ configProblem }}
    </p>

    <!-- An empty or malformed address is the browser's to complain about, in the member's own
         language; the screen only shows what the backend says. -->
    <form v-else class="flex flex-col gap-md" novalidate @submit.prevent="submit">
      <CField
        id="sign-in-email"
        v-model="email"
        :label="de.signIn.emailLabel"
        :error="session.error"
        error-testid="signIn.error"
        :placeholder="de.signIn.emailPlaceholder"
        type="email"
        inputmode="email"
        autocomplete="email"
        autocapitalize="off"
        autocorrect="off"
        spellcheck="false"
        enterkeyhint="go"
        required
        data-testid="signIn.email"
      />

      <CButton type="submit" block :disabled="session.busy" data-testid="signIn.submit">
        {{ de.signIn.submit }}
      </CButton>

      <p class="text-center text-caption text-balance text-ink-faint">
        <CIcon name="mail" :size="16" class="mr-xs inline-block align-text-bottom" />
        {{ de.signIn.intro }}
      </p>
    </form>

    <template #footer>
      Mit dem Einladungscode deines Wochenendes kommst du dazu.
      <NuxtLink
        :to="legalPath('datenschutz')"
        class="text-ink underline decoration-ink-ghost underline-offset-4"
        data-testid="signIn.privacy"
      >
        {{ settings.legal.privacy }}
      </NuxtLink>
    </template>
  </CAuthFrame>
</template>
