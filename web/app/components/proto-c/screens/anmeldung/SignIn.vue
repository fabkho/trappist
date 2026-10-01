<script setup lang="ts">
import { de } from '~/copy/de'
import { myEmail } from '../../data'
import Button from '../../kit/Button.vue'
import TextField from '../../kit/TextField.vue'
import AuthShell from './AuthShell.vue'
import Wordmark from './Wordmark.vue'

/**
 * `app/pages/sign-in.vue`: one address, nothing else. Shown here with the
 * address typed and the generic failure sentence from `app/data/auth.ts`
 * standing over the form, so field, error and button are legible at once.
 */
const FAILED = 'Da ist etwas schiefgegangen. Bitte versuch es noch einmal.'
</script>

<template>
  <AuthShell>
    <Wordmark />

    <div class="flex flex-col gap-md">
      <p class="rounded-md bg-error-soft px-md py-sm text-center text-caption text-ink">{{ FAILED }}</p>

      <TextField
        :label="de.signIn.emailLabel"
        :value="myEmail"
        :placeholder="de.signIn.emailPlaceholder"
        state="focus"
      />

      <Button tone="primary">{{ de.signIn.submit }}</Button>
    </div>
  </AuthShell>
</template>
