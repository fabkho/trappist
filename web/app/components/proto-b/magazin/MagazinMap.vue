<script setup lang="ts">
import AvatarB from '../AvatarB.vue'
import IconB from '../IconB.vue'
import { me } from '~/components/proto/data'
import { memberPoints, mePoint } from '../shared'
import MagazinCanvas from './MagazinCanvas.vue'
import MagazinTabBar from './MagazinTabBar.vue'
import './magazin.css'

/**
 * Karte, Magazin-Richtung: der Aufmacher steht oben wie ein Titelkopf, die Karte
 * darunter ist nur Linie und Schrift. Mitglieder sind kleine, präzise Porträts
 * mit Bildunterschrift.
 */
const filters = ['Alle', 'Bodensee', 'Schwarzwald', 'Allgäu', 'Küste']
</script>

<template>
  <div class="mg mg-grain">
    <MagazinCanvas />

    <!-- Mitglieder: Porträtpunkt, Haarstrich, Bildunterschrift -->
    <div class="mgm-pins">
      <div
        v-for="p in memberPoints"
        :key="p.member.id"
        class="mgm-pin"
        :style="{ left: `${p.x}px`, top: `${p.y}px` }"
      >
        <AvatarB :member="p.member" :size="38" ring="#1A1613" :ring-width="1" />
        <span class="mgm-pin__tick" />
        <span class="mgm-pin__name">{{ p.member.short }}</span>
      </div>

      <div class="mgm-pin mgm-pin--me" :style="{ left: `${mePoint.x}px`, top: `${mePoint.y}px` }">
        <AvatarB :member="me" :size="44" ring="#A5321C" :ring-width="2" />
        <span class="mgm-pin__tick mgm-pin__tick--me" />
        <span class="mgm-pin__name mgm-pin__name--me">Du</span>
      </div>
    </div>

    <!-- Titelkopf -->
    <header class="mgm-masthead mg-float">
      <div class="mgm-masthead__top">
        <span class="mg-kicker">Trappist</span>
        <span class="mg-kicker">Rubrik Karte</span>
      </div>
      <div class="mg-rule mg-rule--double mgm-masthead__rule" />
      <h1 class="mg-head mgm-title">Acht Leserinnen</h1>
      <p class="mg-stand mgm-stand">Von der Kieler Förde bis an den Bodensee.</p>
    </header>

    <!-- Rubrikenleiste -->
    <div class="mgm-filters">
      <button
        v-for="(f, i) in filters"
        :key="f"
        type="button"
        class="mgm-filter"
        :class="i === 0 ? 'mgm-filter--on' : 'mg-float'"
      >
        {{ f }}
      </button>
    </div>

    <!-- Werkzeuge, zurückhaltend -->
    <div class="mgm-tools mg-float">
      <button type="button" class="mg-round" aria-label="Suchen"><IconB name="search" :size="19" /></button>
      <span class="mgm-tools__sep" />
      <button type="button" class="mg-round" aria-label="Auf meinen Ort zentrieren">
        <IconB name="locate" :size="19" />
      </button>
    </div>

    <!-- Kolumnentitel über der Tab-Leiste -->
    <div class="mgm-folio">
      <span class="mgm-folio__line" />
      <span class="mg-kicker">Acht von acht sichtbar</span>
      <span class="mgm-folio__line" />
    </div>

    <MagazinTabBar active="karte" />
  </div>
</template>

<style scoped>
.mgm-pins {
  position: absolute;
  inset: 0;
}

.mgm-pin {
  position: absolute;
  transform: translate(-50%, -50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  filter: drop-shadow(0 3px 8px rgb(44 33 22 / 0.18));
  transition: transform 0.2s cubic-bezier(0.2, 0.9, 0.3, 1);
}

.mgm-pin:active {
  transform: translate(-50%, -50%) scale(0.93);
}

.mgm-pin__tick {
  width: 1px;
  height: 7px;
  background: rgb(26 22 19 / 0.5);
}

.mgm-pin__name {
  padding: 1px 6px 1.5px;
  background: #fffdf8;
  box-shadow: 0 0 0 1px rgb(26 22 19 / 0.14);
  font-family: 'Jost', ui-sans-serif, system-ui, sans-serif;
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: #1a1613;
  white-space: nowrap;
}

.mgm-pin--me {
  z-index: 3;
}

.mgm-pin__tick--me {
  background: rgb(165 50 28 / 0.6);
}

.mgm-pin__name--me {
  background: #a5321c;
  color: #fffdf8;
  box-shadow: none;
}

/* ---------- Titelkopf ---------- */

.mgm-masthead {
  position: absolute;
  left: 12px;
  right: 12px;
  top: 48px;
  z-index: 20;
  border-radius: 26px;
  padding: 12px 18px 14px;
}

.mgm-masthead__top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}

.mgm-masthead__rule {
  margin: 8px 0 10px;
}

.mgm-title {
  font-size: 36px;
}

.mgm-stand {
  margin-top: 5px;
  font-size: 13.5px;
}

/* ---------- Rubriken ---------- */

.mgm-filters {
  position: absolute;
  inset-inline: 0;
  top: 170px;
  z-index: 20;
  display: flex;
  gap: 7px;
  padding: 0 12px 2px;
  overflow-x: auto;
  scrollbar-width: none;
}

.mgm-filters::-webkit-scrollbar {
  display: none;
}

.mgm-filter {
  flex-shrink: 0;
  height: 34px;
  padding: 0 15px;
  border: 0;
  border-radius: 17px;
  font-family: 'Jost', ui-sans-serif, system-ui, sans-serif;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: #1a1613;
  white-space: nowrap;
}

.mgm-filter--on {
  background: #1a1613;
  color: #fffdf8;
  box-shadow: 0 6px 16px rgb(26 22 19 / 0.22);
}

/* ---------- Werkzeuge ---------- */

.mgm-tools {
  position: absolute;
  right: 12px;
  bottom: 170px;
  z-index: 30;
  width: 52px;
  border-radius: 26px;
  padding: 3px;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.mgm-tools__sep {
  width: 24px;
  height: 1px;
  background: rgb(26 22 19 / 0.14);
}

/* ---------- Kolumnentitel ---------- */

.mgm-folio {
  position: absolute;
  inset-inline: 22px;
  bottom: 104px;
  z-index: 30;
  display: flex;
  align-items: center;
  gap: 11px;
}

.mgm-folio__line {
  flex: 1;
  height: 1px;
  background: rgb(26 22 19 / 0.2);
}
</style>
