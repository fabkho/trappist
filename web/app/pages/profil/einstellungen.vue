<script setup lang="ts">
import { LEGAL_LINKS, shell } from '~/copy/shell'
import { useSessionStore } from '~/stores/session'

definePageMeta({ layout: 'tabs', pageTransition: { name: 'push', mode: 'out-in' } })
useHead({ title: shell.settings.title })

// Einstellungen (spec 4.5), as far as it exists: the address, the legal pages
// and signing out. Notifications, the data export and deleting the account have
// their own issues and are left out rather than shown as dead controls.
const session = useSessionStore()

async function signOut() {
  await session.signOut()
  await navigateTo('/sign-in')
}

const rowClass = 'flex min-h-(--size-row-min) items-center gap-md px-card py-sm'
</script>

<template>
  <div>
    <ShellNavBar :title="shell.settings.title" back-to="/profil" :back-label="shell.settings.back" />

    <div class="flex flex-col gap-lg">
      <section class="flex flex-col gap-sm">
        <SectionLabel>{{ shell.settings.account }}</SectionLabel>
        <AppCard flush class="divide-y divide-surface-low overflow-hidden">
          <div :class="rowClass">
            <span class="text-ink-muted"><ShellIcon name="person" /></span>
            <span class="min-w-0 flex-1">
              <span class="block text-body text-ink">{{ shell.settings.email }}</span>
              <span class="block text-label break-all text-ink-muted" data-testid="settings.email">
                {{ session.user?.email }}
              </span>
            </span>
          </div>
        </AppCard>
      </section>

      <section class="flex flex-col gap-sm">
        <SectionLabel>{{ shell.settings.legal }}</SectionLabel>
        <AppCard flush class="divide-y divide-surface-low overflow-hidden">
          <a
            :href="LEGAL_LINKS.privacy"
            target="_blank"
            rel="noopener"
            :class="rowClass"
            data-testid="settings.privacy"
          >
            <span class="text-ink-muted"><ShellIcon name="lock" /></span>
            <span class="flex-1 text-body text-ink">{{ shell.settings.privacy }}</span>
            <span class="text-ink-faint"><ShellIcon name="chevronRight" size="sm" /></span>
          </a>
          <a
            :href="LEGAL_LINKS.imprint"
            target="_blank"
            rel="noopener"
            :class="rowClass"
            data-testid="settings.imprint"
          >
            <span class="text-ink-muted"><ShellIcon name="book" /></span>
            <span class="flex-1 text-body text-ink">{{ shell.settings.imprint }}</span>
            <span class="text-ink-faint"><ShellIcon name="chevronRight" size="sm" /></span>
          </a>
        </AppCard>
      </section>

      <AppButton tone="tertiary" data-testid="settings.signOut" @click="signOut">
        {{ shell.settings.signOut }}
      </AppButton>
    </div>
  </div>
</template>
