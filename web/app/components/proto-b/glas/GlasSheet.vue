<script setup lang="ts">
import AvatarB from '../AvatarB.vue'
import IconB from '../IconB.vue'
import { byId, memberPoints } from '../shared'
import GlasCanvas from './GlasCanvas.vue'
import './glas.css'

/** Profil-Sheet: schwebt mit Rand, der Kopf ist fast klares Glas über der Karte. */
const member = byId('clara')
// Marker im oberen Drittel: durch den klaren Kopf des Sheets bleiben sie weich sichtbar.
const visible = memberPoints.filter((p) => p.y < 248)
const nope = byId('clara').nope
</script>

<template>
  <div class="gl">
    <GlasCanvas />

    <div class="gls-pins">
      <div v-for="p in visible" :key="p.member.id" class="gls-pin" :style="{ left: `${p.x}px`, top: `${p.y}px` }">
        <AvatarB :member="p.member" :size="48" ring="#ffffff" :ring-width="3" />
      </div>
    </div>

    <div class="gls-scrim" />

    <section class="gls-sheet gl-glass">
      <!-- Kopf: klares Glas, die Karte bleibt sichtbar -->
      <div class="gls-head">
        <span class="gls-grabber" />
        <button type="button" class="gls-close" aria-label="Schließen"><IconB name="close" :size="17" /></button>
      </div>

      <!-- Das Porträt sitzt auf der Kante zwischen klarem Kopf und Inhalt. -->
      <div class="gls-portrait">
        <AvatarB :member="member" :size="118" ring="#ffffff" :ring-width="5" :radius="40" />
      </div>

      <div class="gls-body">
        <h2 class="gls-name">{{ member.name }}</h2>
        <p class="gls-meta">{{ member.age }} · {{ member.city }}</p>

        <div class="gls-tags">
          <span class="gls-tag gls-tag--solid">{{ member.genre }}</span>
        </div>

        <p class="gls-about">{{ member.about }}</p>

        <h3 class="gl-eyebrow gls-label">Top 3</h3>
        <ol class="gls-books">
          <li v-for="(b, i) in member.top3" :key="b.title">
            <span class="gls-rank">{{ i + 1 }}</span>
            <span class="gls-book">
              <span class="gls-book__title">{{ b.title }}</span>
              <span class="gls-book__author">{{ b.author }}</span>
            </span>
          </li>
        </ol>

        <h3 class="gl-eyebrow gls-label">Nicht meins</h3>
        <p class="gls-nope">{{ nope }}</p>

        <h3 class="gl-eyebrow gls-label">Wochenenden</h3>
        <p class="gls-nope">{{ member.weekends.join(' · ') }}</p>
      </div>

      <div class="gls-fade" />

      <footer class="gls-foot">
        <button type="button" class="gl-primary gls-connect">Verbinden</button>
        <button type="button" class="gl-round gls-fav gl-glass" aria-label="Merken"><IconB name="bookmark" :size="20" /></button>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.gls-pins {
  position: absolute;
  inset: 0;
}

.gls-pin {
  position: absolute;
  transform: translate(-50%, -50%);
  filter: drop-shadow(0 6px 14px rgb(24 36 48 / 0.28));
}

.gls-scrim {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgb(16 26 38 / 0) 0%, rgb(16 26 38 / 0.06) 45%, rgb(16 26 38 / 0.16) 100%);
}

/* ---------- Sheet ---------- */

.gls-sheet {
  position: absolute;
  left: 8px;
  right: 8px;
  bottom: 8px;
  top: 150px;
  z-index: 25;
  border-radius: 36px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  /* Kein eigener Backdrop-Filter: sonst wird das Sheet zur Backdrop-Wurzel und
     Kopf und Körper könnten die Karte nicht mehr unterschiedlich stark filtern. */
  background: transparent;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
  animation: gls-settle 0.5s cubic-bezier(0.17, 0.84, 0.28, 1) both;
}

@keyframes gls-settle {
  from {
    transform: translateY(26px);
    opacity: 0;
  }
  to {
    transform: translateY(0);
    opacity: 1;
  }
}

