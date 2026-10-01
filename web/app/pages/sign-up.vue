<script setup lang="ts">
import { de } from '~/copy/de'
import { useSessionStore } from '~/stores/session'

// Only reached when the entry screen found no account for the address (the
// middleware sends anyone else back): the invite code and the terms are the
// last thing between a stranger and an account (spec 4.1 U2, U3).
const session = useSessionStore()
const inviteCode = ref('')
const acceptedTerms = ref(false)

// Trappist's own legal pages are #22. Until they exist the checkbox links the
// bookretreats site the retreats — and these members — come from.
const TERMS_URL = 'https://bookretreats.de/imprint'
const PRIVACY_URL = 'https://bookretreats.de/privacy'

async function submit() {
  const next = await session.submitSignUp({
    inviteCode: inviteCode.value,
    acceptedTerms: acceptedTerms.value,
  })
  if (next === 'verify') await navigateTo('/verify')
}

async function changeEmail() {
  session.changeEmail()
  await navigateTo('/sign-in')
}
</script>

<template>
  <main class="screen-inset flex min-h-dvh flex-col justify-center gap-xl bg-surface">
    <header class="flex flex-col gap-sm">
      <h1 class="font-serif text-title text-ink">{{ de.signUp.title }}</h1>
      <p class="text-body text-ink-muted">
        {{ de.signUp.intro(session.signUpEmail ?? '') }} {{ de.signUp.hint }}
      </p>
    </header>

    <form class="flex flex-col gap-md" @submit.prevent="submit">
      <TextField
        id="sign-up-invite-code"
        v-model="inviteCode"
        :label="de.signUp.inviteLabel"
        :placeholder="de.signUp.invitePlaceholder"
        :hint="de.signUp.inviteHint"
        type="text"
        autocomplete="off"
        autocapitalize="characters"
        autocorrect="off"
        spellcheck="false"
        enterkeyhint="go"
        required
        data-testid="signUp.inviteCode"
      />

      <label class="flex min-h-(--size-touch) items-start gap-sm py-xs">
        <input
          v-model="acceptedTerms"
          type="checkbox"
          class="mt-xs size-lg shrink-0 accent-accent"
          data-testid="signUp.terms"
        />
        <span class="text-caption text-ink-muted">
          <span>{{ de.signUp.terms.before }}</span>
          <a :href="TERMS_URL" target="_blank" rel="noopener" class="text-accent underline">
            {{ de.signUp.terms.terms }}
          </a>
          <span>{{ de.signUp.terms.between }}</span>
          <a :href="PRIVACY_URL" target="_blank" rel="noopener" class="text-accent underline">
            {{ de.signUp.terms.privacy }}
          </a>
          <span>{{ de.signUp.terms.after }}</span>
        </span>
      </label>

      <p v-if="session.error" class="text-caption text-error" data-testid="signUp.error">
        {{ session.error }}
      </p>

      <PrimaryButton :busy="session.busy" data-testid="signUp.submit">
        {{ de.signUp.submit }}
      </PrimaryButton>
    </form>

    <button
      type="button"
      class="min-h-(--size-touch) text-label text-accent"
      data-testid="signUp.changeEmail"
      @click="changeEmail"
    >
      {{ de.signUp.changeEmail }}
    </button>
  </main>
</template>
