<script setup lang="ts">
import AvatarB from '../AvatarB.vue'
import IconB from '../IconB.vue'
import { me } from '~/components/proto/data'
import { memberPoints, mePoint } from '../shared'
import GlasCanvas from './GlasCanvas.vue'
import GlasTabBar from './GlasTabBar.vue'
import './glas.css'

/** Karte, Glas-Richtung: die Karte ist die Fläche, die Gesichter sind groß. */
const filters = ['Alle', 'Bodensee', 'Schwarzwald', 'Allgäu', 'Küste']
</script>

<template>
  <div class="gl">
    <GlasCanvas />

    <!-- Mitglieder -->
    <div class="gl-pins">
      <div
        v-for="p in memberPoints"
        :key="p.member.id"
        class="gl-pin"
        :style="{ left: `${p.x}px`, top: `${p.y}px` }"
      >
        <span class="gl-pin__shadow">
          <AvatarB :member="p.member" :size="46" ring="#ffffff" :ring-width="2.5" />
        </span>
        <span class="gl-pin__name">{{ p.member.short }}</span>
      </div>

      <!-- Eigener Ort -->
      <div class="gl-pin gl-pin--me" :style="{ left: `${mePoint.x}px`, top: `${mePoint.y}px` }">
        <span class="gl-halo" />
        <span class="gl-pulse" />
        <span class="gl-pin__shadow">
          <AvatarB :member="me" :size="52" ring="#15181f" :ring-width="3" />
        </span>
        <span class="gl-pin__name gl-pin__name--me">Du</span>
      </div>
    </div>

    <!-- Kopfzeile: Suche und Filter, schwebend -->
    <header class="gl-head">
      <div class="gl-search gl-glass">
        <IconB name="search" :size="19" />
        <span class="gl-search__ph">Mitglied oder Ort</span>
        <span class="gl-search__me">
          <AvatarB :member="me" :size="30" ring="#ffffff" :ring-width="1.5" />
        </span>
      </div>
      <div class="gl-chips">
        <button
          v-for="(f, i) in filters"
          :key="f"
          type="button"
          class="gl-chip"
          :class="i === 0 ? 'gl-chip--on' : 'gl-glass'"
        >
          {{ f }}
        </button>
      </div>
    </header>

    <!-- Werkzeugsäule -->
    <div class="gl-tools gl-glass">
      <button type="button" class="gl-round" aria-label="Kartenstil"><IconB name="layers" :size="21" /></button>
      <span class="gl-tools__sep" />
      <button type="button" class="gl-round" aria-label="Auf meinen Ort zentrieren">
        <IconB name="locate" :size="21" />
      </button>
    </div>

    <!-- Hinweiszeile über der Tab-Leiste -->
    <div class="gl-hint gl-glass">
      <span class="gl-hint__count">8</span>
      <span>Mitglieder sichtbar</span>
    </div>

    <GlasTabBar active="karte" />
  </div>
</template>

<style scoped>
.gl-pins {
  position: absolute;
  inset: 0;
}

.gl-pin {
  position: absolute;
  transform: translate(-50%, -50%);
  display: flex;
  flex-direction: column;
  align-items: center;
}

.gl-pin__shadow {
  display: block;
  filter: drop-shadow(0 6px 14px rgb(24 36 48 / 0.3));
  transition: transform 0.2s cubic-bezier(0.2, 0.9, 0.3, 1);
}

.gl-pin:active .gl-pin__shadow {
  transform: scale(0.92);
}

.gl-pin__name {
  position: absolute;
  top: calc(100% + 4px);
  padding: 1.5px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.01em;
  color: #141820;
  white-space: nowrap;
  background: rgb(255 255 255 / 0.88);
  backdrop-filter: blur(8px) saturate(150%);
  -webkit-backdrop-filter: blur(8px) saturate(150%);
  box-shadow: 0 2px 7px rgb(24 36 48 / 0.18);
}

.gl-pin__name--me {
  background: #15181f;
  color: #fff;
}

.gl-pin--me {
  z-index: 3;
}

.gl-halo {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 104px;
  height: 104px;
  margin: -52px 0 0 -52px;
  border-radius: 999px;
  background: radial-gradient(circle, rgb(21 24 31 / 0.13) 0%, rgb(21 24 31 / 0.05) 54%, rgb(21 24 31 / 0) 72%);
}

.gl-pulse {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 52px;
  height: 52px;
  margin: -26px 0 0 -26px;
  border-radius: 999px;
  border: 1.5px solid rgb(21 24 31 / 0.42);
  animation: gl-pulse 3.4s cubic-bezier(0.2, 0.7, 0.3, 1) infinite;
}

@keyframes gl-pulse {
  0% {
    transform: scale(1);
    opacity: 0.55;
  }
  70% {
    transform: scale(2.3);
    opacity: 0;
  }
  100% {
    transform: scale(2.3);
    opacity: 0;
  }
}

/* ---------- Kopfzeile ---------- */

.gl-head {
  position: absolute;
  inset-inline: 0;
  top: 0;
  z-index: 20;
  padding-top: 58px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.gl-search {
  margin: 0 16px;
  height: 48px;
  border-radius: 24px;
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 0 6px 0 16px;
  color: #6b7486;
}

.gl-search__ph {
  flex: 1;
  font-size: 15px;
  font-weight: 500;
  color: #5e6878;
}

.gl-search__me {
  display: flex;
  padding-right: 3px;
}

/* ---------- Werkzeuge ---------- */

.gl-tools {
  position: absolute;
  right: 16px;
  bottom: 182px;
  z-index: 30;
  width: 54px;
  border-radius: 27px;
  padding: 4px;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.gl-tools__sep {
  width: 26px;
  height: 1px;
  background: rgb(20 24 32 / 0.12);
}

/* ---------- Hinweis ---------- */

.gl-hint {
  position: absolute;
  right: 16px;
  bottom: 118px;
  z-index: 30;
  height: 38px;
  border-radius: 19px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 16px 0 7px;
  font-size: 13.5px;
  font-weight: 500;
  color: #2c3442;
  white-space: nowrap;
}

.gl-hint__count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 999px;
  background: #15181f;
  color: #fff;
  font-size: 12px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
</style>
