<script setup lang="ts">
import { computed } from 'vue'
import { shell } from '~/copy/shell'
import { useProfileStore } from '~/stores/profile'
import CAvatar from '../ui/CAvatar.vue'

// Karte in layout C: the map itself stays exactly what it is (`ShellGate` + `MapScreen`, its own
// canvas, its weekend chips, "Zu meinem Ort", the attribution and the faces that open a member's
// sheet). What changes is the chrome around it: Libellus heads every tab with the member's own
// face at the trailing edge, which opens /profil — and because this screen is full-bleed, that
// face floats over the map in a circle of glass, as all of Libellus' chrome floats over its
// pages. The map's chip row steps down under it, so nothing of the filter is ever covered.
//
// The pins, the faces and everything the map does are the original's, untouched.
useHead({ title: shell.tabs.karte })

const profile = useProfileStore()
/** Only over the map itself: the locked screen (an unfinished profile) keeps its own column. */
const shown = computed(() => !!profile.profile && profile.isComplete)
</script>

<template>
  <div class="c-karte">
    <ShellGate kind="karte">
      <MapScreen />
    </ShellGate>

    <NuxtLink v-if="shown" to="/profil" class="avatar" :aria-label="shell.tabs.profil" data-testid="shell.avatar">
      <span class="round edge">
        <CAvatar :member-id="profile.profile?.id ?? null" :name="profile.profile?.name ?? ''" :photo="profile.profile?.avatarUrl" />
      </span>
    </NuxtLink>
  </div>
</template>

<style scoped>
/* Her face, in the corner Libellus keeps for it, over the map's own light. */
.avatar {
  position: fixed;
  top: var(--bar-top);
  right: calc(var(--safe-area-right) + var(--spacing-ms));
  z-index: 20;
  display: flex;
  width: var(--size-touch);
  height: var(--size-touch);
  align-items: center;
  justify-content: center;
}
.round {
  display: flex;
  width: var(--size-touch);
  height: var(--size-touch);
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-pill);
  background-color: var(--color-glass);
  -webkit-backdrop-filter: blur(var(--blur-chrome));
  backdrop-filter: blur(var(--blur-chrome));
  box-shadow: var(--shadow-float);
}
.avatar:focus-visible .round {
  outline: var(--stroke-focus) solid var(--color-accent);
  outline-offset: 2px;
}

/* The weekend chips move down under the floating face, so the filter keeps the whole width to
   itself and nothing of it ever sits behind the glass (the map's camera follows the row's new
   bottom edge by itself: it measures it). */
.c-karte :deep(.map-band) {
  padding-top: calc(var(--bar-top) + var(--size-touch) + var(--spacing-xs));
}
</style>
