<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { settings } from '~/copy/settings'
import { LEGAL_SLUGS, legalPath } from '~/content/legal'
import { NOTIFICATION_KINDS, type NotificationKind } from '~/data/notifications'
import { push as pushCopy } from '~/copy/push'
import { useOrgaStore } from '~/stores/orga'
import { useProfileStore } from '~/stores/profile'
import { usePushStore } from '~/stores/push'
import { useSessionStore } from '~/stores/session'
import { useSettingsStore } from '~/stores/settings'
import BHead from '../kit/BHead.vue'
import BHero from '../kit/BHero.vue'
import BLabel from '../kit/BLabel.vue'
import BRow from '../kit/BRow.vue'

// Einstellungen in language B (layout-sketches/b-3-orga.png, first column): the large title
// with "Mein Profil" above it, her account as a small hero (face, name, e-mail, the glow in
// her tint), then the groups as labelled rows with a hairline under the text — no white box
// around a list. The logic is pages/profil/einstellungen/index.vue's, unchanged.
useHead({ title: settings.title })

const session = useSessionStore()
const store = useSettingsStore()
const push = usePushStore()
const orga = useOrgaStore()
const profile = useProfileStore()

const me = computed(() => profile.profile)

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

const legalRows = [
  { slug: 'datenschutz', label: settings.legal.privacy, icon: 'lock', testid: 'settings.privacy' },
  { slug: 'nutzungsbedingungen', label: settings.legal.terms, icon: 'doc', testid: 'settings.terms' },
  { slug: 'impressum', label: settings.legal.imprint, icon: 'book', testid: 'settings.imprint' },
] as const

const lastKind = NOTIFICATION_KINDS[NOTIFICATION_KINDS.length - 1]
</script>

