<script setup lang="ts">
import type { IconName } from '#layers/ui/app/components/ui/Icon.vue'
import { settings } from '~/copy/settings'
import { matching } from '~/copy/matching'
import { update } from '~/copy/update'
import { LEGAL_SLUGS, legalPath } from '~/content/legal'
import {
  CHAT_NOTIFICATION_KINDS,
  FEED_NOTIFICATION_KINDS,
  ORGA_NOTIFICATION_KINDS,
  type NotificationKind,
} from '~/data/notifications'
import { push as pushCopy } from '~/copy/push'
import { useAppUpdateStore } from '~/stores/appUpdate'
import { useOrgaStore } from '~/stores/orga'
import { usePushStore } from '~/stores/push'
import { useSessionStore } from '~/stores/session'
import { useSettingsStore } from '~/stores/settings'

// Einstellungen (spec 4.5, #21, #22; layout C): a pushed screen the way Libellus pushes
// one — the round glass back button over the page, the large title, then everything as
// row groups under mono eyebrows: label on the left, value or switch on the right, and
// whatever has to be explained in one quiet caption under the group, never inside it.
// A switch row is the whole control (`role="switch"`), optimistic.
//
// Benachrichtigungen (push on this device, then the three switches), Vorschläge („In
// Vorschlägen erscheinen“, everyone), for an admin who is not the host Sichtbarkeit
// („Für Mitglieder sichtbar“), Konto (the address beside the eyebrow; edit, blocked
// members, the data export, Abmelden), Rechtliches (the in-app legal pages), and „Konto
// löschen“ alone at the foot in `error` (docs/DESIGN.md §6). Back goes up to /profil.
// This file is `einstellungen/index.vue` so that `einstellungen/blockiert.vue` is a page
// of its own, not a child of this one.
definePageMeta({ layout: 'tabs' })
useHead({ title: settings.title })

const session = useSessionStore()
const store = useSettingsStore()
const push = usePushStore()
const orga = useOrgaStore()
const whatsNew = useWhatsNew()
const appUpdate = useAppUpdateStore()

// App: the running version, „Nach Updates suchen“ (a look now; a new version raises the sheet at once) and
// „Neu laden“ (the hard fallback: the waiting version takes over, the page reloads; nothing is unregistered).
async function checkForUpdates() {
  if ((await appUpdate.check({ manual: true })) === 'available') appUpdate.reopen()
}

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
  void store.loadInSuggestions()
  void push.refresh()
  // The legal pages load with this one, so they open offline even on a device
  // whose service worker has not cached the app yet (and in dev, where there is none).
  for (const slug of LEGAL_SLUGS) void preloadRouteComponents(legalPath(slug))
})

/** The chat's five have an icon; the Feed's six are a list of words (mock f1). */
const icons: Partial<Record<NotificationKind, IconName>> = {
  requests: 'heart',
  messages: 'chat',
  accepts: 'check',
  groups: 'people',
  buddyReplies: 'read',
}

const failedSentence = computed(() =>
  store.prefFailed ? settings.notifications.saveFailed(settings.notifications.labels[store.prefFailed]) : null,
)

/** Push on this device (#18): shown unless the app has no VAPID key. */
const pushShown = computed(() => push.configured && push.status !== 'unconfigured')
/** The row's own value. */
const pushValue = computed(() => {
  const s = push.status
  return s === 'on' || s === 'off' || s === 'install' || s === 'unsupported' || s === 'blocked' ? pushCopy.device.state[s] : ''
})
/**
 * The two states she can switch between, as a radio: `off` and `on`. Choosing the other one is the
 * action ("Einschalten" asks the browser, "Ausschalten" deletes the subscription); the others have
 * none, so there is no radio.
 */
const pushChoice = computed({
  get: (): 'on' | 'off' | null => (push.status === 'on' || push.status === 'off' ? push.status : null),
  set: (next) => {
    if (push.busy || next === push.status) return
    if (next === 'on') void push.enable()
    else if (next === 'off') void push.disable()
  },
})
const pushOptions = [
  { value: 'off', label: pushCopy.device.state.off, testid: 'settings.pushDisable' },
  { value: 'on', label: pushCopy.device.state.on, testid: 'settings.pushEnable' },
] as const

