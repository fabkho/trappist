<script setup lang="ts">
import { profileEditCopy } from '~/copy/profileEdit'
import { useProfileStore } from '~/stores/profile'

/**
 * „Einladungscode einlösen“, the sheet of that row on Profil bearbeiten (SPEC.md §4.2): a question in the serif,
 * the field with its lit rule, the pill beside it. Another volume's code adds that volume at once; success and
 * refusals stand under it in the database's German. Not for the host, who is at every volume (the page leaves
 * the row out).
 */
const copy = profileEditCopy.sheets.invite
const profileStore = useProfileStore()

const code = ref('')
const busy = ref(false)
const error = ref<string | null>(null)
const added = ref<string | null>(null)

watch(code, () => {
  error.value = null
})

async function redeem() {
  if (busy.value) return
  added.value = null
  error.value = null
  if (!code.value.trim()) {
    error.value = copy.missing
    return
  }
  busy.value = true
  try {
    const result = await profileStore.redeemInvite(code.value)
    if (result.error !== null) {
      error.value = result.error
      return
    }
    added.value = copy.added(result.data.volume)
    code.value = ''
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="flex flex-col gap-md pt-xs pb-lg">
    <h3 class="book-title text-callout">{{ copy.hint }}</h3>

    <form class="flex items-end gap-ms" novalidate @submit.prevent="redeem">
      <div class="min-w-0 flex-1">
        <UiField
          id="profile-edit-redeem"
          v-model="code"
          :label="copy.label"
          :error="error"
          error-testid="profileEdit.redeemError"
          :placeholder="copy.placeholder"
          autocapitalize="characters"
          autocomplete="off"
          autocorrect="off"
          spellcheck="false"
          enterkeyhint="go"
          data-autofocus
          data-testid="profileEdit.redeemCode"
        />
      </div>
      <UiButton type="submit" tone="quiet" size="md" :disabled="busy" data-testid="profileEdit.redeemSubmit">
        {{ copy.submit }}
      </UiButton>
    </form>

    <p v-if="added" class="text-caption text-ink" role="status" data-testid="profileEdit.redeemDone">{{ added }}</p>
  </div>
</template>
