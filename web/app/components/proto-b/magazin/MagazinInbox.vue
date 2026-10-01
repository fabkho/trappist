<script setup lang="ts">
import AvatarB from '../AvatarB.vue'
import IconB from '../IconB.vue'
import { requests, threads } from '~/components/proto/data'
import { byId } from '../shared'
import MagazinTabBar from './MagazinTabBar.vue'
import './magazin.css'

/**
 * Inbox als Register: der Aufmacher sind die Anfragen, darunter stehen die
 * Gespräche wie Einträge in einem Inhaltsverzeichnis — Name groß, Vorschau als
 * Unterzeile, Zeit in der Marginalspalte.
 */
const featured = requests[0]!
const second = requests[1]!
const shown = threads.slice(0, 3)
</script>

<template>
  <div class="mg mgi">
    <div class="mgi-grain mg-grain" />

    <div class="mgi-scroll">
      <!-- Titelkopf -->
      <header class="mgi-head">
        <div class="mgi-head__top">
          <span class="mg-kicker">Trappist</span>
          <span class="mg-kicker">Donnerstag, 23. Oktober</span>
        </div>
        <div class="mg-rule mg-rule--double mgi-head__rule" />
        <div class="mgi-head__row">
          <h1 class="mg-head mgi-title">Inbox</h1>
          <button type="button" class="mg-round mgi-search mg-float" aria-label="Suchen">
            <IconB name="search" :size="19" />
          </button>
        </div>
        <p class="mg-stand mgi-stand">Zwei Leserinnen möchten dich kennenlernen.</p>
      </header>

      <!-- Aufmacher: die Anfragen -->
      <section class="mgi-feature">
        <div class="mgi-feature__tag">
          <span class="mg-kicker mg-kicker--accent">Neue Anfrage</span>
          <span class="mgi-feature__rule" />
        </div>

        <div class="mgi-feature__head">
          <AvatarB :member="byId(featured.memberId)" :size="56" ring="#FFFDF8" :ring-width="2" />
          <div class="mgi-feature__who">
            <h2 class="mg-head mgi-feature__name">{{ byId(featured.memberId).name }}</h2>
            <span class="mg-meta">{{ byId(featured.memberId).age }} · {{ byId(featured.memberId).city }}</span>
          </div>
        </div>

        <blockquote class="mgi-feature__note">
          <span class="mgi-feature__mark">„</span>{{ featured.note }}
        </blockquote>

        <div class="mgi-feature__actions">
          <button type="button" class="mg-btn mgi-accept">Annehmen</button>
          <button type="button" class="mg-btn mg-btn--ghost mgi-later">Später</button>
        </div>

        <div class="mg-rule mgi-feature__split" />

        <button type="button" class="mgi-second">
          <AvatarB :member="byId(second.memberId)" :size="36" ring="#FFFDF8" :ring-width="2" />
          <span class="mgi-second__text">
            <span class="mgi-second__name">{{ byId(second.memberId).name }}</span>
            <span class="mgi-second__note">{{ second.note }}</span>
          </span>
          <IconB name="chevronRight" :size="17" />
        </button>
      </section>

      <!-- Register der Gespräche -->
      <div class="mg-section mgi-section">
        <span class="mg-kicker">Gespräche</span>
        <span class="mg-section__line" />
        <span class="mg-meta">05</span>
      </div>

      <ul class="mgi-index">
        <li v-for="t in shown" :key="t.memberId">
          <button type="button" class="mgi-entry">
            <AvatarB :member="byId(t.memberId)" :size="40" ring="#1A1613" :ring-width="1" />
            <span class="mgi-entry__text">
              <span class="mgi-entry__top">
                <span v-if="t.unread" class="mgi-entry__mark" />
                <span class="mgi-entry__name">{{ byId(t.memberId).name }}</span>
              </span>
              <span class="mgi-entry__preview" :class="{ 'mgi-entry__preview--unread': t.unread }">{{ t.preview }}</span>
            </span>
            <span class="mg-meta mgi-entry__time">{{ t.time }}</span>
          </button>
        </li>
      </ul>
    </div>

    <div class="mgi-fade" />
    <MagazinTabBar active="inbox" />
  </div>
</template>

<style scoped>
.mgi {
  background: #f6f2ea;
}

