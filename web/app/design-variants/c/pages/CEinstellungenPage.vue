<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { settings } from '~/copy/settings'
import { LEGAL_SLUGS, legalPath } from '~/content/legal'
import { NOTIFICATION_KINDS, type NotificationKind } from '~/data/notifications'
import { push as pushCopy } from '~/copy/push'
import { useOrgaStore } from '~/stores/orga'
import { usePushStore } from '~/stores/push'
import { useSessionStore } from '~/stores/session'
import { useSettingsStore } from '~/stores/settings'
import CButton from '../ui/CButton.vue'
import CIcon from '../ui/CIcon.vue'
import CRow from '../ui/CRow.vue'
import CRowGroup from '../ui/CRowGroup.vue'
import CTopBar from '../ui/CTopBar.vue'
import CGlyph from '../kit/CGlyph.vue'
import CSwitch from '../ui/CSwitch.vue'

// Einstellungen in layout C: a pushed screen the way Libellus pushes one (`pages/ebooks.vue`) —
// a round glass back button floating over the page, the large title under it, then everything
// as the Profile's account rows: an eyebrow over a group of hairline rows, label on the left,
// value or switch on the right, and whatever has to be explained in one quiet caption under
// the group rather than inside it. A switch is Libellus' own (the whole row is the control,
// `role="switch"`); the one destructive row stands alone at the foot, in `error`.
//
// The logic is pages/profil/einstellungen/index.vue's, unchanged, including its test ids.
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

/** A switch's mark: Libellus' icon where it has one, the appendix (CGlyph) otherwise. */
const icons: Record<NotificationKind, { icon?: 'chat' | 'check'; glyph?: 'heart' }> = {
  requests: { glyph: 'heart' },
  messages: { icon: 'chat' },
  accepts: { icon: 'check' },
}

const failedSentence = computed(() =>
  store.prefFailed ? settings.notifications.saveFailed(settings.notifications.labels[store.prefFailed]) : null,
)

/** Push on this device (#18): the row's own value, and the sentence under the group. */
const pushValue = computed(() => {
  switch (push.status) {
    case 'on':
      return 'An'
    case 'off':
      return 'Aus'
    case 'install':
      return 'Nur in der App'
    case 'unsupported':
      return 'Nicht möglich'
    case 'blocked':
      return 'Blockiert'
    default:
      return ''
  }
})
const pushLine = computed(() => {
  switch (push.status) {
    case 'on':
      return pushCopy.device.on
    case 'off':
      return pushCopy.device.off
    case 'install':
      return pushCopy.device.install
    case 'unsupported':
      return pushCopy.device.unsupported
    case 'blocked':
      return pushCopy.device.blocked
    default:
      return ''
  }
})
const pushHow = computed(() => {
  if (push.status === 'install') return pushCopy.device.installHow
  if (push.status === 'blocked') return push.ios ? pushCopy.device.blockedHowIos : pushCopy.device.blockedHowOther
  return null
})
const pushShown = computed(() => push.configured && push.status !== 'unconfigured')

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

const legalRows = [
  { slug: 'datenschutz', label: settings.legal.privacy, icon: 'lock', testid: 'settings.privacy' },
  { slug: 'nutzungsbedingungen', label: settings.legal.terms, icon: 'doc', testid: 'settings.terms' },
  { slug: 'impressum', label: settings.legal.imprint, icon: 'book', testid: 'settings.imprint' },
] as const

// Back always leads up to the Profil, as the original's link does: not by history, which after a
// section (/profil/bearbeiten/top) or a sub-page (Blockiert) would lead back into it.
function back() {
  void navigateTo('/profil')
}
</script>

