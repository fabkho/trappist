<script setup lang="ts">
import { de } from '~/copy/de'
import { legalPath } from '~/content/legal'
import { useSessionStore } from '~/stores/session'

// Only reached when the entry screen found no account for the address (the
// middleware sends anyone else back): the invite code and the terms are the
// last thing between a stranger and an account (spec 4.1 U2, U3).
//
// The same way in as Anmelden (AuthFrame): the wall, the veil, the wordmark; then the
// screen's eyebrow, the address it is about, the code as one field with its rule, the box
// for the privacy policy and the ink pill. "Andere E-Mail" is the way out at the foot.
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
  <AuthFrame screen="signUp">
    <div class="flex flex-col gap-sm">
      <h2 class="eyebrow" data-testid="signUp.title">{{ de.signUp.title }}</h2>
      <p class="text-subhead text-balance text-ink-muted">
        {{ de.signUp.intro(session.signUpEmail ?? '') }} {{ de.signUp.hint }}
      </p>
    </div>

    <form class="flex flex-col gap-md" @submit.prevent="submit">
      <UiField
        id="sign-up-invite-code"
        v-model="inviteCode"
        :label="de.signUp.inviteLabel"
        :placeholder="de.signUp.invitePlaceholder"
        :hint="de.signUp.inviteHint"
        :error="errorSlot === 'code' ? session.error : undefined"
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
          class="text-ink underline decoration-ink-ghost underline-offset-4"
          data-testid="signUp.privacy"
          @click.prevent="privacyOpen = true"
          >{{ de.signUp.terms.privacy }}</a
        ><span>{{ de.signUp.terms.after }}</span>
      </AppCheckbox>

      <p v-if="errorSlot === 'terms' && session.error" class="text-footnote text-error" role="alert" data-testid="signUp.error">
        {{ session.error }}
      </p>

      <UiButton type="submit" block :disabled="session.busy" :aria-busy="session.busy" data-testid="signUp.submit">
        {{ de.signUp.submit }}
      </UiButton>
    </form>

    <template #footer>
      <button
        type="button"
        class="min-h-(--size-touch) px-md text-ink underline decoration-ink-ghost underline-offset-4"
        data-testid="signUp.changeEmail"
        @click="changeEmail"
      >
        {{ de.signUp.changeEmail }}
      </button>
    </template>

    <SettingsLegalSheet v-model:open="privacyOpen" slug="datenschutz" />
  </AuthFrame>
</template>
