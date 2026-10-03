<script setup lang="ts">
import { settings } from '~/copy/settings'
import { useSettingsStore } from '~/stores/settings'

// "Konto löschen" (spec 4.5, #21): a pushed screen behind the settings' last
// row. It says exactly what happens, offers the export first, and only then
// asks: she types LÖSCHEN (any case; a typed word works with every keyboard and
// screen reader, a timed hold does not). Then "Konto endgültig löschen" →
// `deleteAccount()` (photo, database, local sign-out) → `/sign-in`, where a
// calm line says goodbye. A refusal (offline, the last organizer) stays here
// with its sentence; nothing is gone then but, at most, her photo.
definePageMeta({ layout: 'tabs', pageTransition: { name: 'push', mode: 'out-in' } })
useHead({ title: settings.delete.title })

const store = useSettingsStore()
const typed = ref('')

const confirmed = computed(
  () => typed.value.trim().toLocaleUpperCase('de-DE') === settings.delete.confirmWord,
)

onMounted(() => (store.deleteError = null))

async function remove() {
  if (!confirmed.value || store.deleteBusy) return
  if (await store.deleteAccount()) await navigateTo('/sign-in', { replace: true })
}

const cancel = () => navigateTo('/profil/einstellungen')
</script>

<template>
  <div data-testid="deleteAccount.screen">
    <ShellNavBar :title="settings.delete.title" back-to="/profil/einstellungen" :back-label="settings.delete.back" />

    <div class="flex flex-col gap-lg">
      <AppCard class="flex flex-col gap-sm">
        <p class="text-body text-ink">{{ settings.delete.lead }}</p>
        <ul class="flex list-disc flex-col gap-xs pl-lg text-body text-ink-muted marker:text-ink-faint" data-testid="deleteAccount.what">
          <li v-for="line in settings.delete.what" :key="line">{{ line }}</li>
        </ul>
        <p class="text-body font-semibold text-error" data-testid="deleteAccount.final">{{ settings.delete.final }}</p>
      </AppCard>

      <section class="flex flex-col gap-xs">
        <SectionLabel>{{ settings.delete.exportFirst }}</SectionLabel>
        <div class="flex items-center gap-sm">
          <AppButton
            tone="secondary"
            :busy="store.exportBusy"
            data-testid="deleteAccount.export"
            @click="store.exportData()"
          >
            {{ settings.delete.exportLink }}
          </AppButton>
        </div>
        <p
          v-if="store.exportError || store.exportedAs"
          class="text-caption"
          :class="store.exportError ? 'text-error' : 'text-ink-muted'"
          role="status"
          data-testid="deleteAccount.exportLine"
        >
          {{ store.exportError ?? settings.account.exported(store.exportedAs ?? '') }}
        </p>
      </section>

      <form class="flex flex-col gap-md" novalidate @submit.prevent="remove">
        <TextField
          id="delete-confirm"
          v-model="typed"
          :label="settings.delete.confirmLabel"
          :hint="settings.delete.confirmHint"
          type="text"
          autocomplete="off"
          autocapitalize="characters"
          autocorrect="off"
          spellcheck="false"
          enterkeyhint="done"
          data-testid="deleteAccount.confirm"
        />

        <ErrorBanner v-if="store.deleteError" data-testid="deleteAccount.error">{{ store.deleteError }}</ErrorBanner>

        <AppButton tone="secondary" data-testid="deleteAccount.cancel" @click="cancel">
          {{ settings.delete.cancel }}
        </AppButton>

        <!-- Alone at the foot, in `error` (docs/DESIGN.md §6). -->
        <AppButton
          type="submit"
          tone="destructive"
          class="mt-lg"
          :disabled="!confirmed"
          :busy="store.deleteBusy"
          data-testid="deleteAccount.submit"
        >
          {{ settings.delete.submit }}
        </AppButton>
      </form>
    </div>
  </div>
</template>
