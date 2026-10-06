<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { wizardCopy as copy } from '~/copy/wizard'
import { useProfileStore } from '~/stores/profile'
import CButton from '../ui/CButton.vue'
import CField from '../ui/CField.vue'
import CRow from '../ui/CRow.vue'
import CRowGroup from '../ui/CRowGroup.vue'

/**
 * "Deine Wochenenden" on Profil bearbeiten in layout C: her weekends as Libellus' grouped rows
 * (the calendar mark, the title), and the invite code as the one raised card on the screen —
 * a question in the serif, Libellus' field with its lit rule, and the pill beside it. Success
 * and refusals stand under it in the database's German, as the original has them.
 *
 * The logic is components/profile/ProfileRedeemInvite.vue's, unchanged, test ids included.
 */
const profileStore = useProfileStore()
const weekends = computed(() => profileStore.profile?.weekends ?? [])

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
    error.value = copy.redeem.missing
    return
  }
  busy.value = true
  try {
    const result = await profileStore.redeemInvite(code.value)
    if (result.error !== null) {
      error.value = result.error
      return
    }
    added.value = copy.redeem.added(result.data.title)
    code.value = ''
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section aria-labelledby="profile-edit-weekends" data-testid="profileEdit.weekends">
    <div class="flex h-(--size-touch) items-center justify-between">
      <h2 id="profile-edit-weekends" class="eyebrow">{{ copy.redeem.title }}</h2>
      <span v-if="weekends.length" class="eyebrow text-ink-faint">{{ weekends.length }}</span>
    </div>

    <CRowGroup v-if="weekends.length">
      <CRow
        v-for="weekend in weekends"
        :key="weekend.id"
        icon="calendar"
        :label="weekend.title"
        data-testid="profileEdit.weekend"
      />
    </CRowGroup>
    <p v-else class="text-subhead text-ink-muted" data-testid="profileEdit.weekendsNone">{{ copy.redeem.none }}</p>

    <div class="mt-ms flex flex-col gap-ms rounded-lg bg-surface-raised p-inset shadow-raised edge-faint">
      <h3 class="book-title text-callout">{{ copy.redeem.hint }}</h3>

      <form class="flex items-end gap-ms" novalidate @submit.prevent="redeem">
        <div class="min-w-0 flex-1">
          <CField
            id="profile-edit-redeem"
            v-model="code"
            :label="copy.redeem.label"
            :error="error"
            error-testid="profileEdit.redeemError"
            :placeholder="copy.redeem.placeholder"
            autocapitalize="characters"
            autocomplete="off"
            autocorrect="off"
            spellcheck="false"
            enterkeyhint="go"
            data-testid="profileEdit.redeemCode"
          />
        </div>
        <CButton type="submit" tone="quiet" size="md" :disabled="busy" data-testid="profileEdit.redeemSubmit">
          {{ copy.redeem.submit }}
        </CButton>
      </form>

      <p v-if="added" class="text-caption text-ink" role="status" data-testid="profileEdit.redeemDone">{{ added }}</p>
    </div>
  </section>
</template>
