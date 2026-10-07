<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { DEFAULT_VARIANT, STORAGE_KEY, designVariants } from './variants'
import { LAYOUTS, demoRequests, designLayout, setDemoRequests, setDesignLayout, type DesignLayout } from './state'

/**
 * The dev-only design-variant switch (plugin.client.ts mounts it as an app of
 * its own, outside the page). Styled with fixed values on purpose: it must look
 * the same in every variant, so none of the tokens it switches reach it.
 */
const current = ref(document.documentElement.dataset.theme ?? DEFAULT_VARIANT)
const open = ref(false)

function pick(key: string) {
  sessionStorage.setItem(STORAGE_KEY, key)
  const url = new URL(window.location.href)
  url.searchParams.set('theme', key)
  // The map reads its colours off the tokens once, when it is drawn: reload there.
  if (document.querySelector('.maplibregl-map')) {
    window.location.replace(url)
    return
  }
  window.history.replaceState(window.history.state, '', url)
  document.documentElement.dataset.theme = key
  current.value = key
}

function pickLayout(key: DesignLayout) {
  setDesignLayout(key)
  const url = new URL(window.location.href)
  url.searchParams.set('layout', key)
  window.history.replaceState(window.history.state, '', url)
}

/** Alt+1 … Alt+4 pick a look, Alt+L steps through the layouts, without opening the picker. */
function onKey(event: KeyboardEvent) {
  if (!event.altKey) return
  if (event.code === 'KeyL') {
    event.preventDefault()
    const keys = LAYOUTS.map((layout) => layout.key)
    pickLayout(keys[(keys.indexOf(designLayout.value) + 1) % keys.length]!)
    return
  }
  const index = Number(event.code.replace('Digit', '')) - 1
  const variant = designVariants[index]
  if (variant) {
    event.preventDefault()
    pick(variant.key)
  }
}

onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="dvp" :class="{ 'dvp--open': open }">
    <template v-if="open">
      <button
        v-for="(variant, index) in designVariants"
        :key="variant.key"
        type="button"
        class="dvp__item"
        :class="{ 'dvp__item--on': variant.key === current }"
        :title="`${variant.note} (Alt+${index + 1})`"
        @click="pick(variant.key)"
      >
        {{ variant.label }}
      </button>
      <span class="dvp__sep" />
      <button
        v-for="layout in LAYOUTS"
        :key="layout.key"
        type="button"
        class="dvp__item"
        :class="{ 'dvp__item--on': layout.key === designLayout }"
        :title="`Layout ${layout.label} (Alt+L)`"
        @click="pickLayout(layout.key)"
      >
        {{ `Layout ${layout.label}` }}
      </button>
      <span class="dvp__sep" />
      <button
        type="button"
        class="dvp__item"
        :class="{ 'dvp__item--on': demoRequests }"
        title="Zwei erfundene Freundschaftsanfragen auf Friends (Layout C), nur im Browser"
        @click="setDemoRequests(!demoRequests)"
      >
        Demo-Anfragen
      </button>
    </template>
    <button type="button" class="dvp__toggle" :title="open ? 'Zuklappen' : 'Design-Variante wählen'" @click="open = !open">
      {{ open ? '×' : `${designVariants.find((variant) => variant.key === current)?.label ?? current} · ${designLayout === 'heute' ? 'heute' : designLayout.toUpperCase()}` }}
    </button>
  </div>
</template>

<style scoped>
.dvp {
  position: fixed;
  top: calc(env(safe-area-inset-top) + 2px);
  left: 50%;
  transform: translateX(-50%);
  z-index: 2147483000;
  display: flex;
  gap: 4px;
  padding: 3px;
  border-radius: 18px;
  background: rgb(20 20 20 / 0.82);
  font: 500 11px/1 ui-monospace, SFMono-Regular, Menlo, monospace;
  letter-spacing: 0;
  box-shadow: 0 2px 10px rgb(0 0 0 / 0.25);
  flex-wrap: wrap;
  justify-content: center;
  max-width: calc(100vw - 12px);
  -webkit-backdrop-filter: blur(8px);
  backdrop-filter: blur(8px);
}
.dvp button {
  all: unset;
  cursor: pointer;
  padding: 6px 9px;
  border-radius: 999px;
  color: #fff;
  white-space: nowrap;
}
.dvp__item {
  opacity: 0.7;
}
.dvp__item--on {
  background: #fff;
  color: #111 !important;
  opacity: 1;
}
.dvp__sep {
  width: 1px;
  align-self: stretch;
  margin: 4px 2px;
  background: rgb(255 255 255 / 0.3);
}
.dvp__toggle {
  opacity: 0.9;
}
</style>
