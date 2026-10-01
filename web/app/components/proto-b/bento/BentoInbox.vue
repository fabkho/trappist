<script setup lang="ts">
import AvatarB from '../AvatarB.vue'
import IconB from '../IconB.vue'
import { requests, threads } from '~/components/proto/data'
import { byId } from '../shared'
import BentoTabBar from './BentoTabBar.vue'
import { tintOf } from './tints'
import './bento.css'

/**
 * Inbox als Widget-Stapel: oben die Übersicht, dann die Anfragen als eine
 * Kachel mit gestapelten Gesichtern, darunter jedes Gespräch als eigene
 * kompakte Kachel in der Farbe der Leserin.
 */
const unread = threads.filter((t) => t.unread)
const shown = threads.slice(0, 4)
const requestMembers = requests.map((r) => byId(r.memberId))
const first = requests[0]!
</script>

<template>
  <div class="bn bni">
    <div class="bni-scroll">
      <header class="bni-head">
        <div>
          <p class="bn-label bni-head__day">Donnerstag</p>
          <h1 class="bn-h1 bni-head__title">Inbox</h1>
        </div>
        <button type="button" class="bn-round bni-head__btn" aria-label="Suchen"><IconB name="search" :size="20" /></button>
      </header>

      <!-- Übersicht -->
      <div class="bni-summary bn-tile bn-press">
        <span class="bn-num bni-summary__n">{{ unread.length }}</span>
        <span class="bni-summary__text">
          <span class="bni-summary__title">ungelesene Nachricht</span>
          <span class="bni-summary__sub">zuletzt von Mia, 10:42</span>
        </span>
        <span class="bni-summary__faces">
          <AvatarB
            v-for="(t, i) in unread"
            :key="t.memberId"
            :member="byId(t.memberId)"
            :size="30"
            :radius="11"
            ring="#ffffff"
            :ring-width="2"
            :style="{ marginLeft: i === 0 ? '0' : '-10px' }"
          />
        </span>
      </div>

      <!-- Anfragen -->
      <section class="bni-req" :style="{ background: tintOf(requestMembers[0]!).bg }">
        <div class="bni-req__head">
          <span class="bni-req__faces">
            <AvatarB
              v-for="(m, i) in requestMembers"
              :key="m.id"
              :member="m"
              :size="40"
              :radius="14"
              ring="#ffffff"
              :ring-width="2.5"
              :style="{ marginLeft: i === 0 ? '0' : '-14px', zIndex: requestMembers.length - i }"
            />
          </span>
          <span class="bni-req__text">
            <span class="bni-req__title" :style="{ color: tintOf(requestMembers[0]!).ink }">
              2 neue Anfragen
            </span>
            <span class="bni-req__sub" :style="{ color: tintOf(requestMembers[0]!).ink }">
              Clara Behrens und Elena Wagner
            </span>
          </span>
          <span class="bni-req__badge" :style="{ background: tintOf(requestMembers[0]!).dot }">2</span>
        </div>

        <div class="bni-req__note">
          <p>{{ first.note }}</p>
          <span class="bni-req__from">Clara Behrens · 34 · Leipzig</span>
        </div>

        <div class="bni-req__actions">
          <button type="button" class="bn-btn bni-accept">Annehmen</button>
          <button type="button" class="bni-later">Später</button>
        </div>
      </section>

      <!-- Gespräche -->
      <div class="bni-section">
        <span class="bn-label">Gespräche</span>
        <span class="bni-section__count">5</span>
      </div>

      <div class="bni-threads">
        <button v-for="t in shown" :key="t.memberId" type="button" class="bni-thread bn-tile bn-press">
          <AvatarB :member="byId(t.memberId)" :size="44" :radius="15" ring="#ffffff" :ring-width="2" />
          <span class="bni-thread__text">
            <span class="bni-thread__top">
              <span class="bni-thread__name">{{ byId(t.memberId).name }}</span>
              <span class="bni-thread__time">{{ t.time }}</span>
            </span>
            <span class="bni-thread__preview" :class="{ 'bni-thread__preview--unread': t.unread }">{{ t.preview }}</span>
          </span>
          <span v-if="t.unread" class="bni-thread__dot" />
        </button>
      </div>
    </div>

    <div class="bni-fade" />
    <BentoTabBar active="inbox" />
  </div>