<template>
  <div class="relative">
    <CTopBar :back-label="settings.back" back-testid="settings.back" @back="back" />

    <header class="pt-bar">
      <h1 class="text-large-title" data-testid="settings.title">{{ settings.title }}</h1>
    </header>

    <div class="flex flex-col gap-xl pt-xl">
      <!-- Benachrichtigungen: push on this device first, then the three switches. -->
      <section data-testid="settings.notifications" :data-status="store.prefsStatus">
        <div class="flex h-(--size-touch) items-center">
          <h2 class="eyebrow">{{ settings.notifications.heading }}</h2>
        </div>

        <div v-if="store.prefsStatus === 'error'" class="flex flex-col gap-sm">
          <ErrorBanner data-testid="settings.prefsError">{{ settings.notifications.loadFailed }}</ErrorBanner>
          <CButton tone="secondary" size="md" data-testid="settings.prefsRetry" @click="store.loadPrefs()">
            {{ settings.notifications.retry }}
          </CButton>
        </div>

        <CRowGroup v-else>
          <!-- Push on this device (#18): the state at the row's end, its one action beside it. -->
          <CRow v-if="pushShown" :label="pushCopy.device.title" data-testid="settings.push" :data-state="push.status">
            <template #lead><CGlyph name="bell" :size="18" class="text-ink-faint" /></template>
            <span v-if="push.status === 'loading'" class="skeleton wave h-(--spacing-md) w-(--spacing-xxl)" role="status" :aria-label="pushCopy.device.loading" />
            <span v-else class="text-ink-muted">{{ pushValue }}</span>
            <template #trailing>
              <CButton
                v-if="push.status === 'off'"
                tone="quiet"
                size="sm"
                :disabled="push.busy"
                data-testid="settings.pushEnable"
                @click="push.enable()"
              >
                {{ push.busy ? '…' : 'Einschalten' }}
              </CButton>
              <CButton
                v-else-if="push.status === 'on'"
                tone="plain"
                size="sm"
                :disabled="push.busy"
                data-testid="settings.pushDisable"
                @click="push.disable()"
              >
                {{ push.busy ? '…' : 'Ausschalten' }}
              </CButton>
            </template>
          </CRow>

          <!-- The three switches: the whole row is the control, as Libellus keeps a switch row. -->
          <CRow
            v-for="kind in NOTIFICATION_KINDS"
            :key="kind"
            as="button"
            role="switch"
            :aria-checked="store.prefs ? store.prefs[kind] : undefined"
            :label="settings.notifications.labels[kind]"
            :data-testid="`settings.pref.${kind}`"
            @click="store.prefs && store.setPref(kind, !store.prefs[kind])"
          >
            <template #lead>
              <CIcon v-if="icons[kind].icon" :name="icons[kind].icon!" :size="18" class="text-ink-faint" />
              <CGlyph v-else :name="icons[kind].glyph!" :size="18" class="text-ink-faint" />
            </template>
            <CSwitch v-if="store.prefs" :on="store.prefs[kind]" />
            <span
              v-else
              class="skeleton h-(--size-switch-thumb) w-(--size-switch) rounded-pill"
              role="status"
              :aria-label="settings.notifications.heading"
            />
          </CRow>
        </CRowGroup>

        <p v-if="pushShown && pushLine" class="pt-sm text-caption text-ink-faint" data-testid="settings.pushLine">{{ pushLine }}</p>
        <p v-if="pushHow" class="pt-xs text-caption text-ink-faint" data-testid="settings.pushHow">{{ pushHow }}</p>
        <p v-if="push.error" class="pt-xs text-caption text-error" role="alert" data-testid="settings.pushError">{{ push.error }}</p>
        <p v-if="failedSentence" class="pt-sm text-caption text-error" role="alert" data-testid="settings.prefFailed">
          {{ failedSentence }}
        </p>
        <p class="pt-sm text-caption text-ink-faint" data-testid="settings.pushHint">
          {{ push.configured ? pushCopy.hintOn : settings.notifications.hint }}
        </p>
      </section>

      <!-- Sichtbarkeit: admins only, never the host. -->
      <section v-if="canHide" data-testid="settings.visibility">
        <div class="flex h-(--size-touch) items-center">
          <h2 class="eyebrow">{{ settings.visibility.heading }}</h2>
        </div>
        <CRowGroup>
          <CRow
            as="button"
            role="switch"
            :aria-checked="store.hidden !== null ? !store.hidden : undefined"
            :label="settings.visibility.label"
            data-testid="settings.visible"
            @click="store.hidden !== null && store.setVisible(store.hidden)"
          >
            <template #lead>
              <CIcon v-if="store.hidden" name="eyeOff" :size="18" class="text-ink-faint" />
              <CGlyph v-else name="eye" :size="18" class="text-ink-faint" />
            </template>
            <CSwitch v-if="store.hidden !== null" :on="!store.hidden" />
            <span
              v-else
              class="skeleton h-(--size-switch-thumb) w-(--size-switch) rounded-pill"
              role="status"
              :aria-label="settings.visibility.label"
            />
          </CRow>
        </CRowGroup>
        <p v-if="store.hiddenError" class="pt-sm text-caption text-error" role="alert" data-testid="settings.visibleError">
          {{ store.hiddenError }}
        </p>
        <p class="pt-sm text-caption text-ink-faint" data-testid="settings.visibleNote">{{ settings.visibility.note }}</p>
      </section>

      <!-- Konto: the address beside the eyebrow, as Libellus heads the Profile's account rows. -->
      <section>
        <div class="flex h-(--size-touch) items-baseline justify-between gap-md">
          <h2 class="eyebrow shrink-0">{{ settings.account.heading }}</h2>
          <span class="figures truncate text-meta text-ink-faint" :title="session.user?.email" data-testid="settings.email">
            {{ session.user?.email }}
          </span>
        </div>
        <CRowGroup>
          <CRow to="/profil/bearbeiten" icon="pencil" :label="settings.account.edit" chevron data-testid="settings.editProfile" />
          <CRow to="/profil/einstellungen/blockiert" :label="settings.account.blocked" chevron data-testid="settings.blocked">
            <template #lead><CGlyph name="shield" :size="18" class="text-ink-faint" /></template>
          </CRow>
          <CRow
            as="button"
            :label="settings.account.export"
            :aria-busy="store.exportBusy || undefined"
            :disabled="store.exportBusy"
            aria-describedby="settings-export-line"
            data-testid="settings.export"
            @click="store.exportData()"
          >
            <template #lead><CGlyph name="download" :size="18" class="text-ink-faint" /></template>
            <span v-if="store.exportBusy" class="spin" aria-hidden="true" />
          </CRow>
          <CRow as="button" icon="signOut" :label="settings.signOut" data-testid="settings.signOut" @click="signOut" />
        </CRowGroup>
        <p
          id="settings-export-line"
          class="pt-sm text-caption"
          :class="store.exportError ? 'text-error' : 'text-ink-faint'"
          :role="store.exportError ? 'alert' : 'status'"
          data-testid="settings.exportLine"
        >
          {{ exportLine }}
        </p>
      </section>

      <!-- Rechtliches -->
      <section>
        <div class="flex h-(--size-touch) items-center">
          <h2 class="eyebrow">{{ settings.legal.heading }}</h2>
        </div>
        <CRowGroup>
          <CRow
            v-for="row in legalRows"
            :key="row.slug"
            :to="legalPath(row.slug)"
            :label="row.label"
            chevron
            :data-testid="row.testid"
          >
            <template #lead>
              <CIcon v-if="row.icon === 'lock'" name="lock" :size="18" class="text-ink-faint" />
              <CGlyph v-else :name="row.icon" :size="18" class="text-ink-faint" />
            </template>
          </CRow>
        </CRowGroup>
      </section>

      <!-- Alone at the foot, in `error` (docs/DESIGN.md §6). -->
      <section>
        <CRowGroup>
          <CRow
            to="/profil/konto-loeschen"
            icon="trash"
            tone="danger"
            :label="settings.deleteAccount"
            chevron
            data-testid="settings.deleteAccount"
          />
        </CRowGroup>
        <p class="pt-sm text-caption text-ink-faint">{{ settings.deleteHint }}</p>
      </section>
    </div>
  </div>
</template>

<style scoped>
/* The export, while the file is being put together. */
.spin {
  width: var(--spacing-md);
  height: var(--spacing-md);
  flex-shrink: 0;
  border-radius: var(--radius-pill);
  border: var(--stroke-rule) solid var(--color-hairline-strong);
  border-top-color: var(--color-accent);
  animation: c-spin 0.8s linear infinite;
}
@keyframes c-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .spin {
    animation: none;
  }
}
</style>
