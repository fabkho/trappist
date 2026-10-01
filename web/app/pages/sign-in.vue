<script setup lang="ts">
import { de } from '~/copy/de'
import { useSessionStore } from '~/stores/session'

// The whole entry: an address, nothing else. Whether it leads to a code or to
// the invite step is the backend's answer, not a choice the member has to make
// (spec 4.1 U1).
const session = useSessionStore()
const email = ref('')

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
    <header class="flex flex-col items-center gap-sm text-center">
      <h1 class="font-serif text-display tracking-display text-ink">{{ de.app.name }}</h1>
      <p class="text-body text-ink-muted">{{ de.signIn.intro }}</p>
    </header>

    <p
      v-if="configProblem"
      class="rounded-md bg-error-soft px-md py-sm text-center text-caption text-ink"
      data-testid="signIn.configProblem"
    >
      {{ configProblem }}
    </p>

    <!-- An empty or malformed address is the browser's to complain about, in the
         member's own language; the screen only shows what the backend says. -->
    <form v-else class="flex flex-col gap-md" @submit.prevent="submit">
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

      <p v-if="session.error" class="text-caption text-error" data-testid="signIn.error">
        {{ session.error }}
      </p>

      <PrimaryButton :busy="session.busy" data-testid="signIn.submit">
        {{ de.signIn.submit }}
      </PrimaryButton>
    </form>
  </main>
</template>
