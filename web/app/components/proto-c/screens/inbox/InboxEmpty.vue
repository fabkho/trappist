<script setup lang="ts">
import Button from '../../kit/Button.vue'
import EmptyState from '../../kit/EmptyState.vue'
import NavBar from '../../kit/NavBar.vue'
import TabBar from '../../kit/TabBar.vue'

/**
 * Inbox ohne Anfragen und ohne Gespräche — der erste Tag eines neuen
 * Mitglieds. docs/DESIGN.md §6: ein Zeichen, eine Zeile, ein Satz, eine
 * Handlung. Die Kacheln bleiben weg, solange es nichts zu zählen gibt.
 */
</script>

<template>
  <div class="relative h-full overflow-hidden bg-surface">
    <div class="flex h-full flex-col pb-[110px]">
      <NavBar title="Inbox" />

      <div class="flex flex-1 items-center justify-center px-[20px] pb-[40px]">
        <EmptyState
          icon="inbox"
          title="Noch keine Nachrichten"
          text="Sobald du dich mit einem Mitglied verbindest, findest du eure Gespräche hier."
        >
          <Button tone="primary" :block="false">Zur Karte</Button>
        </EmptyState>
      </div>
    </div>

    <TabBar active="inbox" />
  </div>
</template>
