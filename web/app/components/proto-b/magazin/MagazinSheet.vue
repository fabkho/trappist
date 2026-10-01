<script setup lang="ts">
import AvatarB from '../AvatarB.vue'
import IconB from '../IconB.vue'
import { byId, memberPoints } from '../shared'
import MagazinCanvas from './MagazinCanvas.vue'
import './magazin.css'

/**
 * Profil-Sheet: die Aufmacherseite eines Porträts. Links die angeschnittene
 * Bildplatte, rechts der Steckbrief, darunter der Name so groß wie eine
 * Schlagzeile, „Über mich" als Auszugszitat und die Top 3 als Inhaltsverzeichnis.
 */
const member = byId('clara')
const visible = memberPoints.filter((p) => p.y < 190)

const facts = [
  { label: 'Alter', value: `${member.age} Jahre` },
  { label: 'Zu Hause', value: member.city },
  { label: 'Liest am liebsten', value: member.genre },
  { label: 'Wochenenden', value: String(member.weekends.length) },
]
</script>

<template>
  <div class="mg">
    <MagazinCanvas />
    <div class="mgs-pins mg-grain">
      <div v-for="p in visible" :key="p.member.id" class="mgs-pin" :style="{ left: `${p.x}px`, top: `${p.y}px` }">
        <AvatarB :member="p.member" :size="34" ring="#1A1613" :ring-width="1" />
      </div>
    </div>

    <section class="mgs-sheet">
      <span class="mgs-grabber" />

      <!-- Aufmacher: angeschnittene Bildplatte und Steckbrief -->
      <div class="mgs-cover">
        <div class="mgs-plate mg-grain">
          <img :src="member.photo" :alt="member.name" />
          <span class="mg-kicker mgs-plate__kicker">Porträt Nr. 04</span>
        </div>

        <div class="mgs-side">
          <span class="mg-kicker">Steckbrief</span>
          <div class="mg-rule mgs-side__rule" />
          <dl class="mgs-facts">
            <div v-for="f in facts" :key="f.label">
              <dt class="mgs-facts__label">{{ f.label }}</dt>
              <dd class="mgs-facts__value">{{ f.value }}</dd>
            </div>
          </dl>
        </div>

        <button type="button" class="mgs-close" aria-label="Schließen"><IconB name="close" :size="16" /></button>
      </div>

      <div class="mgs-body">
        <h2 class="mg-head mgs-name">Clara<br />Behrens</h2>

        <div class="mg-rule mgs-rule" />

        <!-- Auszugszitat -->
        <blockquote class="mgs-quote">
          <span class="mgs-quote__mark" aria-hidden="true">„</span>
          {{ member.about }}
        </blockquote>

        <div class="mg-section mgs-section">
          <span class="mg-kicker">Top 3</span>
          <span class="mg-section__line" />
        </div>

        <ol class="mgs-toc">
          <li v-for="(b, i) in member.top3" :key="b.title">
            <span class="mgs-toc__n">{{ i + 1 }}</span>
            <span class="mgs-toc__text">
              <span class="mgs-toc__title">{{ b.title }}</span>
              <span class="mgs-toc__author">{{ b.author }}</span>
            </span>
          </li>
        </ol>

        <p class="mgs-nope"><span class="mg-kicker">Nicht meins</span>{{ member.nope }}</p>

        <p class="mgs-nope"><span class="mg-kicker">Wochenenden</span>{{ member.weekends.join(' · ') }}</p>
      </div>

      <div class="mgs-fade" />

      <footer class="mgs-foot">
        <button type="button" class="mg-btn mgs-connect">Verbinden</button>
        <button type="button" class="mgs-fav" aria-label="Merken"><IconB name="bookmark" :size="19" /></button>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.mgs-pins {
  position: absolute;
  inset: 0;
}

.mgs-pin {
  position: absolute;
  transform: translate(-50%, -50%);
  filter: drop-shadow(0 3px 8px rgb(44 33 22 / 0.18));
}

/* ---------- Sheet ---------- */

.mgs-sheet {
  position: absolute;
  left: 8px;
  right: 8px;
  bottom: 8px;
  top: 104px;
  z-index: 25;
  border-radius: 34px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  background: #fffdf8;
  box-shadow:
    inset 0 0 0 1px rgb(26 22 19 / 0.07),
    0 -2px 10px rgb(44 33 22 / 0.06),
    0 24px 60px rgb(44 33 22 / 0.26);
  animation: mgs-settle 0.5s cubic-bezier(0.17, 0.84, 0.28, 1) both;
}

@keyframes mgs-settle {
  from {
    transform: translateY(26px);
    opacity: 0;
  }
  to {
    transform: translateY(0);
    opacity: 1;
  }
}