<template>
  <div class="b-set">
    <BHead title="Einstellungen" eyebrow="Mein Profil" back="/profil" :back-label="settings.back" />

    <BHero :member-id="me?.id ?? null" :name="me?.name ?? ''" class="b-set__hero">
      <div class="b-set__who">
        <AppAvatar
          :member-id="me?.id ?? null"
          :name="me?.name ?? ''"
          :photo="me?.avatarUrl ?? undefined"
          size="lg"
        />
        <div class="b-set__id">
          <p class="b-set__name">{{ me?.name ?? settings.account.heading }}</p>
          <p class="b-set__mail" data-testid="settings.email">{{ session.user?.email }}</p>
        </div>
      </div>
    </BHero>

    <!-- Benachrichtigungen -->
    <section data-testid="settings.notifications" :data-status="store.prefsStatus">
      <BLabel>{{ settings.notifications.heading }}</BLabel>

      <!-- Push on this device (#18), above the switches; the original card, without its box. -->
      <div class="b-set__push"><SettingsPushDevice /></div>

      <div v-if="store.prefsStatus === 'error'" class="b-set__stack">
        <ErrorBanner data-testid="settings.prefsError">{{ settings.notifications.loadFailed }}</ErrorBanner>
        <AppButton tone="secondary" data-testid="settings.prefsRetry" @click="store.loadPrefs()">
          {{ settings.notifications.retry }}
        </AppButton>
      </div>

      <template v-else>
        <label v-for="kind in NOTIFICATION_KINDS" :key="kind" :for="`settings-pref-${kind}`" class="b-set__switch">
          <BRow :last="kind === lastKind">
            <template #lead>
              <ShellIcon v-if="icons[kind].shell" :name="icons[kind].shell!" />
              <SettingsIcon v-else :name="icons[kind].own!" />
            </template>
            {{ settings.notifications.labels[kind] }}
            <template #end>
              <SettingsSwitch
                v-if="store.prefs"
                :id="`settings-pref-${kind}`"
                :model-value="store.prefs[kind]"
                :data-testid="`settings.pref.${kind}`"
                @update:model-value="(value: boolean) => store.setPref(kind, value)"
              />
              <span v-else class="b-set__ghost" role="status" :aria-label="settings.notifications.heading" />
            </template>
          </BRow>
        </label>
      </template>

      <p v-if="failedSentence" class="b-set__note b-set__note--error" role="alert" data-testid="settings.prefFailed">
        {{ failedSentence }}
      </p>
      <p class="b-set__note" data-testid="settings.pushHint">
        {{ push.configured ? pushCopy.hintOn : settings.notifications.hint }}
      </p>
    </section>

    <!-- Sichtbarkeit: admins only, not the host -->
    <section v-if="canHide" data-testid="settings.visibility">
      <BLabel>{{ settings.visibility.heading }}</BLabel>
      <label for="settings-visible" class="b-set__switch">
        <BRow last>
          <template #lead><SettingsIcon :name="store.hidden ? 'eyeOff' : 'eye'" /></template>
          {{ settings.visibility.label }}
          <template #end>
            <SettingsSwitch
              v-if="store.hidden !== null"
              id="settings-visible"
              :model-value="!store.hidden"
              data-testid="settings.visible"
              @update:model-value="(value: boolean) => store.setVisible(value)"
            />
            <span v-else class="b-set__ghost" role="status" :aria-label="settings.visibility.label" />
          </template>
        </BRow>
      </label>
      <p v-if="store.hiddenError" class="b-set__note b-set__note--error" role="alert" data-testid="settings.visibleError">
        {{ store.hiddenError }}
      </p>
      <p class="b-set__note" data-testid="settings.visibleNote">{{ settings.visibility.note }}</p>
    </section>

    <!-- Konto -->
    <section>
      <BLabel>{{ settings.account.heading }}</BLabel>

      <BRow to="/profil/bearbeiten" chevron data-testid="settings.editProfile">
        <template #lead><ShellIcon name="pencil" /></template>
        {{ settings.account.edit }}
      </BRow>

      <BRow to="/profil/einstellungen/blockiert" chevron data-testid="settings.blocked">
        <template #lead><ShellIcon name="shield" /></template>
        {{ settings.account.blocked }}
      </BRow>

      <BRow
        button
        :aria-busy="store.exportBusy || undefined"
        :disabled="store.exportBusy"
        aria-describedby="settings-export-line"
        data-testid="settings.export"
        @click="store.exportData()"
      >
        <template #lead><SettingsIcon name="download" /></template>
        <span>{{ settings.account.export }}</span>
        <span
          id="settings-export-line"
          class="b-set__sub"
          :class="{ 'b-set__sub--error': store.exportError }"
          :role="store.exportError ? 'alert' : 'status'"
          data-testid="settings.exportLine"
        >
          {{ exportLine }}
        </span>
        <template #end>
          <span v-if="store.exportBusy" class="b-set__spin" aria-hidden="true" />
        </template>
      </BRow>

      <BRow button last data-testid="settings.signOut" @click="signOut">
        <template #lead>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class="b-set__icon" aria-hidden="true">
            <path d="M14.2 6V4.8a1.8 1.8 0 0 0-1.8-1.8H5.6a1.8 1.8 0 0 0-1.8 1.8v14.4a1.8 1.8 0 0 0 1.8 1.8h6.8a1.8 1.8 0 0 0 1.8-1.8V18" />
            <path d="M9.4 12h10.8m0 0-3.2-3.2M20.2 12 17 15.2" />
          </svg>
        </template>
        {{ settings.signOut }}
      </BRow>
    </section>

    <!-- Rechtliches -->
    <section>
      <BLabel>{{ settings.legal.heading }}</BLabel>
      <BRow
        v-for="(row, index) in legalRows"
        :key="row.slug"
        :to="legalPath(row.slug)"
        chevron
        :last="index === legalRows.length - 1"
        :data-testid="row.testid"
      >
        <template #lead>
          <SettingsIcon v-if="row.icon === 'doc'" name="doc" />
          <ShellIcon v-else :name="row.icon" />
        </template>
        {{ row.label }}
      </BRow>
    </section>

    <!-- Alone at the foot, in `error` (docs/DESIGN.md §6). -->
    <section class="b-set__danger">
      <BRow to="/profil/konto-loeschen" last data-testid="settings.deleteAccount">
        <template #lead><SettingsIcon name="close" /></template>
        {{ settings.deleteAccount }}
      </BRow>
      <p class="b-set__note">{{ settings.deleteHint }}</p>
    </section>
  </div>
</template>

<style scoped>
.b-set__hero {
  margin-top: var(--spacing-sm);
}
.b-set__who {
  display: flex;
  align-items: center;
  gap: var(--spacing-md);
}
.b-set__id {
  min-width: 0;
  flex: 1;
}
.b-set__name {
  margin: 0;
  font-family: var(--font-serif);
  font-style: italic;
  font-weight: 500;
  font-size: var(--text-heading);
  line-height: var(--text-heading--line-height);
  color: var(--color-ink);
  overflow-wrap: anywhere;
}
.b-set__mail {
  margin: 0;
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  color: var(--color-ink-muted);
  overflow-wrap: anywhere;
}

/* The whole row is the switch's label, as in today's Einstellungen. */
.b-set__switch {
  display: block;
  cursor: pointer;
}
.b-set__ghost {
  display: block;
  height: var(--spacing-xl);
  width: var(--size-field);
  flex-shrink: 0;
  border-radius: var(--radius-pill);
  background: var(--color-surface-high);
}

/* The original push card (#18), without its box: in language B a list has no white box. */
.b-set__push :deep([data-testid='settings.push']) {
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}
.b-set__push :deep([data-testid='settings.push'] > div:first-child) {
  padding-left: 0;
  padding-right: 0;
  gap: var(--spacing-md);
}
.b-set__push :deep([data-testid='settings.push'] > div:first-child > span:first-child) {
  min-width: var(--size-avatar-md);
  justify-content: center;
}
.b-set__push :deep([data-testid='settings.push'] > div:not(:first-child)),
.b-set__push :deep([data-testid='settings.push'] > p) {
  padding-left: 0;
  padding-right: 0;
}

.b-set__stack {
  display: flex;
  flex-direction: column;
  gap: var(--spacing-sm);
}
.b-set__sub {
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  color: var(--color-ink-faint);
}
.b-set__sub--error {
  color: var(--color-error);
}
.b-set__note {
  margin: var(--spacing-sm) 0 0;
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  color: var(--color-ink-faint);
}
.b-set__note--error {
  color: var(--color-error);
}
.b-set__icon {
  width: var(--spacing-lg);
  height: var(--spacing-lg);
}
.b-set__spin {
  width: var(--spacing-lg);
  height: var(--spacing-lg);
  flex-shrink: 0;
  border-radius: var(--radius-pill);
  border: 2px solid var(--color-surface-high);
  border-top-color: var(--color-accent);
  animation: b-set-spin 0.8s linear infinite;
}
@keyframes b-set-spin {
  to {
    transform: rotate(360deg);
  }
}
.b-set__danger {
  margin-top: var(--spacing-xl);
  color: var(--color-error);
}
.b-set__danger :deep(.b-row) {
  color: var(--color-error);
}
.b-set__danger :deep(.b-row__lead) {
  color: var(--color-error);
}
@media (prefers-reduced-motion: reduce) {
  .b-set__spin {
    animation: none;
  }
}
</style>
