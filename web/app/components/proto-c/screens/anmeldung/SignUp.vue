<script setup lang="ts">
import { de } from '~/copy/de'
import { myEmail } from '../../data'
import { useVariantClasses } from '../../variants'
import Button from '../../kit/Button.vue'
import Checkbox from '../../kit/Checkbox.vue'
import TextField from '../../kit/TextField.vue'
import AuthShell from './AuthShell.vue'

/**
 * `app/pages/sign-up.vue`: only reached when the address has no account. Shown
 * with a code the gate does not know — the sentence is the one `app/data/auth.ts`
 * raises for `invite_code_invalid`.
 */
const WRONG_CODE = 'Diesen Einladungscode kennen wir nicht.'

const { heading, prose } = useVariantClasses()
</script>

<template>
  <AuthShell>
    <header class="flex flex-col gap-sm">
      <h1 class="text-title font-medium text-ink" :class="heading">{{ de.signUp.title }}</h1>
      <p class="text-body text-ink-muted" :class="prose">
        {{ de.signUp.intro(myEmail) }} {{ de.signUp.hint }}
      </p>
    </header>

    <div class="flex flex-col gap-md">
      <TextField
        :label="de.signUp.inviteLabel"
        value="RETREAT25"
        :placeholder="de.signUp.invitePlaceholder"
        :error="WRONG_CODE"
      />

      <Checkbox checked>
        <span>{{ de.signUp.terms.before }}</span
        ><span class="text-accent underline">{{ de.signUp.terms.privacy }}</span
        ><span>{{ de.signUp.terms.after }}</span>
      </Checkbox>

      <Button tone="primary">{{ de.signUp.submit }}</Button>
      <Button tone="tertiary">{{ de.signUp.changeEmail }}</Button>
    </div>
  </AuthShell>
</template>
