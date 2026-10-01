<script setup lang="ts">
import AvatarB from '../AvatarB.vue'
import IconB from '../IconB.vue'
import { me } from '~/components/proto/data'
import { byId, memberPoints, mePoint } from '../shared'
import BentoCanvas from './BentoCanvas.vue'
import BentoTabBar from './BentoTabBar.vue'
import { tintOf } from './tints'
import './bento.css'

/**
 * Karte, Bento-Richtung: die Karte ist eine große Kachel, darüber schweben
 * kleine Widgets — Umkreis, nächstes Wochenende und die gerade gewählte Leserin.
 */
const selected = byId('clara')
const tint = tintOf(selected)
const nearby = memberPoints.filter((p) => p.member.id !== selected.id).slice(0, 3)
</script>

<template>
  <div class="bn">
    <!-- Kopfzeile -->
    <header class="bnm-head bn-float">
      <span class="bnm-head__mark">
        <IconB name="map" :size="18" />
      </span>
      <span class="bnm-head__text">
        <span class="bnm-head__title">Karte</span>
        <span class="bnm-head__sub">8 Leserinnen in Deutschland</span>
      </span>
      <button type="button" class="bn-round bnm-head__btn" aria-label="Suchen"><IconB name="search" :size="19" /></button>
      <AvatarB :member="me" :size="36" :radius="13" ring="#ffffff" :ring-width="2" />
    </header>

    <!-- Die Karte selbst: eine Kachel -->
    <div class="bnm-maptile bn-tile">
      <div class="bnm-stage">
        <BentoCanvas />

        <div
          v-for="p in memberPoints"
          :key="p.member.id"
          class="bnm-pin"
          :class="{ 'bnm-pin--on': p.member.id === selected.id }"
          :style="{ left: `${p.x}px`, top: `${p.y}px` }"
        >
          <AvatarB
            :member="p.member"
            :size="p.member.id === selected.id ? 48 : 40"
            :radius="p.member.id === selected.id ? 17 : 14"
            :ring="p.member.id === selected.id ? tint.dot : '#ffffff'"
            :ring-width="p.member.id === selected.id ? 3 : 2.5"
          />
        </div>

        <div class="bnm-pin bnm-pin--me" :style="{ left: `${mePoint.x}px`, top: `${mePoint.y}px` }">
          <span class="bnm-ring" />
          <AvatarB :member="me" :size="42" :radius="15" ring="#221F1B" :ring-width="2.5" />
        </div>
      </div>
    </div>

    <!-- Widgets über der Karte -->
    <div class="bnm-widgets">
      <button type="button" class="bnm-near bn-tile bn-press">
        <span class="bn-num bnm-near__n">4</span>
        <span class="bnm-near__label">in deiner Nähe</span>
        <span class="bnm-near__faces">
          <AvatarB
            v-for="(p, i) in nearby"
            :key="p.member.id"
            :member="p.member"
            :size="22"
            :radius="8"
            ring="#ffffff"
            :ring-width="2"
            :style="{ marginLeft: i === 0 ? '0' : '-8px' }"
          />
        </span>
      </button>

      <button type="button" class="bnm-next bn-press">
        <span class="bnm-next__label">Nächstes Wochenende</span>
        <span class="bnm-next__title">Wintermärchen im Allgäu</span>
        <span class="bnm-next__count"><span class="bn-num">12</span> Tage</span>
      </button>
    </div>

    <div class="bnm-bottom">
      <button type="button" class="bnm-card bn-press" :style="{ background: tint.bg }">
        <AvatarB :member="selected" :size="52" :radius="18" ring="#ffffff" :ring-width="2.5" />
        <span class="bnm-card__text">
          <span class="bnm-card__name" :style="{ color: tint.ink }">{{ selected.name }}</span>
          <span class="bnm-card__meta" :style="{ color: tint.ink }">
            {{ selected.age }} · {{ selected.city }} · {{ selected.genre }}
          </span>
        </span>
        <span class="bnm-card__go" :style="{ background: tint.ink }"><IconB name="chevronRight" :size="17" /></span>
      </button>
    </div>

    <BentoTabBar active="karte" />
  </div>
</template>

<style scoped>
.bnm-head {
  position: absolute;
  left: 12px;
  right: 12px;
  top: 52px;
  z-index: 30;
  height: 62px;
  border-radius: 24px;
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 0 10px 0 12px;
}

