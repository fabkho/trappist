<script setup lang="ts">
import AvatarB from '../AvatarB.vue'
import IconB from '../IconB.vue'
import { byId, memberPoints } from '../shared'
import BentoCanvas from './BentoCanvas.vue'
import { tintOf } from './tints'
import './bento.css'

/**
 * Profil-Sheet: ein Raster aus Kacheln. Foto, Name, Genre, Zitat, Top 3,
 * Wochenenden und „Nicht meins" sind je eine eigene Kachel in ihrer Farbe —
 * konzentrische Radien, nichts berührt den Rand.
 */
const member = byId('clara')
const tint = tintOf(member)
const visible = memberPoints.filter((p) => p.y < 170)
</script>

<template>
  <div class="bn">
    <BentoCanvas />
    <div class="bns-pins">
      <div v-for="p in visible" :key="p.member.id" class="bns-pin" :style="{ left: `${p.x}px`, top: `${p.y}px` }">
        <AvatarB :member="p.member" :size="40" :radius="14" ring="#ffffff" :ring-width="2.5" />
      </div>
    </div>
    <div class="bns-scrim" />

    <section class="bns-sheet" :style="{ background: tint.soft }">
      <div class="bns-handle">
        <span class="bns-grabber" />
        <button type="button" class="bns-close" aria-label="Schließen"><IconB name="close" :size="16" /></button>
      </div>

      <div class="bns-grid">
        <!-- Foto -->
        <div class="bns-photo bn-tile bn-press">
          <img :src="member.photo" :alt="member.name" />
        </div>

        <!-- Name, Alter, Ort -->
        <div class="bns-name bn-tile">
          <h2 class="bns-name__h">{{ member.name }}</h2>
          <p class="bns-name__meta">{{ member.age }} Jahre</p>
          <p class="bns-name__city"><IconB name="locate" :size="13" />{{ member.city }}</p>
        </div>

        <!-- Genre -->
        <div class="bns-genre" :style="{ background: tint.bg, color: tint.ink }">
          <span class="bns-genre__label">Liest am liebsten</span>
          <span class="bns-genre__value">{{ member.genre }}</span>
        </div>

        <!-- Zitat -->
        <div class="bns-quote bn-tile">
          <span class="bn-label">Über mich</span>
          <p class="bns-quote__text">{{ member.about }}</p>
        </div>

        <!-- Top 3 -->
        <div class="bns-top bn-tile">
          <span class="bn-label">Top 3</span>
          <ol class="bns-top__list">
            <li v-for="(b, i) in member.top3" :key="b.title">
              <span class="bns-top__n" :style="{ background: tint.bg, color: tint.ink }">{{ i + 1 }}</span>
              <span class="bns-top__text">
                <span class="bns-top__title">{{ b.title }}</span>
                <span class="bns-top__author">{{ b.author }}</span>
              </span>
            </li>
          </ol>
        </div>

        <!-- Wochenenden -->
        <div class="bns-weekends bn-tile bn-press">
          <span class="bn-label">Wochenenden</span>
          <span class="bn-num bns-weekends__n" :style="{ color: tint.ink }">{{ member.weekends.length }}</span>
          <ul class="bns-weekends__list">
            <li v-for="w in member.weekends" :key="w">
              <span class="bns-weekends__dot" :style="{ background: tint.dot }" />{{ w }}
            </li>
          </ul>
        </div>

        <!-- Nicht meins -->
        <div class="bns-nope bn-tile">
          <span class="bn-label">Nicht meins</span>
          <p class="bns-nope__text">{{ member.nope }}</p>
        </div>
      </div>

      <div class="bns-fade" :style="{ background: `linear-gradient(180deg, ${tint.soft}00, ${tint.soft})` }" />

      <footer class="bns-foot">
        <button type="button" class="bn-btn bns-connect">
          <IconB name="plus" :size="18" />
          Verbinden
        </button>
        <button type="button" class="bns-fav bn-tile bn-press" aria-label="Merken">
          <IconB name="bookmark" :size="19" />
        </button>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.bns-pins {
  position: absolute;
  inset: 0;
}

.bns-pin {
  position: absolute;
  transform: translate(-50%, -50%);
  filter: drop-shadow(0 4px 10px rgb(40 50 55 / 0.22));
}

.bns-scrim {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgb(32 40 44 / 0) 0%, rgb(32 40 44 / 0.1) 60%, rgb(32 40 44 / 0.2) 100%);
}

/* ---------- Sheet ---------- */

