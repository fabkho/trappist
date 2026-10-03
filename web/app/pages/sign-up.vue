<script setup lang="ts">
import { de } from '~/copy/de'
import { legalPath } from '~/content/legal'
import { useSessionStore } from '~/stores/session'

// Only reached when the entry screen found no account for the address (the
// middleware sends anyone else back): the invite code and the terms are the
// last thing between a stranger and an account (spec 4.1 U2, U3).
const session = useSessionStore()
// Prefilled from an invite link the sign-in screen was opened with; still hers to change.
const inviteCode = ref(session.rememberedInvite() ?? '')
const acceptedTerms = ref(false)

// The checkbox links the app's own privacy policy (#22, `/rechtliches/datenschutz`,
// bundled, so it opens offline). It opens over the form as a sheet, so the code
// she typed is still there when she closes it; the link's address is the page.
const privacyOpen = ref(false)

// Three of the four sentences this form can raise are about the code, and the
// fourth is raised before the code is ever looked at: an unticked box owns the
// error that follows. Noting the slot at submit time keeps the sentence next to
// the thing that has to change, without the screen reading the copy.
const errorSlot = ref<'code' | 'terms'>('code')

async function submit() {
  errorSlot.value = acceptedTerms.value ? 'code' : 'terms'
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
      <h1 class="font-serif text-title font-medium text-ink italic">{{ de.signUp.title }}</h1>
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
        :error="errorSlot === 'code' ? (session.error ?? undefined) : undefined"
        error-testid="signUp.error"
        type="text"
        autocomplete="off"
        autocapitalize="characters"
        autocorrect="off"
        spellcheck="false"
        enterkeyhint="go"
        required
        data-testid="signUp.inviteCode"
      />

      <AppCheckbox v-model="acceptedTerms" data-testid="signUp.terms">
        <span>{{ de.signUp.terms.before }}</span
        ><a
          :href="legalPath('datenschutz')"
          class="text-accent underline"
          data-testid="signUp.privacy"
          @click.prevent="privacyOpen = true"
          >{{
          de.signUp.terms.privacy
        }}</a
        ><span>{{ de.signUp.terms.after }}</span>
      </AppCheckbox>

      <p
        v-if="errorSlot === 'terms' && session.error"
        class="text-caption text-error"
        data-testid="signUp.error"
      >
        {{ session.error }}
      </p>

      <AppButton type="submit" :busy="session.busy" data-testid="signUp.submit">
        {{ de.signUp.submit }}
      </AppButton>
    </form>

    <AppButton
      tone="tertiary"
      :block="false"
      class="self-center"
      data-testid="signUp.changeEmail"
      @click="changeEmail"
    >
      {{ de.signUp.changeEmail }}
    </AppButton>

    <SettingsLegalSheet v-model:open="privacyOpen" slug="datenschutz" />
  </main>
</template>
