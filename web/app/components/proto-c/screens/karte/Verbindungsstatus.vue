<script setup lang="ts">
import Icon from '~/components/proto/Icon.vue'
import { useVariantClasses } from '../../variants'
import Button from '../../kit/Button.vue'
import NavBar from '../../kit/NavBar.vue'
import Overline from '../../kit/Overline.vue'

/**
 * One frame for the four states of the connect action (docs/DESIGN.md §6):
 * Verbinden → Angefragt → Annehmen/Ablehnen → Nachricht. Each block is the
 * bottom of the profile sheet, so the states can be compared without opening
 * four sheets.
 */
const { card, prose } = useVariantClasses()
</script>

<template>
  <div class="flex h-full flex-col bg-surface">
    <NavBar title="Verbinden" sub="Die Aktion unten im Profil-Sheet, in allen vier Zuständen." />

    <div class="flex flex-1 flex-col gap-md overflow-y-auto px-[20px] pt-lg pb-[30px]">
      <section>
        <Overline>Noch nicht verbunden</Overline>
        <div class="mt-sm p-card" :class="card">
          <Button tone="primary">
            <span class="inline-flex items-center gap-sm"><Icon name="heart" :size="18" />Verbinden</span>
          </Button>
        </div>
      </section>

      <section>
        <Overline>Anfrage gesendet</Overline>
        <div class="mt-sm p-card" :class="card">
          <Button tone="secondary" disabled>Angefragt</Button>
          <p class="mt-sm text-center text-caption text-ink-faint" :class="prose">
            Noch einmal tippen, um die Anfrage zurückzuziehen.
          </p>
        </div>
      </section>

      <section>
        <Overline>Sie hat dich angefragt</Overline>
        <div class="mt-sm p-card" :class="card">
          <Button tone="primary">Annehmen</Button>
          <Button tone="tertiary" class="mt-[2px]">Ablehnen</Button>
        </div>
      </section>

      <section>
        <Overline>Verbunden</Overline>
        <div class="mt-sm p-card" :class="card">
          <Button tone="primary">Nachricht</Button>
        </div>
      </section>
    </div>
  </div>
</template>