</template>

<style scoped>
.bni {
  background: #edeae4;
}

.bni-scroll {
  position: absolute;
  inset: 0;
  padding: 56px 14px 112px;
  overflow: hidden;
}

.bni-fade {
  position: absolute;
  inset-inline: 0;
  bottom: 0;
  height: 108px;
  background: linear-gradient(180deg, rgb(237 234 228 / 0), rgb(237 234 228 / 0.92) 52%, rgb(237 234 228 / 1));
  pointer-events: none;
}

.bni-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  padding: 0 4px 0 6px;
}

.bni-head__day {
  margin-bottom: 2px;
}

.bni-head__title {
  font-size: 32px;
}

.bni-head__btn {
  width: 42px;
  height: 42px;
  border-radius: 16px;
}

/* ---------- Übersicht ---------- */

.bni-summary {
  margin-top: 14px;
  border-radius: 24px;
  padding: 13px 14px;
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
}

.bni-summary__n {
  font-size: 34px;
  color: #221f1b;
}

.bni-summary__text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.bni-summary__title {
  font-size: 14px;
  font-weight: 600;
  letter-spacing: -0.015em;
  color: #221f1b;
}

.bni-summary__sub {
  font-size: 11.5px;
  color: #6f6962;
}

.bni-summary__faces {
  display: flex;
}

/* ---------- Anfragen ---------- */

.bni-req {
  margin-top: 10px;
  border-radius: 28px;
  padding: 14px;
  box-shadow:
    inset 0 0 0 1px rgb(34 31 27 / 0.04),
    0 12px 28px rgb(34 31 27 / 0.08);
}

.bni-req__head {
  display: flex;
  align-items: center;
  gap: 12px;
}

.bni-req__faces {
  display: flex;
  flex-shrink: 0;
}

.bni-req__text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.bni-req__title {
  font-size: 15.5px;
  font-weight: 600;
  letter-spacing: -0.02em;
}

.bni-req__sub {
  font-size: 11.5px;
  font-weight: 500;
  opacity: 0.78;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.bni-req__badge {
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  border-radius: 9px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 12px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.bni-req__note {
  margin-top: 12px;
  border-radius: 18px;
  background: rgb(255 255 255 / 0.72);
  padding: 11px 13px 10px;
}

.bni-req__note p {
  margin: 0;
  font-family: 'Fraunces', Georgia, serif;
  font-style: italic;
  font-size: 14.5px;
  line-height: 1.32;
  color: #221f1b;
}

.bni-req__from {
  display: block;
  margin-top: 6px;
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #6f6962;
}

.bni-req__actions {
  margin-top: 11px;
  display: flex;
  gap: 9px;
}

.bni-accept {
  flex: 1;
  height: 46px;
  border-radius: 17px;
  font-size: 14.5px;
}

.bni-later {
  width: 104px;
  height: 46px;
  border: 0;
  border-radius: 17px;
  background: rgb(255 255 255 / 0.8);
  font-family: inherit;
  font-size: 14.5px;
  font-weight: 600;
  color: #55504a;
  transition: transform 0.16s cubic-bezier(0.2, 0.9, 0.3, 1);
}

.bni-later:active {
  transform: scale(0.97);
}

/* ---------- Gespräche ---------- */

.bni-section {
  margin: 18px 6px 9px;
  display: flex;
  align-items: center;
  gap: 8px;
}

.bni-section__count {
  font-size: 10.5px;
  font-weight: 700;
  color: #8c857c;
  font-variant-numeric: tabular-nums;
}

.bni-threads {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.bni-thread {
  border-radius: 22px;
  padding: 10px 12px;
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
}

.bni-thread__text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.bni-thread__top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.bni-thread__name {
  font-size: 14.5px;
  font-weight: 600;
  letter-spacing: -0.015em;
  color: #221f1b;
}

.bni-thread__time {
  flex-shrink: 0;
  font-size: 10.5px;
  font-weight: 500;
  color: #6f6962;
  font-variant-numeric: tabular-nums;
}

.bni-thread__preview {
  font-size: 12.5px;
  color: #55504a;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.bni-thread__preview--unread {
  font-weight: 600;
  color: #221f1b;
}

.bni-thread__dot {
  position: absolute;
  right: 13px;
  bottom: 13px;
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: #c2693c;
}
</style>