/** The sentence for the state, under the group. */
const pushLine = computed(() => {
  const s = push.status
  return s === 'on' || s === 'off' || s === 'install' || s === 'unsupported' || s === 'blocked' ? pushCopy.device[s] : ''
})
const pushHow = computed(() => {
  if (push.status === 'install') return pushCopy.device.installHow
  if (push.status === 'blocked') return push.ios ? pushCopy.device.blockedHowIos : pushCopy.device.blockedHowOther
  return null
})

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

// Back always leads up to the Profil, not by history (after Blockiert or a legal page it would lead back into it).
function back() {
  void navigateTo('/profil')
}
</script>

<template>
  <div>
    <UiTopBar :back-label="settings.back" back-testid="settings.back" @back="back" />

    <header class="pt-bar">
      <h1 class="text-large-title" data-testid="settings.title">{{ settings.title }}</h1>
    </header>

    <div class="flex flex-col gap-xl pt-xl">
      <!-- Benachrichtigungen: push on this device first, then the three switches. -->
      <section data-testid="settings.notifications" :data-status="store.prefsStatus" aria-labelledby="settings-notifications">
        <div class="flex h-(--size-touch) items-center">
          <h2 id="settings-notifications" class="eyebrow">{{ settings.notifications.heading }}</h2>
        </div>

        <div v-if="store.prefsStatus === 'error'" class="flex flex-col gap-sm">
          <ErrorBanner data-testid="settings.prefsError">{{ settings.notifications.loadFailed }}</ErrorBanner>
          <UiButton tone="secondary" size="md" data-testid="settings.prefsRetry" @click="store.loadPrefs()">
            {{ settings.notifications.retry }}
          </UiButton>
        </div>

        <UiRowGroup v-else>
          <!-- Push on this device (#18): a compact segmented choice Aus | An at the row's end (the
               radio is the state and the action at once; the option that is not the state is the
               tap). The states that are no choice (install, unsupported, blocked) show their value. -->
          <UiRow v-if="pushShown" icon="bell" :label="pushCopy.device.title" data-testid="settings.push" :data-state="push.status">
            <UiSkeleton v-if="push.status === 'loading'" class="h-md w-xxl rounded-pill" />
            <span v-if="push.status === 'loading'" class="sr-only" role="status">{{ pushCopy.device.loading }}</span>
            <span v-else-if="!pushChoice" class="text-ink-muted">{{ pushValue }}</span>
            <template #trailing>
              <UiSegmented
                v-if="pushChoice"
                v-model="pushChoice"
                compact
                :options="pushOptions"
                :label="pushCopy.device.title"
                :disabled="push.busy"
                testid="settings.pushChoice"
              />
            </template>
          </UiRow>

          <!-- The three switches: the whole row is the control. -->
          <UiRow
            v-for="kind in CHAT_NOTIFICATION_KINDS"
            :key="kind"
            as="button"
            role="switch"
            :aria-checked="store.prefs ? store.prefs[kind] : undefined"
            :disabled="!store.prefs"
            :icon="icons[kind]"
            :label="settings.notifications.labels[kind]"
            :data-testid="`settings.pref.${kind}`"
            @click="store.prefs && store.setPref(kind, !store.prefs[kind])"
          >
            <UiSwitch v-if="store.prefs" :on="store.prefs[kind]" />
            <UiSkeleton v-else class="h-(--size-switch-thumb) w-(--size-switch) rounded-pill" />
          </UiRow>
        </UiRowGroup>
        <p v-if="store.prefsStatus !== 'error'" class="pt-sm text-caption text-ink-faint" data-testid="settings.groupsNote">{{ settings.notifications.groupsNote }}</p>

        <!-- Feed: the six switches, in a group of their own. -->
        <div v-if="store.prefsStatus !== 'error'" class="pt-lg" data-testid="settings.feedPrefs" aria-labelledby="settings-feed-notifications" role="group">
          <div class="flex h-(--size-touch) items-center">
            <h3 id="settings-feed-notifications" class="eyebrow">{{ settings.notifications.feedHeading }}</h3>
          </div>
          <UiRowGroup>
            <UiRow
              v-for="kind in FEED_NOTIFICATION_KINDS"
              :key="kind"
              as="button"
              role="switch"
              :aria-checked="store.prefs ? store.prefs[kind] : undefined"
              :disabled="!store.prefs"
              :label="settings.notifications.labels[kind]"
              :data-testid="`settings.pref.${kind}`"
              @click="store.prefs && store.setPref(kind, !store.prefs[kind])"
            >
              <UiSwitch v-if="store.prefs" :on="store.prefs[kind]" />
              <UiSkeleton v-else class="h-(--size-switch-thumb) w-(--size-switch) rounded-pill" />
            </UiRow>
          </UiRowGroup>
          <p class="pt-sm text-caption text-ink-faint" data-testid="settings.feedPrefsNote">{{ settings.notifications.feedNote }}</p>
        </div>

        <!-- Orga: admins only, the one switch for trouble with the sign-in mail. -->
        <div v-if="orga.isAdmin && store.prefsStatus !== 'error'" class="pt-lg" data-testid="settings.orgaPrefs" aria-labelledby="settings-orga-notifications" role="group">
          <div class="flex h-(--size-touch) items-center">
            <h3 id="settings-orga-notifications" class="eyebrow">{{ settings.notifications.orgaHeading }}</h3>
          </div>
          <UiRowGroup>
            <UiRow
              v-for="kind in ORGA_NOTIFICATION_KINDS"
              :key="kind"
              as="button"
              role="switch"
              :aria-checked="store.prefs ? store.prefs[kind] : undefined"
              :disabled="!store.prefs"
              :label="settings.notifications.labels[kind]"
              :data-testid="`settings.pref.${kind}`"
              @click="store.prefs && store.setPref(kind, !store.prefs[kind])"
            >
              <UiSwitch v-if="store.prefs" :on="store.prefs[kind]" />
              <UiSkeleton v-else class="h-(--size-switch-thumb) w-(--size-switch) rounded-pill" />
            </UiRow>
          </UiRowGroup>
          <p class="pt-sm text-caption text-ink-faint" data-testid="settings.orgaPrefsNote">{{ settings.notifications.orgaNote }}</p>
        </div>

        <div class="flex flex-col gap-xs pt-sm">
          <p v-if="pushShown && pushLine" class="text-caption text-ink-faint" data-testid="settings.pushLine">{{ pushLine }}</p>
          <p v-if="pushHow" class="text-caption text-ink-faint" data-testid="settings.pushHow">{{ pushHow }}</p>
          <p v-if="push.error" class="text-caption text-error" role="alert" data-testid="settings.pushError">{{ push.error }}</p>
          <p v-if="failedSentence" class="text-caption text-error" role="alert" data-testid="settings.prefFailed">
            {{ failedSentence }}
          </p>
          <p class="text-caption text-ink-faint" data-testid="settings.pushHint">
            {{ push.configured ? pushCopy.hintOn : settings.notifications.hint }}
          </p>
        </div>
      </section>

      <!-- Vorschläge: whether she turns up in „Vielleicht passt ihr zusammen“. -->
      <section data-testid="settings.suggestions" aria-labelledby="settings-suggestions">
        <div class="flex h-(--size-touch) items-center">
          <h2 id="settings-suggestions" class="eyebrow">{{ settings.suggestions.heading }}</h2>
        </div>
        <UiRowGroup>
          <UiRow
            as="button"
            role="switch"
            :aria-checked="store.inSuggestions ?? undefined"
            :disabled="store.inSuggestions === null"
            icon="people"
            :label="matching.optOut.label"
            data-testid="settings.inSuggestions"
            @click="store.inSuggestions !== null && store.setInSuggestions(!store.inSuggestions)"
          >
            <UiSwitch v-if="store.inSuggestions !== null" :on="store.inSuggestions" />
            <UiSkeleton v-else class="h-(--size-switch-thumb) w-(--size-switch) rounded-pill" />
          </UiRow>
        </UiRowGroup>
        <div class="flex flex-col gap-xs pt-sm">
          <p v-if="store.inSuggestionsError" class="text-caption text-error" role="alert" data-testid="settings.inSuggestionsError">
            {{ store.inSuggestionsError }}
          </p>
          <p class="text-caption text-ink-faint" data-testid="settings.inSuggestionsNote">{{ matching.optOut.note }}</p>
        </div>
      </section>

      <!-- Sichtbarkeit: admins only, never the host. -->
      <section v-if="canHide" data-testid="settings.visibility" aria-labelledby="settings-visibility">
        <div class="flex h-(--size-touch) items-center">
          <h2 id="settings-visibility" class="eyebrow">{{ settings.visibility.heading }}</h2>
        </div>
        <UiRowGroup>
          <UiRow
            as="button"
            role="switch"
            :aria-checked="store.hidden !== null ? !store.hidden : undefined"
            :disabled="store.hidden === null"
            :icon="store.hidden ? 'eyeOff' : 'eye'"
            :label="settings.visibility.label"
            data-testid="settings.visible"
            @click="store.hidden !== null && store.setVisible(store.hidden)"
          >
            <UiSwitch v-if="store.hidden !== null" :on="!store.hidden" />
            <UiSkeleton v-else class="h-(--size-switch-thumb) w-(--size-switch) rounded-pill" />
          </UiRow>
        </UiRowGroup>
        <div class="flex flex-col gap-xs pt-sm">
          <p v-if="store.hiddenError" class="text-caption text-error" role="alert" data-testid="settings.visibleError">
            {{ store.hiddenError }}
          </p>
          <p class="text-caption text-ink-faint" data-testid="settings.visibleNote">{{ settings.visibility.note }}</p>
        </div>
      </section>

      <!-- Konto: the address beside the eyebrow, as Libellus heads the Profile's account rows. -->
      <section aria-labelledby="settings-account">
        <div class="flex h-(--size-touch) items-center justify-between gap-md">
          <h2 id="settings-account" class="eyebrow shrink-0">{{ settings.account.heading }}</h2>
          <span class="figures min-w-0 truncate text-meta text-ink-faint" :title="session.user?.email" data-testid="settings.email">
            {{ session.user?.email }}
          </span>
        </div>
        <UiRowGroup>
          <UiRow to="/profil/bearbeiten" icon="pencil" :label="settings.account.edit" chevron data-testid="settings.editProfile" />
          <UiRow to="/profil/einstellungen/blockiert" icon="shield" :label="settings.account.blocked" chevron data-testid="settings.blocked" />
          <UiRow
            as="button"
            icon="download"
            :label="settings.account.export"
            :aria-busy="store.exportBusy || undefined"
            :disabled="store.exportBusy"
            aria-describedby="settings-export-line"
            data-testid="settings.export"
            @click="store.exportData()"
          >
            <span v-if="store.exportBusy" class="spin" aria-hidden="true" />
          </UiRow>
          <UiRow as="button" icon="signOut" :label="settings.signOut" data-testid="settings.signOut" @click="signOut" />
        </UiRowGroup>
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
      <section aria-labelledby="settings-legal">
        <div class="flex h-(--size-touch) items-center">
          <h2 id="settings-legal" class="eyebrow">{{ settings.legal.heading }}</h2>
        </div>
        <UiRowGroup>
          <UiRow
            v-for="row in legalRows"
            :key="row.slug"
            :to="legalPath(row.slug)"
            :icon="row.icon"
            :label="row.label"
            chevron
            :data-testid="row.testid"
          />
        </UiRowGroup>
      </section>

      <!-- App: which version runs, a look for a newer one now, and the hard reload (stores/appUpdate.ts). -->
      <section aria-labelledby="settings-app" data-testid="settings.app">
        <div class="flex h-(--size-touch) items-center">
          <h2 id="settings-app" class="eyebrow">{{ update.settings.heading }}</h2>
        </div>
        <UiRowGroup>
          <UiRow
            icon="stack"
            :label="update.settings.version"
            :value="whatsNew.release.version || update.settings.noVersion"
            mono
            data-testid="settings.appVersion"
          />
          <UiRow
            as="button"
            icon="sync"
            :label="update.settings.check"
            :aria-busy="appUpdate.checking || undefined"
            :disabled="appUpdate.checking || appUpdate.applying"
            aria-describedby="settings-app-line"
            data-testid="settings.checkUpdate"
            @click="checkForUpdates"
          >
            <span v-if="appUpdate.checking" class="spin" aria-hidden="true" />
          </UiRow>
          <!-- „Neu laden“ can wait up to a minute (utils/appUpdate.ts, APPLY_INSTALL_WAIT_MS): the row says
               that it is working, the same way the check above does and Libellus' busy buttons do. -->
          <UiRow
            as="button"
            icon="repeat"
            :label="appUpdate.applying ? update.settings.reloading : update.settings.reload"
            :aria-busy="appUpdate.applying || undefined"
            :disabled="appUpdate.applying"
            aria-describedby="settings-app-line"
            data-testid="settings.reload"
            @click="appUpdate.apply()"
          >
            <span v-if="appUpdate.applying" class="spin" aria-hidden="true" />
          </UiRow>
        </UiRowGroup>
        <p
          id="settings-app-line"
          class="pt-sm text-caption"
          :class="appUpdate.result === 'failed' ? 'text-error' : 'text-ink-faint'"
          :role="appUpdate.result === 'failed' ? 'alert' : 'status'"
          data-testid="settings.updateLine"
          :data-result="appUpdate.result"
        >
          {{ update.settings.status[appUpdate.result] }}
          <button
            v-if="appUpdate.available && !appUpdate.sheetOpen"
            type="button"
            class="min-h-(--size-touch) px-xs text-accent-ink"
            data-testid="settings.showUpdate"
            @click="appUpdate.reopen()"
          >
            {{ update.settings.show }}
          </button>
        </p>
      </section>

      <!-- Über die App: TMDB's logo and the notice its terms ask for (the series and film search and the posters). -->
      <section aria-labelledby="settings-about" data-testid="settings.about">
        <div class="flex h-(--size-touch) items-center">
          <h2 id="settings-about" class="eyebrow">{{ settings.about.heading }}</h2>
        </div>
        <div class="flex flex-col gap-sm rounded-md bg-fill px-inset py-md edge-faint">
          <a href="https://www.themoviedb.org" target="_blank" rel="noopener noreferrer" class="self-start" :aria-label="settings.about.tmdbLogo" data-testid="settings.tmdb">
            <img src="/tmdb-logo.svg" alt="" class="h-md w-auto" />
          </a>
          <p class="text-caption text-ink-muted" data-testid="settings.tmdbNotice">{{ settings.about.tmdb }}</p>
        </div>
      </section>

      <!-- Alone at the foot, in `error` (docs/DESIGN.md §6). -->
      <section>
        <UiRowGroup>
          <UiRow
            to="/profil/konto-loeschen"
            icon="trash"
            tone="danger"
            :label="settings.deleteAccount"
            chevron
            data-testid="settings.deleteAccount"
          />
        </UiRowGroup>
        <p class="pt-sm text-caption text-ink-faint">{{ settings.deleteHint }}</p>
      </section>

      <!-- Under the last group, quietly: which release this is, and its note (ShellWhatsNewSheet, layouts/tabs.vue). -->
      <button
        v-if="whatsNew.release.version"
        type="button"
        class="figures mx-auto min-h-(--size-touch) px-sm text-caption text-ink-faint hover:text-ink-muted"
        data-testid="settings.whatsNew"
        @click="whatsNew.show()"
      >
        {{ settings.whatsNew.version(whatsNew.release.version) }} · <span class="text-accent-ink">{{ settings.whatsNew.link }}</span>
      </button>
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
  border-top-color: var(--color-ink);
  animation: settings-spin 0.8s linear infinite;
}
@keyframes settings-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
