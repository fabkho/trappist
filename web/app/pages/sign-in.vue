<script setup lang="ts">
import { de } from '~/copy/de'
import { settings } from '~/copy/settings'
import { useSessionStore } from '~/stores/session'
import { useSettingsStore } from '~/stores/settings'
import wordmark from '~/assets/brand/wordmark.svg'

// The whole entry: an address, nothing else. Whether it leads to a code or to
// the invite step is the backend's answer, not a choice the member has to make
// (spec 4.1 U1).
const session = useSessionStore()
const email = ref('')

// An invite link (`/sign-in?code=STILLE26`, the QR on a weekend's handout): the
// code is kept for the signup step, which only a new address reaches (spec 4.1 U6).
session.rememberInviteFrom(useRoute().query)

// Right after she deleted her account (#21): one calm line, once.
const account = useSettingsStore()
const farewell = account.farewell
onBeforeUnmount(() => account.clearFarewell())

// A build without a usable Supabase config has nothing to sign in to, so the
// screen says what is missing instead of offering a form that cannot work.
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
  <main class="screen-inset flex min-h-dvh flex-col justify-center gap-xl bg-surface">
    <!-- The wordmark as the first thing a member sees: "Bookretreats" with the
         bow on its B (docs/brand, the bow's place on this screen: docs/DESIGN.md §6),
         "with Nina" under it as text, so it stays legible at this size. -->
    <header class="flex flex-col items-center gap-sm text-center">
      <h1 class="flex flex-col items-center gap-xs" data-testid="signIn.wordmark">
        <img :src="wordmark" :alt="de.app.name" class="h-xxl w-auto">
        <span class="text-overline font-semibold tracking-overline text-accent uppercase">{{ de.app.tagline }}</span>
      </h1>
      <p class="text-body text-balance text-ink-muted">{{ de.signIn.intro }}</p>
    </header>

    <p v-if="farewell" class="text-center text-body text-balance text-ink-muted" role="status" data-testid="signIn.farewell">
      {{ settings.farewell }}
    </p>

    <ErrorBanner v-if="configProblem" data-testid="signIn.configProblem">
      {{ configProblem }}
    </ErrorBanner>

    <!-- An empty or malformed address is the browser's to complain about, in the
         member's own language; the screen only shows what the backend says. -->
    <form v-else class="flex flex-col gap-md" @submit.prevent="submit">
      <ErrorBanner v-if="session.error" data-testid="signIn.error">{{ session.error }}</ErrorBanner>

      <TextField
        id="sign-in-email"
        v-model="email"
        :label="de.signIn.emailLabel"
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

      <AppButton type="submit" :busy="session.busy" data-testid="signIn.submit">
        {{ de.signIn.submit }}
      </AppButton>
    </form>
  </main>
</template>
