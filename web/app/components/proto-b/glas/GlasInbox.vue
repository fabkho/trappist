<script setup lang="ts">
import AvatarB from '../AvatarB.vue'
import IconB from '../IconB.vue'
import { requests, threads } from '~/components/proto/data'
import { byId } from '../shared'
import GlasTabBar from './GlasTabBar.vue'
import './glas.css'

/** Inbox: die Farbe kommt aus den Fotos, nicht aus Flächen. */
const bloom = [byId('clara'), byId('mia'), byId('sophie')]
const shown = threads.slice(0, 3)
</script>

<template>
  <div class="gl gli">
    <!-- Lichtwolken aus den Porträts -->
    <div class="gli-bloom">
      <img v-for="(m, i) in bloom" :key="m.id" :src="m.photo" alt="" :class="`gli-bloom__${i}`" />
    </div>
    <div class="gli-wash" />

    <div class="gli-scroll">
      <header class="gli-head">
        <div>
          <p class="gl-eyebrow">Trappist</p>
          <h1 class="gl-h1">Inbox</h1>
        </div>
        <button type="button" class="gl-round gl-glass" aria-label="Suchen"><IconB name="search" :size="20" /></button>
      </header>

      <div class="gli-seg gl-glass">
        <button type="button" class="gli-seg__item gli-seg__item--on">
          <span class="gli-lens" />
          <span class="gli-seg__label">Anfragen<span class="gli-seg__n">2</span></span>
        </button>
        <button type="button" class="gli-seg__item"><span class="gli-seg__label">Gespräche</span></button>
      </div>

      <section class="gli-requests">
        <article v-for="r in requests" :key="r.memberId" class="gli-card gl-glass">
          <div class="gli-card__head">
            <AvatarB :member="byId(r.memberId)" :size="46" ring="#ffffff" :ring-width="2.5" />
            <div class="gli-card__who">
              <p class="gli-card__name">{{ byId(r.memberId).name }}</p>
              <p class="gli-card__meta">{{ byId(r.memberId).age }} · {{ byId(r.memberId).city }}</p>
            </div>
            <span class="gli-new">Neu</span>
          </div>
          <p class="gli-card__note">„{{ r.note }}“</p>
          <div class="gli-card__actions">
            <button type="button" class="gl-primary gli-accept">Annehmen</button>
            <button type="button" class="gli-decline gl-glass">Später</button>
          </div>
        </article>
      </section>

      <h2 class="gl-eyebrow gli-label">Gespräche</h2>
      <section class="gli-list gl-glass">
        <button v-for="(t, i) in shown" :key="t.memberId" type="button" class="gli-row" :class="{ 'gli-row--first': i === 0 }">
          <AvatarB :member="byId(t.memberId)" :size="44" ring="#ffffff" :ring-width="2" />
          <span class="gli-row__text">
            <span class="gli-row__top">
              <span class="gli-row__name">{{ byId(t.memberId).name }}</span>
              <span class="gli-row__time">{{ t.time }}</span>
            </span>
            <span class="gli-row__preview" :class="{ 'gli-row__preview--unread': t.unread }">{{ t.preview }}</span>
          </span>
          <span v-if="t.unread" class="gli-row__dot" />
        </button>
      </section>
    </div>

    <div class="gli-fade" />
    <GlasTabBar active="inbox" />
  </div>
</template>

<style scoped>
.gli {
  background: #eef1f3;
}

.gli-bloom {
  position: absolute;
  inset: 0;
  overflow: hidden;
}

.gli-bloom img {
  position: absolute;
  width: 300px;
  height: 300px;
  object-fit: cover;
  border-radius: 999px;
  filter: blur(62px) saturate(165%);
  opacity: 0.78;
}

.gli-bloom__0 {
  top: -110px;
  left: -90px;
}

.gli-bloom__1 {
  top: -60px;
  right: -120px;
}

.gli-bloom__2 {
  top: 300px;
  left: 150px;
  opacity: 0.4 !important;
}

.gli-wash {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgb(255 255 255 / 0.4) 0%, rgb(248 250 251 / 0.78) 42%, rgb(246 248 250 / 0.94) 100%);
}

.gli-scroll {
  position: absolute;
  inset: 0;
  padding: 58px 16px 110px;
  overflow: hidden;
}