.bns-sheet {
  position: absolute;
  left: 8px;
  right: 8px;
  bottom: 8px;
  top: 96px;
  z-index: 25;
  border-radius: 40px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  box-shadow:
    inset 0 0 0 1px rgb(34 31 27 / 0.06),
    0 24px 60px rgb(32 40 44 / 0.3);
  animation: bns-settle 0.5s cubic-bezier(0.17, 0.84, 0.28, 1) both;
}

@keyframes bns-settle {
  from {
    transform: translateY(26px);
    opacity: 0;
  }
  to {
    transform: translateY(0);
    opacity: 1;
  }
}

.bns-handle {
  position: relative;
  height: 30px;
  flex-shrink: 0;
}

.bns-grabber {
  position: absolute;
  top: 10px;
  left: 50%;
  transform: translateX(-50%);
  width: 40px;
  height: 5px;
  border-radius: 999px;
  background: rgb(34 31 27 / 0.16);
}

.bns-close {
  position: absolute;
  top: 8px;
  right: 12px;
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 11px;
  background: rgb(255 255 255 / 0.8);
  box-shadow: inset 0 0 0 1px rgb(34 31 27 / 0.06);
  color: #221f1b;
  display: flex;
  align-items: center;
  justify-content: center;
}

/* ---------- Raster ---------- */

.bns-grid {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  padding: 0 12px 10px;
  align-content: start;
}

.bns-photo {
  grid-row: span 2;
  border-radius: 28px;
  overflow: hidden;
  height: 168px;
  background: #e7e2da;
  padding: 0;
}

.bns-photo img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 50% 18%;
  display: block;
}

.bns-name {
  border-radius: 28px;
  padding: 12px 15px 10px;
  height: 92px;
  display: flex;
  flex-direction: column;
}

.bns-name__h {
  margin: 0;
  font-family: 'Fraunces', Georgia, serif;
  font-size: 23px;
  font-weight: 600;
  line-height: 1.05;
  letter-spacing: -0.022em;
  color: #221f1b;
}

.bns-name__meta {
  margin: 4px 0 0;
  font-size: 12px;
  font-weight: 500;
  color: #6f6962;
}

.bns-name__city {
  margin: auto 0 0;
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12.5px;
  font-weight: 500;
  color: #55504a;
}

.bns-genre {
  border-radius: 28px;
  height: 66px;
  padding: 10px 15px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 3px;
  box-shadow:
    inset 0 0 0 1px rgb(34 31 27 / 0.04),
    0 10px 24px rgb(34 31 27 / 0.06);
}

.bns-genre__label {
  font-size: 9.5px;
  font-weight: 600;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  opacity: 0.72;
}

.bns-genre__value {
  font-size: 14.5px;
  font-weight: 600;
  letter-spacing: -0.015em;
  line-height: 1.15;
}

.bns-quote {
  grid-column: span 2;
  border-radius: 28px;
  padding: 11px 16px 12px;
}

.bns-quote__text {
  margin: 6px 0 0;
  font-family: 'Fraunces', Georgia, serif;
  font-style: italic;
  font-size: 15px;
  line-height: 1.32;
  letter-spacing: -0.005em;
  color: #221f1b;
}

.bns-top {
  grid-column: span 2;
  border-radius: 28px;
  padding: 11px 16px 12px;
}

.bns-top__list {
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.bns-top__list li {
  display: flex;
  align-items: center;
  gap: 11px;
}

.bns-top__n {
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.bns-top__text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.bns-top__title {
  font-size: 13.5px;
  font-weight: 600;
  letter-spacing: -0.015em;
  color: #221f1b;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.bns-top__author {
  font-size: 11px;
  color: #6f6962;
}

.bns-weekends,
.bns-nope {
  border-radius: 28px;
  padding: 11px 14px 12px;
  min-height: 100px;
}

.bns-weekends__n {
  display: block;
  margin: 2px 0 3px;
  font-size: 26px;
}

.bns-weekends__list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.bns-weekends__list li {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 10.5px;
  line-height: 1.22;
  color: #55504a;
}

.bns-weekends__dot {
  width: 5px;
  height: 5px;
  border-radius: 999px;
  flex-shrink: 0;
  margin-top: 4px;
}

.bns-nope__text {
  margin: 7px 0 0;
  font-size: 12px;
  line-height: 1.36;
  color: #55504a;
}

.bns-fade {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 88px;
  height: 28px;
  pointer-events: none;
}

/* ---------- Fuß ---------- */

.bns-foot {
  position: relative;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 14px 24px;
}

.bns-connect {
  flex: 1;
  height: 52px;
  border-radius: 20px;
}

.bns-fav {
  width: 52px;
  height: 52px;
  border-radius: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #221f1b;
}
</style>
