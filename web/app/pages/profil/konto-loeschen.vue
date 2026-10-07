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
//
// Layout C (docs/design-sketches/sicherheit): the round back button and the large title; what
// happens as one row group, a mark beside each line; "Das lässt sich nicht rückgängig machen."
// in `error` under it; the export as a row; the field; the danger pill alone at the foot, off
// until the word stands.
definePageMeta({ layout: 'tabs', pushParent: '/profil/einstellungen' })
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

/** A mark beside each line of what happens: profile, connections, messages, signing out. */
const MARKS = ['trash', 'people', 'chat', 'signOut'] as const
</script>

<template>
  <div data-testid="deleteAccount.screen">
    <UiTopBar :back-label="settings.delete.back" back-testid="deleteAccount.back" @back="cancel" />

    <header class="pt-bar">
      <h1 class="text-large-title" data-testid="deleteAccount.title">{{ settings.delete.title }}</h1>
      <p class="mt-xs text-body text-ink-muted">{{ settings.delete.lead }}</p>
    </header>

    <div class="flex flex-col gap-xl pt-lg">
      <section>
        <ul class="what overflow-hidden rounded-md bg-fill edge-faint" data-testid="deleteAccount.what">
          <li v-for="(line, index) in settings.delete.what" :key="line" class="what-line relative flex gap-ms px-inset py-ms">
            <UiIcon :name="MARKS[index] ?? 'trash'" :size="18" class="mt-xxs shrink-0 text-ink-faint" />
            <span class="text-subhead text-ink">{{ line }}</span>
          </li>
        </ul>
        <p class="pt-sm text-caption text-error" data-testid="deleteAccount.final">{{ settings.delete.final }}</p>
      </section>

      <section aria-labelledby="delete-export">
        <div class="flex h-(--size-touch) items-center">
          <h2 id="delete-export" class="eyebrow">{{ settings.delete.exportFirst }}</h2>
        </div>
        <UiRowGroup>
          <UiRow
            as="button"
            icon="download"
            :label="settings.delete.exportLink"
            :aria-busy="store.exportBusy || undefined"
            :disabled="store.exportBusy"
            data-testid="deleteAccount.export"
            @click="store.exportData()"
          >
            <span v-if="store.exportBusy" class="spin" aria-hidden="true" />
          </UiRow>
        </UiRowGroup>
        <p
          v-if="store.exportError || store.exportedAs"
          class="pt-sm text-caption"
          :class="store.exportError ? 'text-error' : 'text-ink-faint'"
          role="status"
          data-testid="deleteAccount.exportLine"
        >
          {{ store.exportError ?? settings.account.exported(store.exportedAs ?? '') }}
        </p>
      </section>

      <form class="flex flex-col gap-lg" novalidate @submit.prevent="remove">
        <UiField
          id="delete-confirm"
          v-model="typed"
          :label="settings.delete.confirmLabel"
          :hint="settings.delete.confirmHint"
          :placeholder="settings.delete.confirmWord"
          type="text"
          autocomplete="off"
          autocapitalize="characters"
          autocorrect="off"
          spellcheck="false"
          enterkeyhint="done"
          data-testid="deleteAccount.confirm"
        />

        <ErrorBanner v-if="store.deleteError" data-testid="deleteAccount.error">{{ store.deleteError }}</ErrorBanner>

        <!-- Alone at the foot, the danger pill; Abbrechen quiet under it. -->
        <div class="flex flex-col gap-xs">
          <UiButton
            type="submit"
            tone="danger"
            block
            :disabled="!confirmed || store.deleteBusy"
            :aria-busy="store.deleteBusy || undefined"
            data-testid="deleteAccount.submit"
          >
            {{ settings.delete.submit }}
          </UiButton>
          <UiButton tone="plain" block data-testid="deleteAccount.cancel" @click="cancel">
            {{ settings.delete.cancel }}
          </UiButton>
        </div>
      </form>
    </div>
  </div>
</template>

<style scoped>
/* The rows' hairline, inset under the text (UiRow's divider). */
.what-line + .what-line::before {
  position: absolute;
  top: 0;
  right: 0;
  left: var(--spacing-inset);
  height: var(--stroke-hairline);
  background: var(--color-hairline);
  content: '';
}

/* The export on its way (Einstellungen' spinner). */
.spin {
  width: var(--spacing-md);
  height: var(--spacing-md);
  flex-shrink: 0;
  border-radius: var(--radius-pill);
  border: var(--stroke-rule) solid var(--color-hairline-strong);
  border-top-color: var(--color-ink);
  animation: delete-spin 0.8s linear infinite;
}
@keyframes delete-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