.gli-fade {
  position: absolute;
  inset-inline: 0;
  bottom: 0;
  height: 118px;
  background: linear-gradient(180deg, rgb(246 248 250 / 0), rgb(246 248 250 / 0.92) 58%, rgb(246 248 250 / 0.98));
  pointer-events: none;
}

.gli-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  padding: 3px 4px 0;
}

.gl-h1 {
  margin: 2px 0 0;
  font-size: 32px;
}

/* ---------- Segmentkontrolle ---------- */

.gli-seg {
  margin-top: 13px;
  height: 46px;
  border-radius: 23px;
  display: flex;
  padding: 4px;
}

.gli-seg__item {
  position: relative;
  flex: 1;
  border: 0;
  background: none;
  border-radius: 19px;
  font-family: inherit;
  font-size: 14px;
  font-weight: 600;
  color: #6b7486;
  display: flex;
  align-items: center;
  justify-content: center;
}

.gli-seg__item--on {
  color: #141820;
}

.gli-seg__label {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

.gli-seg__n {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 19px;
  height: 19px;
  padding: 0 5px;
  border-radius: 999px;
  background: #d2502f;
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.gli-lens {
  position: absolute;
  inset: 0;
  border-radius: 19px;
  background: rgb(255 255 255 / 0.62);
  backdrop-filter: blur(4px) saturate(240%) brightness(1.16);
  -webkit-backdrop-filter: blur(4px) saturate(240%) brightness(1.16);
  box-shadow:
    inset 0 1.5px 0 rgb(255 255 255 / 0.95),
    inset 0 -1px 0 rgb(255 255 255 / 0.5),
    0 3px 10px rgb(18 26 40 / 0.14);
}

/* ---------- Anfragen ---------- */

.gli-requests {
  margin-top: 13px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.gli-card {
  border-radius: 26px;
  padding: 12px 13px;
}

.gli-card__head {
  display: flex;
  align-items: center;
  gap: 11px;
}

.gli-card__who {
  flex: 1;
  min-width: 0;
}

.gli-card__name {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  letter-spacing: -0.012em;
  color: #141820;
}

.gli-card__meta {
  margin: 1px 0 0;
  font-size: 12.5px;
  color: #5a6375;
  font-variant-numeric: tabular-nums;
}

.gli-new {
  align-self: flex-start;
  margin-top: 2px;
  padding: 3px 9px;
  border-radius: 999px;
  background: rgb(210 80 47 / 0.14);
  color: #9d3317;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.gli-card__note {
  margin: 9px 2px 0;
  font-size: 13.5px;
  line-height: 1.42;
  color: #39414f;
}

.gli-card__actions {
  margin-top: 11px;
  display: flex;
  gap: 9px;
}

.gli-accept {
  flex: 1;
  height: 44px;
  border-radius: 22px;
  font-size: 15px;
}

.gli-decline {
  width: 100px;
  height: 44px;
  border-radius: 22px;
  border: 0;
  font-family: inherit;
  font-size: 15px;
  font-weight: 600;
  color: #2c3442;
}

/* ---------- Gespräche ---------- */

.gli-label {
  margin: 15px 4px 7px;
}

.gli-list {
  border-radius: 26px;
  overflow: hidden;
  padding: 2px 0;
}

.gli-row {
  position: relative;
  width: 100%;
  border: 0;
  background: none;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 9px 14px;
  text-align: left;
  font-family: inherit;
}

.gli-row::before {
  content: '';
  position: absolute;
  left: 70px;
  right: 0;
  top: 0;
  height: 1px;
  background: rgb(20 24 32 / 0.09);
}

.gli-row--first::before {
  display: none;
}

.gli-row__text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.gli-row__top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.gli-row__name {
  font-size: 15px;
  font-weight: 600;
  color: #141820;
}

.gli-row__time {
  font-size: 11.5px;
  color: #6b7486;
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.gli-row__preview {
  font-size: 13.5px;
  color: #4e5768;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.gli-row__preview--unread {
  color: #141820;
  font-weight: 600;
}

.gli-row__dot {
  position: absolute;
  right: 14px;
  bottom: 14px;
  width: 9px;
  height: 9px;
  border-radius: 999px;
  background: #d2502f;
  box-shadow: 0 0 0 2px rgb(255 255 255 / 0.8);
}
</style>
