<script setup lang="ts">
import { settings } from '~/copy/settings'
import { LEGAL_SLUGS, legalPath } from '~/content/legal'
import { NOTIFICATION_KINDS, type NotificationKind } from '~/data/notifications'
import { push as pushCopy } from '~/copy/push'
import { useOrgaStore } from '~/stores/orga'
import { usePushStore } from '~/stores/push'
import { useSessionStore } from '~/stores/session'
import { useSettingsStore } from '~/stores/settings'

// Einstellungen (spec 4.5, #21, #22; prototype V4 "Einstellungen"): grouped rows
// on cards. Benachrichtigungen (three switches, optimistic), Konto (address,
// edit, blocked members, the data export), for an admin who is not the host
// Sichtbarkeit ("Für Mitglieder sichtbar", optimistic), Rechtliches (the in-app legal
// pages), "Abmelden", and "Konto löschen" alone at the foot in `error`
// (docs/DESIGN.md §6). This file is `einstellungen/index.vue` so that
// `einstellungen/blockiert.vue` is a page of its own, not a child of this one.
definePageMeta({ layout: 'tabs', pageTransition: { name: 'push', mode: 'out-in' } })
useHead({ title: settings.title })

const session = useSessionStore()
const store = useSettingsStore()
const push = usePushStore()
const orga = useOrgaStore()

// Only an admin may hide her profile, and never the host: members must reach her.
const canHide = computed(() => orga.isAdmin && !orga.isHost)
watch(
  canHide,
  (can) => {
    if (can) void store.loadHidden()
  },
  { immediate: true },
)

onMounted(() => {
  void store.loadPrefs()
  void push.refresh()
  // The legal pages load with this one, so they open offline even on a device
  // whose service worker has not cached the app yet (and in dev, where there is none).
  for (const slug of LEGAL_SLUGS) void preloadRouteComponents(legalPath(slug))
})

const icons: Record<NotificationKind, { shell?: 'inbox'; own?: 'heart' | 'check' }> = {
  requests: { own: 'heart' },
  messages: { shell: 'inbox' },
  accepts: { own: 'check' },
}

const failedSentence = computed(() =>
  store.prefFailed ? settings.notifications.saveFailed(settings.notifications.labels[store.prefFailed]) : null,
)

const exportLine = computed(() => {
  if (store.exportBusy) return settings.account.exporting
  if (store.exportError) return store.exportError
  if (store.exportedAs) return settings.account.exported(store.exportedAs)
  return settings.account.exportHint
})

async function signOut() {
  await session.signOut()
  await navigateTo('/sign-in')
}

const toDelete = () => navigateTo('/profil/konto-loeschen')

const legalRows = [
  { slug: 'datenschutz', label: settings.legal.privacy, icon: 'lock', testid: 'settings.privacy' },
  { slug: 'nutzungsbedingungen', label: settings.legal.terms, icon: 'doc', testid: 'settings.terms' },
  { slug: 'impressum', label: settings.legal.imprint, icon: 'book', testid: 'settings.imprint' },
] as const

const rowClass = 'flex min-h-(--size-row-min) items-center gap-md px-card py-sm'
const linkClass = `${rowClass} focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent`
</script>