.mgs-grabber {
  position: absolute;
  top: 9px;
  left: 107px;
  z-index: 5;
  transform: translateX(-50%);
  width: 40px;
  height: 4px;
  border-radius: 999px;
  background: rgb(255 253 248 / 0.7);
}

/* ---------- Aufmacher ---------- */

.mgs-cover {
  position: relative;
  flex-shrink: 0;
  height: 190px;
  display: flex;
}

.mgs-plate {
  position: relative;
  width: 214px;
  flex-shrink: 0;
  overflow: hidden;
  background: #e4dbcd;
  border-bottom-right-radius: 20px;
}

.mgs-plate img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 50% 20%;
  display: block;
  filter: contrast(1.05) saturate(0.82) sepia(0.12);
}

/* Bildunterschrift liegt auf dem Foto, der Steckbrief bleibt frei. */
.mgs-plate__kicker {
  position: absolute;
  left: 16px;
  bottom: 13px;
  color: rgb(255 253 248 / 0.95);
  text-shadow: 0 1px 6px rgb(26 22 19 / 0.55);
}

.mgs-side {
  flex: 1;
  min-width: 0;
  padding: 46px 16px 12px 15px;
  display: flex;
  flex-direction: column;
}

.mgs-side__rule {
  margin: 8px 0 12px;
}

.mgs-facts {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.mgs-facts__label {
  font-family: 'Jost', ui-sans-serif, system-ui, sans-serif;
  font-size: 8.5px;
  font-weight: 600;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  color: #736a60;
}

.mgs-facts__value {
  margin: 1px 0 0;
  font-family: 'Source Serif 4', Georgia, serif;
  font-size: 14.5px;
  line-height: 1.2;
  color: #1a1613;
}

.mgs-close {
  position: absolute;
  top: 14px;
  right: 14px;
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 15px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #1a1613;
  background: transparent;
  box-shadow: inset 0 0 0 1px rgb(26 22 19 / 0.18);
}

/* ---------- Satzspiegel ---------- */

.mgs-body {
  position: relative;
  flex: 1;
  min-height: 0;
  padding: 13px 22px 8px;
  overflow: hidden;
}

.mgs-name {
  font-size: 42px;
  line-height: 0.85;
  letter-spacing: -0.02em;
  margin-left: -2px;
}

.mgs-rule {
  margin: 11px 0 11px;
}

.mgs-quote {
  position: relative;
  margin: 0;
  padding-left: 24px;
  font-family: 'Instrument Serif', Georgia, serif;
  font-style: italic;
  font-size: 20px;
  line-height: 1.18;
  color: #1a1613;
}

.mgs-quote__mark {
  position: absolute;
  left: -5px;
  top: 3px;
  font-size: 44px;
  line-height: 1;
  font-style: normal;
  color: #a5321c;
}

.mgs-section {
  margin: 11px 0 4px;
}

.mgs-toc {
  margin: 0;
  padding: 0;
  list-style: none;
}

.mgs-toc li {
  display: flex;
  align-items: baseline;
  gap: 13px;
  padding: 2px 0 3px;
  border-bottom: 1px solid rgb(26 22 19 / 0.08);
}

.mgs-toc__n {
  width: 24px;
  flex-shrink: 0;
  font-family: 'Instrument Serif', Georgia, serif;
  font-size: 28px;
  line-height: 1;
  color: #a5321c;
  font-variant-numeric: tabular-nums;
}

.mgs-toc__text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.mgs-toc__title {
  font-family: 'Source Serif 4', Georgia, serif;
  font-size: 16.5px;
  font-weight: 600;
  letter-spacing: -0.005em;
  color: #1a1613;
}

.mgs-toc__author {
  font-family: 'Jost', ui-sans-serif, system-ui, sans-serif;
  font-size: 9.5px;
  font-weight: 500;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: #736a60;
}

/* Marginalie: Label und Satz in einer Zeile, spart Höhe. */
.mgs-nope {
  margin: 11px 0 0;
  font-size: 14px;
  line-height: 1.45;
  color: #4a433c;
}

.mgs-nope .mg-kicker {
  display: inline;
  margin-right: 9px;
  color: #a5321c;
}

.mgs-fade {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 84px;
  height: 30px;
  background: linear-gradient(180deg, rgb(255 253 248 / 0), rgb(255 253 248 / 0.96));
  pointer-events: none;
}

/* ---------- Fuß ---------- */

.mgs-foot {
  position: relative;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 18px 24px;
  background: #fffdf8;
  box-shadow: inset 0 1px 0 rgb(26 22 19 / 0.1);
}

.mgs-connect {
  flex: 1;
}

.mgs-fav {
  width: 50px;
  height: 50px;
  border: 0;
  border-radius: 25px;
  background: transparent;
  box-shadow: inset 0 0 0 1px rgb(26 22 19 / 0.16);
  color: #1a1613;
  display: flex;
  align-items: center;
  justify-content: center;
}
</style>
