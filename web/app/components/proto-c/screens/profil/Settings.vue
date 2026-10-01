<script setup lang="ts">
import Icon from '~/components/proto/Icon.vue'
import { myEmail, organizer } from '../../data'
import Button from '../../kit/Button.vue'
import Card from '../../kit/Card.vue'
import NavBar from '../../kit/NavBar.vue'
import Overline from '../../kit/Overline.vue'
import { useVariantClasses } from '../../variants'
import Toggle from './Toggle.vue'

/**
 * Einstellungen (SPEC.md §4.5): Benachrichtigungen, Konto mit Datenexport,
 * die Organisation (nur die Organisatorin sieht sie — hier als Beispiel
 * mitgezeichnet), die Rechtstexte, Abmelden. "Konto löschen" steht nach
 * docs/DESIGN.md §6 allein am Fuß der Seite, in der Fehlerfarbe und mit einem
 * Satz, der sagt, was passiert.
 */
const { motifs, prose } = useVariantClasses()

const divider = computed(() =>
  motifs.value.dashed ? 'border-b border-dashed border-outline' : 'border-b-[1px] border-surface-low',
)
</script>

<template>
  <div class="flex h-full flex-col bg-surface">
    <NavBar :large="false" back title="Einstellungen" />

    <div class="flex-1 overflow-hidden px-[20px] pt-md pb-[34px]">
      <!-- Benachrichtigungen -->
      <Overline>Benachrichtigungen</Overline>
      <Card flush class="mt-[6px] overflow-hidden">
        <div class="flex min-h-[52px] items-center gap-md px-card py-sm" :class="divider">
          <span class="text-ink-muted"><Icon name="heart" :size="20" /></span>
          <span class="flex-1 text-body text-ink">Anfragen</span>
          <Toggle on />
        </div>
        <div class="flex min-h-[52px] items-center gap-md px-card py-sm">
          <span class="text-ink-muted"><Icon name="inbox" :size="20" /></span>
          <span class="flex-1 text-body text-ink">Nachrichten</span>
          <Toggle on />
        </div>
      </Card>

      <!-- Konto -->
      <Overline class="mt-lg">Konto</Overline>
      <Card flush class="mt-[6px] overflow-hidden">
        <div class="flex min-h-[52px] items-center gap-md px-card py-sm" :class="divider">
          <span class="text-ink-muted"><Icon name="person" :size="20" /></span>
          <span class="shrink-0 text-body text-ink">E-Mail</span>
          <span class="min-w-0 flex-1 truncate text-right text-label text-ink-faint">{{ myEmail }}</span>
        </div>
        <div class="flex min-h-[52px] items-center gap-md px-card py-sm">
          <span class="text-ink-muted"><Icon name="arrowRight" :size="20" /></span>
          <span class="flex-1 text-body text-ink">Meine Daten exportieren</span>
          <span class="text-ink-faint"><Icon name="chevronRight" :size="18" /></span>
        </div>
      </Card>

      <!-- Organisation: steht nur bei der Organisatorin, hier als Beispiel -->
      <Overline class="mt-lg">Organisation</Overline>
      <Card flush class="mt-[6px] overflow-hidden">
        <div class="flex min-h-[52px] items-center gap-md px-card py-sm">
          <span class="text-ink-muted"><Icon name="shield" :size="20" /></span>
          <span class="flex-1 text-body text-ink">Mitglieder und Einladungen</span>
          <span class="text-ink-faint"><Icon name="chevronRight" :size="18" /></span>
        </div>
      </Card>
      <p class="mt-[6px] text-caption text-ink-faint" :class="prose">Diesen Abschnitt sieht nur {{ organizer }}.</p>

      <!-- Rechtliches -->
      <Overline class="mt-lg">Rechtliches</Overline>
      <Card flush class="mt-[6px] overflow-hidden">
        <div class="flex min-h-[52px] items-center gap-md px-card py-sm" :class="divider">
          <span class="text-ink-muted"><Icon name="lock" :size="20" /></span>
          <span class="flex-1 text-body text-ink">Datenschutz</span>
          <span class="text-ink-faint"><Icon name="chevronRight" :size="18" /></span>
        </div>
        <div class="flex min-h-[52px] items-center gap-md px-card py-sm">
          <span class="text-ink-muted"><Icon name="book" :size="20" /></span>
          <span class="flex-1 text-body text-ink">Impressum</span>
          <span class="text-ink-faint"><Icon name="chevronRight" :size="18" /></span>
        </div>
      </Card>

      <div class="mt-lg"><Button tone="tertiary">Abmelden</Button></div>

      <!-- Allein am Fuß der Seite -->
      <div class="mt-lg text-center">
        <Button tone="destructive">Konto löschen</Button>
        <p class="mx-auto mt-xs max-w-[300px] text-caption text-ink-faint" :class="prose">
          Dein Profil und eure Nachrichten werden dabei endgültig gelöscht.
        </p>
      </div>
    </div>
  </div>
</template>
