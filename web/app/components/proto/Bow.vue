<script setup lang="ts">
// Das Schleifchen der Messe-Karte: zwei Tropfenschlaufen, ein runder Knoten,
// zwei schmale Bänder, alles als Linie gezeichnet und mit dem hellen
// Periwinkle gefüllt. Nur im Stil "Briefpapier", immer über einem Titel.
withDefaults(defineProps<{ size?: number }>(), { size: 30 })
</script>

<template>
  <svg
    :width="size"
    :height="Math.round(size * 0.7)"
    viewBox="0 0 40 28"
    fill="none"
    aria-hidden="true"
    class="text-accent"
  >
    <g stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round">
      <!-- linke Schlaufe, nach außen angehoben -->
      <path
        d="M18 13.2C14.6 8.4 8.4 5.2 4.8 7.6 1.4 9.9 2.6 15 6.8 16.6c3.8 1.4 8.6.4 11.6-1.2Z"
        class="fill-accent-soft"
      />
      <!-- rechte Schlaufe -->
      <path
        d="M22 13.2C25.4 8.4 31.6 5.2 35.2 7.6c3.4 2.3 2.2 7.4-2 9-3.8 1.4-8.6.4-11.6-1.2Z"
        class="fill-accent-soft"
      />
      <!-- linkes Band -->
      <path
        d="M19 17c-.8 3.6-2.8 6.8-6 9.8 2-.4 3.6-1.2 4.8-2.6 1.2-2.2 1.9-4.6 2.2-7Z"
        class="fill-accent-soft"
      />
      <!-- rechtes Band -->
      <path
        d="M21 17c.8 3.6 2.8 6.8 6 9.8-2-.4-3.6-1.2-4.8-2.6-1.2-2.2-1.9-4.6-2.2-7Z"
        class="fill-accent-soft"
      />
      <!-- Knoten -->
      <circle cx="20" cy="14.8" r="2.6" class="fill-accent-soft" />
    </g>
  </svg>
</template>