.gls-head {
  position: relative;
  height: 92px;
  flex-shrink: 0;
  background: rgb(255 255 255 / 0.14);
  backdrop-filter: blur(4px) saturate(135%) brightness(1.04);
  -webkit-backdrop-filter: blur(4px) saturate(135%) brightness(1.04);
}

.gls-grabber {
  position: absolute;
  top: 10px;
  left: 50%;
  transform: translateX(-50%);
  width: 42px;
  height: 5px;
  border-radius: 999px;
  background: rgb(255 255 255 / 0.85);
  box-shadow: 0 1px 3px rgb(20 30 40 / 0.25);
}

.gls-close {
  position: absolute;
  top: 24px;
  right: 16px;
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 999px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #141820;
  background: rgb(255 255 255 / 0.7);
  backdrop-filter: blur(12px) saturate(170%);
  -webkit-backdrop-filter: blur(12px) saturate(170%);
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.9),
    0 3px 10px rgb(20 30 40 / 0.18);
}

.gls-body {
  position: relative;
  flex: 1;
  min-height: 0;
  padding: 58px 22px 10px;
  overflow: hidden;
  background: rgb(255 255 255 / 0.86);
  backdrop-filter: blur(44px) saturate(190%) brightness(1.05);
  -webkit-backdrop-filter: blur(44px) saturate(190%) brightness(1.05);
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.8);
}

.gls-portrait {
  position: absolute;
  top: 32px;
  left: 50%;
  z-index: 3;
  transform: translateX(-50%);
  display: flex;
  filter: drop-shadow(0 14px 28px rgb(20 30 44 / 0.32));
}

.gls-name {
  margin: 0;
  text-align: center;
  font-size: 29px;
  font-weight: 700;
  letter-spacing: -0.03em;
  line-height: 1.1;
  color: #141820;
}

.gls-meta {
  margin: 3px 0 0;
  text-align: center;
  font-size: 14px;
  font-weight: 500;
  color: #5a6375;
  font-variant-numeric: tabular-nums;
}

.gls-tags {
  margin-top: 11px;
  display: flex;
  justify-content: center;
  gap: 7px;
}

.gls-tag {
  display: inline-flex;
  align-items: center;
  height: 29px;
  padding: 0 12px;
  border-radius: 15px;
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 0.01em;
  color: #2c3442;
  background: rgb(255 255 255 / 0.72);
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.9),
    0 1px 3px rgb(20 30 40 / 0.1);
}

.gls-tag--solid {
  background: #15181f;
  color: #fff;
  box-shadow: 0 2px 8px rgb(20 30 40 / 0.22);
}

.gls-about {
  margin: 11px 0 0;
  text-align: center;
  font-size: 14px;
  line-height: 1.45;
  color: #39414f;
}

.gls-label {
  margin: 13px 0 5px;
}

.gls-books {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.gls-books li {
  display: flex;
  align-items: center;
  gap: 12px;
  height: 36px;
}

.gls-rank {
  width: 20px;
  text-align: center;
  font-size: 15px;
  font-weight: 700;
  color: #9aa3b3;
  font-variant-numeric: tabular-nums;
}

.gls-book {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.gls-book__title {
  font-size: 15px;
  font-weight: 600;
  color: #141820;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.gls-book__author {
  font-size: 12.5px;
  color: #5a6375;
}

.gls-nope {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.42;
  color: #4a5362;
}

/* Weicher Abschluss: der Inhalt läuft unter die Fußleiste. */
.gls-fade {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 84px;
  height: 26px;
  background: linear-gradient(180deg, rgb(252 253 253 / 0), rgb(252 253 253 / 0.85));
  pointer-events: none;
}

/* ---------- Fuß ---------- */

.gls-foot {
  position: relative;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 20px 24px;
  background: rgb(255 255 255 / 0.74);
  backdrop-filter: blur(34px) saturate(200%);
  -webkit-backdrop-filter: blur(34px) saturate(200%);
  box-shadow: inset 0 1px 0 rgb(20 24 32 / 0.06);
}

.gls-connect {
  flex: 1;
}

.gls-fav {
  width: 52px;
  height: 52px;
  border-radius: 26px;
}
</style>