.bnm-head__mark {
  width: 34px;
  height: 34px;
  flex-shrink: 0;
  border-radius: 12px;
  background: #f6e2d5;
  color: #7a4428;
  display: flex;
  align-items: center;
  justify-content: center;
}

.bnm-head__text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.bnm-head__title {
  font-size: 16px;
  font-weight: 600;
  letter-spacing: -0.02em;
  color: #221f1b;
}

.bnm-head__sub {
  font-size: 11.5px;
  color: #6f6962;
}

.bnm-head__btn {
  width: 38px;
  height: 38px;
  border-radius: 14px;
}

/* ---------- Kartenkachel ---------- */

.bnm-maptile {
  position: absolute;
  left: 12px;
  right: 12px;
  top: 126px;
  bottom: 104px;
  overflow: hidden;
  border-radius: 30px;
}

/* Die Geografie bleibt in Bildschirmkoordinaten und wird von der Kachel beschnitten. */
.bnm-stage {
  position: absolute;
  left: -12px;
  top: -126px;
  width: 393px;
  height: 852px;
}

.bnm-pin {
  position: absolute;
  transform: translate(-50%, -50%);
  filter: drop-shadow(0 4px 10px rgb(40 50 55 / 0.22));
  transition: transform 0.18s cubic-bezier(0.2, 0.9, 0.3, 1);
}

.bnm-pin:active {
  transform: translate(-50%, -50%) scale(0.92);
}

.bnm-pin--on {
  z-index: 4;
  filter: drop-shadow(0 8px 18px rgb(40 50 55 / 0.3));
}

.bnm-pin--me {
  z-index: 3;
}

.bnm-ring {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 42px;
  height: 42px;
  margin: -21px 0 0 -21px;
  border-radius: 16px;
  border: 2px solid rgb(34 31 27 / 0.35);
  animation: bnm-ring 3.2s cubic-bezier(0.2, 0.7, 0.3, 1) infinite;
}

@keyframes bnm-ring {
  0% {
    transform: scale(1);
    opacity: 0.6;
  }
  70%,
  100% {
    transform: scale(2.1);
    opacity: 0;
  }
}

/* ---------- Widgets ---------- */

/* Oben über Nord- und Ostsee, damit kein Gesicht verdeckt wird. */
.bnm-widgets {
  position: absolute;
  left: 22px;
  right: 22px;
  top: 138px;
  z-index: 30;
  display: flex;
  gap: 10px;
  align-items: stretch;
}

.bnm-bottom {
  position: absolute;
  left: 22px;
  right: 22px;
  bottom: 108px;
  z-index: 30;
}

.bnm-near {
  width: 112px;
  flex-shrink: 0;
  border-radius: 22px;
  padding: 10px 12px 10px;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.bnm-near__n {
  font-size: 26px;
  color: #221f1b;
}

.bnm-near__label {
  font-size: 10.5px;
  font-weight: 500;
  color: #6f6962;
}

.bnm-near__faces {
  margin-top: 6px;
  display: flex;
}

.bnm-next {
  flex: 1;
  min-width: 0;
  border-radius: 22px;
  padding: 10px 13px 10px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  justify-content: center;
  background: #dfe9da;
  box-shadow:
    inset 0 0 0 1px rgb(61 88 54 / 0.08),
    0 10px 24px rgb(34 31 27 / 0.08);
}

.bnm-next__label {
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #3d5836;
  opacity: 0.8;
}

.bnm-next__title {
  font-family: 'Fraunces', Georgia, serif;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.15;
  letter-spacing: -0.01em;
  color: #3d5836;
}

.bnm-next__count {
  margin-top: 2px;
  font-size: 11px;
  font-weight: 500;
  color: #3d5836;
}

.bnm-next__count .bn-num {
  font-size: 14px;
  margin-right: 2px;
}

/* ---------- Gewählte Leserin ---------- */

.bnm-card {
  border-radius: 26px;
  padding: 11px 12px;
  display: flex;
  align-items: center;
  gap: 12px;
  box-shadow:
    inset 0 0 0 1px rgb(34 31 27 / 0.05),
    0 12px 28px rgb(34 31 27 / 0.12);
}

.bnm-card__text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.bnm-card__name {
  font-size: 16.5px;
  font-weight: 600;
  letter-spacing: -0.02em;
}

.bnm-card__meta {
  font-size: 11.5px;
  font-weight: 500;
  opacity: 0.78;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.bnm-card__go {
  width: 34px;
  height: 34px;
  flex-shrink: 0;
  border-radius: 13px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
}
</style>