.mgi-grain {
  position: absolute;
  inset: 0;
}

.mgi-scroll {
  position: absolute;
  inset: 0;
  padding: 56px 20px 112px;
  overflow: hidden;
}

.mgi-fade {
  position: absolute;
  inset-inline: 0;
  bottom: 0;
  height: 112px;
  background: linear-gradient(180deg, rgb(246 242 234 / 0), rgb(246 242 234 / 0.94) 55%, rgb(246 242 234 / 1));
  pointer-events: none;
}

/* ---------- Titelkopf ---------- */

.mgi-head__top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}

.mgi-head__rule {
  margin: 9px 0 8px;
}

.mgi-head__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.mgi-title {
  font-size: 58px;
  letter-spacing: -0.025em;
  margin-left: -2px;
}

.mgi-search {
  border-radius: 22px;
}

.mgi-stand {
  margin-top: 6px;
  font-size: 14.5px;
  max-width: 30ch;
}

/* ---------- Aufmacher ---------- */

.mgi-feature {
  margin-top: 18px;
  padding: 14px 16px 16px;
  border-radius: 24px;
  background: #fffdf8;
  box-shadow:
    inset 0 0 0 1px rgb(26 22 19 / 0.07),
    0 10px 28px rgb(44 33 22 / 0.08);
}

.mgi-feature__tag {
  display: flex;
  align-items: center;
  gap: 10px;
}

.mgi-feature__rule {
  flex: 1;
  height: 1px;
  background: rgb(165 50 28 / 0.3);
}

.mgi-feature__head {
  margin-top: 12px;
  display: flex;
  align-items: center;
  gap: 13px;
}

.mgi-feature__who {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.mgi-feature__name {
  font-size: 30px;
  line-height: 1;
}

.mgi-feature__note {
  position: relative;
  margin: 12px 0 0;
  padding-left: 18px;
  font-family: 'Instrument Serif', Georgia, serif;
  font-style: italic;
  font-size: 19px;
  line-height: 1.3;
  color: #1a1613;
}

.mgi-feature__mark {
  position: absolute;
  left: -3px;
  top: 0;
  font-size: 32px;
  line-height: 0.9;
  font-style: normal;
  color: #a5321c;
}

.mgi-feature__actions {
  margin-top: 15px;
  display: flex;
  gap: 9px;
}

.mgi-accept {
  flex: 1;
  height: 46px;
  border-radius: 23px;
}

.mgi-later {
  width: 108px;
  height: 46px;
  border-radius: 23px;
}

.mgi-feature__split {
  margin: 14px 0 4px;
}

.mgi-second {
  width: 100%;
  border: 0;
  background: none;
  padding: 8px 0 2px;
  display: flex;
  align-items: center;
  gap: 12px;
  text-align: left;
  color: #736a60;
}

.mgi-second__text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.mgi-second__name {
  font-family: 'Instrument Serif', Georgia, serif;
  font-size: 19px;
  color: #1a1613;
}

.mgi-second__note {
  font-family: 'Source Serif 4', Georgia, serif;
  font-size: 13px;
  color: #4a433c;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* ---------- Register ---------- */

.mgi-section {
  margin: 22px 0 2px;
}

.mgi-index {
  margin: 0;
  padding: 0;
  list-style: none;
}

.mgi-index li + li {
  border-top: 1px solid rgb(26 22 19 / 0.12);
}

.mgi-entry {
  width: 100%;
  min-height: 56px;
  border: 0;
  background: none;
  padding: 11px 0;
  display: flex;
  align-items: center;
  gap: 13px;
  text-align: left;
}

.mgi-entry__text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.mgi-entry__top {
  display: flex;
  align-items: center;
  gap: 7px;
}

.mgi-entry__mark {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: #a5321c;
  flex-shrink: 0;
}

.mgi-entry__name {
  font-family: 'Instrument Serif', Georgia, serif;
  font-size: 23px;
  line-height: 1.05;
  color: #1a1613;
}

.mgi-entry__preview {
  font-family: 'Source Serif 4', Georgia, serif;
  font-size: 13.5px;
  color: #4a433c;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.mgi-entry__preview--unread {
  font-weight: 600;
  color: #1a1613;
}

.mgi-entry__time {
  flex-shrink: 0;
  align-self: flex-start;
  padding-top: 5px;
}
</style>