<template>
  <div>
    <ShellNavBar :title="settings.title" back-to="/profil" :back-label="settings.back" />

    <div class="flex flex-col gap-lg">
      <!-- Benachrichtigungen -->
      <section class="flex flex-col gap-sm" data-testid="settings.notifications" :data-status="store.prefsStatus">
        <SectionLabel>{{ settings.notifications.heading }}</SectionLabel>

        <!-- Push on this device (#18), above the switches. -->
        <SettingsPushDevice />

        <div v-if="store.prefsStatus === 'error'" class="flex flex-col gap-sm">
          <ErrorBanner data-testid="settings.prefsError">{{ settings.notifications.loadFailed }}</ErrorBanner>
          <AppButton tone="secondary" data-testid="settings.prefsRetry" @click="store.loadPrefs()">
            {{ settings.notifications.retry }}
          </AppButton>
        </div>

        <AppCard v-else flush class="divide-y divide-surface-low overflow-hidden">
          <label
            v-for="kind in NOTIFICATION_KINDS"
            :key="kind"
            :for="`settings-pref-${kind}`"
            :class="rowClass"
            class="cursor-pointer"
          >
            <span class="text-ink-muted">
              <ShellIcon v-if="icons[kind].shell" :name="icons[kind].shell!" />
              <SettingsIcon v-else :name="icons[kind].own!" />
            </span>
            <span class="flex-1 text-body text-ink">{{ settings.notifications.labels[kind] }}</span>
            <SettingsSwitch
              v-if="store.prefs"
              :id="`settings-pref-${kind}`"
              :model-value="store.prefs[kind]"
              :data-testid="`settings.pref.${kind}`"
              @update:model-value="(value: boolean) => store.setPref(kind, value)"
            />
            <span
              v-else
              class="h-(--spacing-xl) w-(--size-field) shrink-0 rounded-pill bg-surface-high"
              role="status"
              :aria-label="settings.notifications.heading"
            />
          </label>
        </AppCard>

        <p v-if="failedSentence" class="text-caption text-error" role="alert" data-testid="settings.prefFailed">
          {{ failedSentence }}
        </p>
        <p class="text-caption text-ink-faint" data-testid="settings.pushHint">
          {{ push.configured ? pushCopy.hintOn : settings.notifications.hint }}
        </p>
      </section>

      <!-- Sichtbarkeit: admins only, not the host -->
      <section v-if="canHide" class="flex flex-col gap-sm" data-testid="settings.visibility">
        <SectionLabel>{{ settings.visibility.heading }}</SectionLabel>
        <AppCard flush class="overflow-hidden">
          <label for="settings-visible" :class="rowClass" class="cursor-pointer">
            <span class="text-ink-muted"><SettingsIcon :name="store.hidden ? 'eyeOff' : 'eye'" /></span>
            <span class="flex-1 text-body text-ink">{{ settings.visibility.label }}</span>
            <SettingsSwitch
              v-if="store.hidden !== null"
              id="settings-visible"
              :model-value="!store.hidden"
              data-testid="settings.visible"
              @update:model-value="(value: boolean) => store.setVisible(value)"
            />
            <span
              v-else
              class="h-(--spacing-xl) w-(--size-field) shrink-0 rounded-pill bg-surface-high"
              role="status"
              :aria-label="settings.visibility.label"
            />
          </label>
        </AppCard>
        <p v-if="store.hiddenError" class="text-caption text-error" role="alert" data-testid="settings.visibleError">
          {{ store.hiddenError }}
        </p>
        <p class="text-caption text-ink-faint" data-testid="settings.visibleNote">{{ settings.visibility.note }}</p>
      </section>

      <!-- Konto -->
      <section class="flex flex-col gap-sm">
        <SectionLabel>{{ settings.account.heading }}</SectionLabel>
        <AppCard flush class="divide-y divide-surface-low overflow-hidden">
          <div :class="rowClass">
            <span class="text-ink-muted"><ShellIcon name="person" /></span>
            <span class="min-w-0 flex-1">
              <span class="block text-body text-ink">{{ settings.account.email }}</span>
              <span class="block text-label break-all text-ink-muted" data-testid="settings.email">
                {{ session.user?.email }}
              </span>
            </span>
          </div>

          <NuxtLink to="/profil/bearbeiten" :class="linkClass" data-testid="settings.editProfile">
            <span class="text-ink-muted"><ShellIcon name="pencil" /></span>
            <span class="flex-1 text-body text-ink">{{ settings.account.edit }}</span>
            <span class="text-ink-faint"><ShellIcon name="chevronRight" size="sm" /></span>
          </NuxtLink>

          <NuxtLink to="/profil/einstellungen/blockiert" :class="linkClass" data-testid="settings.blocked">
            <span class="text-ink-muted"><ShellIcon name="shield" /></span>
            <span class="flex-1 text-body text-ink">{{ settings.account.blocked }}</span>
            <span class="text-ink-faint"><ShellIcon name="chevronRight" size="sm" /></span>
          </NuxtLink>

          <button
            type="button"
            :class="linkClass"
            class="w-full text-left"
            :aria-busy="store.exportBusy || undefined"
            :disabled="store.exportBusy"
            aria-describedby="settings-export-line"
            data-testid="settings.export"
            @click="store.exportData()"
          >
            <span class="text-ink-muted"><SettingsIcon name="download" /></span>
            <span class="min-w-0 flex-1">
              <span class="block text-body text-ink">{{ settings.account.export }}</span>
              <span
                id="settings-export-line"
                class="block text-caption"
                :class="store.exportError ? 'text-error' : 'text-ink-muted'"
                :role="store.exportError ? 'alert' : 'status'"
                data-testid="settings.exportLine"
              >
                {{ exportLine }}
              </span>
            </span>
            <span
              v-if="store.exportBusy"
              class="size-(--spacing-lg) shrink-0 animate-spin rounded-pill border-2 border-surface-high border-t-accent"
              aria-hidden="true"
            />
          </button>
        </AppCard>
      </section>

      <!-- Rechtliches -->
      <section class="flex flex-col gap-sm">
        <SectionLabel>{{ settings.legal.heading }}</SectionLabel>
        <AppCard flush class="divide-y divide-surface-low overflow-hidden">
          <NuxtLink v-for="row in legalRows" :key="row.slug" :to="legalPath(row.slug)" :class="linkClass" :data-testid="row.testid">
            <span class="text-ink-muted">
              <SettingsIcon v-if="row.icon === 'doc'" name="doc" />
              <ShellIcon v-else :name="row.icon" />
            </span>
            <span class="flex-1 text-body text-ink">{{ row.label }}</span>
            <span class="text-ink-faint"><ShellIcon name="chevronRight" size="sm" /></span>
          </NuxtLink>
        </AppCard>
      </section>

      <AppButton tone="tertiary" data-testid="settings.signOut" @click="signOut">
        {{ settings.signOut }}
      </AppButton>

      <!-- Alone at the foot, in `error` (docs/DESIGN.md §6). -->
      <div class="mt-lg flex flex-col items-center gap-xs text-center">
        <AppButton tone="destructive" data-testid="settings.deleteAccount" @click="toDelete">
          {{ settings.deleteAccount }}
        </AppButton>
        <p class="max-w-3/4 text-caption text-ink-faint">{{ settings.deleteHint }}</p>
      </div>
    </div>
  </div>
</template>
