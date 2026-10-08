<script setup lang="ts">
import { settings } from '~/copy/settings'
import { isLegalSlug, LEGAL_DOCUMENTS, type LegalSlug } from '~/content/legal'
import { useSessionStore } from '~/stores/session'

// Datenschutz, Nutzungsbedingungen, Impressum (#22): `/rechtliches/<slug>`.
// Open to everyone, signed in or not (the middleware lets them through), so
// the privacy policy can be read before there is an account. The texts are
// bundled (`app/content/legal/`), so the page needs no network and opens
// offline from the precached app. A pushed screen without the tab bar: back
// goes where she came from (settings, sign-up), else to settings or sign-in.
definePageMeta({ layout: false, pushParent: '/profil/einstellungen' })

const route = useRoute()
const router = useRouter()
const session = useSessionStore()

const slug = computed<LegalSlug>(() => {
  const value = route.params.dokument
  return isLegalSlug(value) ? value : 'datenschutz'
})
// An unknown address shows the privacy policy under its own address.
if (!isLegalSlug(route.params.dokument)) await navigateTo('/rechtliches/datenschutz', { replace: true })

const legal = computed(() => LEGAL_DOCUMENTS[slug.value])
useHead(() => ({ title: legal.value.title }))

function back() {
  if (window.history.state?.back) router.back()
  else void router.replace(session.status === 'signedIn' ? '/profil/einstellungen' : '/sign-in')
}
</script>

<template>
  <main class="legal-page min-h-dvh bg-surface" data-testid="legal.screen" :data-slug="slug">
    <UiTopBar :title="legal.title" :back-label="settings.legalPage.back" back-testid="legal.back" @back="back" />
    <div class="mx-auto flex max-w-(--size-max-content) flex-col pt-md">
      <SettingsLegalDocument :document="legal" />
    </div>
  </main>
</template>

<style>
/* Layout C (docs/design-sketches/sicherheit): the round back button with the page's short title in
   the bar, the document under it (LegalDocument: Stand, its own title large, the sections). */
.legal-page {
  padding-bottom: calc(env(safe-area-inset-bottom) + var(--spacing-xl));
  padding-left: calc(env(safe-area-inset-left) + var(--spacing-screen));
  padding-right: calc(env(safe-area-inset-right) + var(--spacing-screen));
}
</style>
