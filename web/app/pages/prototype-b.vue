<script setup lang="ts">
import BentoInbox from '~/components/proto-b/bento/BentoInbox.vue'
import BentoMap from '~/components/proto-b/bento/BentoMap.vue'
import BentoSheet from '~/components/proto-b/bento/BentoSheet.vue'
import FrameB from '~/components/proto-b/FrameB.vue'
import GlasInbox from '~/components/proto-b/glas/GlasInbox.vue'
import GlasMap from '~/components/proto-b/glas/GlasMap.vue'
import GlasSheet from '~/components/proto-b/glas/GlasSheet.vue'
import MagazinInbox from '~/components/proto-b/magazin/MagazinInbox.vue'
import MagazinMap from '~/components/proto-b/magazin/MagazinMap.vue'
import MagazinSheet from '~/components/proto-b/magazin/MagazinSheet.vue'

/**
 * Designprobe B — nur im Dev-Server. Je Richtung eine `section.pbp-row` mit
 * Kopf (Nummer, Titel, Idee) und drei Frames: Karte, Profil-Sheet, Inbox.
 * Gemeinsamer Rahmen: die schwebende iOS-26-Formensprache; darin läuft jede
 * Richtung so weit wie möglich auseinander. Weitere Richtungen werden als
 * zusätzliche `section.pbp-row` neben Glas gehängt.
 */
useHead({ title: 'Trappist — Designrichtungen B' })
</script>

<template>
  <div class="pbp">
    <header class="pbp-head">
      <span class="pbp-head__mark">Trappist</span>
      <span class="pbp-head__title">Designrichtungen B</span>
      <span class="pbp-head__note">Karte · Profil-Sheet · Inbox, je Richtung</span>
    </header>

    <section class="pbp-row">
      <div class="pbp-row__head">
        <span class="pbp-row__n">01</span>
        <h2 class="pbp-row__title">Glas</h2>
        <p class="pbp-row__idea">
          Die Karte ist die Fläche, die Gesichter sind groß — alle Bedienelemente schweben als Liquid Glass darüber,
          die aktive Lupe im Tab-Balken inklusive.
        </p>
      </div>
      <div class="pbp-frames">
        <FrameB label="Karte" caption="voller Anschnitt"><GlasMap /></FrameB>
        <FrameB label="Profil-Sheet" caption="Kopf aus klarem Glas"><GlasSheet /></FrameB>
        <FrameB label="Inbox" caption="Farbe aus den Fotos"><GlasInbox /></FrameB>
      </div>
    </section>

    <section class="pbp-row">
      <div class="pbp-row__head">
        <span class="pbp-row__n">02</span>
        <h2 class="pbp-row__title">Magazin</h2>
        <p class="pbp-row__idea">
          Die Typografie führt: Namen stehen wie Schlagzeilen, die Top 3 wie ein Inhaltsverzeichnis, und die Karte
          besteht nur aus Linie, Papier und Schrift.
        </p>
      </div>
      <div class="pbp-frames">
        <FrameB label="Karte" caption="Titelkopf über Papier"><MagazinMap /></FrameB>
        <FrameB label="Profil-Sheet" caption="Porträt als Aufmacher"><MagazinSheet /></FrameB>
        <FrameB label="Inbox" caption="Register statt Liste"><MagazinInbox /></FrameB>
      </div>
    </section>

    <section class="pbp-row">
      <div class="pbp-row__head">
        <span class="pbp-row__n">03</span>
        <h2 class="pbp-row__title">Bento</h2>
        <p class="pbp-row__idea">
          Alles ist eine Kachel: Das Profil wird zum Raster aus Widgets in der Farbe der Leserin, die Karte zur großen
          Kachel, über der die kleinen schweben.
        </p>
      </div>
      <div class="pbp-frames">
        <FrameB label="Karte" caption="Widgets über der Karte"><BentoMap /></FrameB>
        <FrameB label="Profil-Sheet" caption="Raster in ihrer Farbe"><BentoSheet /></FrameB>
        <FrameB label="Inbox" caption="Stapel aus Kacheln"><BentoInbox /></FrameB>
      </div>
    </section>
  </div>
</template>

<style scoped>
.pbp {
  min-height: 100dvh;
  background:
    radial-gradient(1200px 700px at 12% -5%, #26282f 0%, rgb(38 40 47 / 0) 60%),
    #121317;
  font-family: 'Manrope', ui-sans-serif, system-ui, sans-serif;
  color: #fff;
  padding-bottom: 72px;
}

.pbp-head {
  position: sticky;
  top: 0;
  z-index: 50;
  display: flex;
  align-items: baseline;
  gap: 14px;
  padding: 16px 28px;
  background: rgb(18 19 23 / 0.82);
  backdrop-filter: blur(14px);
  border-bottom: 1px solid rgb(255 255 255 / 0.08);
}

.pbp-head__mark {
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  color: rgb(255 255 255 / 0.55);
}

.pbp-head__title {
  font-size: 15px;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.pbp-head__note {
  font-size: 12px;
  color: rgb(255 255 255 / 0.4);
}

.pbp-row {
  padding: 44px 0 10px;
  border-bottom: 1px solid rgb(255 255 255 / 0.07);
}

.pbp-row__head {
  display: grid;
  grid-template-columns: auto auto 1fr;
  align-items: baseline;
  gap: 16px;
  padding: 0 28px 22px;
  max-width: 1340px;
}

.pbp-row__n {
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: rgb(255 255 255 / 0.3);
  font-variant-numeric: tabular-nums;
}

.pbp-row__title {
  margin: 0;
  font-size: 30px;
  font-weight: 700;
  letter-spacing: -0.03em;
}

.pbp-row__idea {
  margin: 0;
  max-width: 62ch;
  font-size: 14px;
  line-height: 1.5;
  color: rgb(255 255 255 / 0.55);
}

.pbp-frames {
  display: flex;
  gap: 26px;
  padding: 0 28px 34px;
  overflow-x: auto;
}
</style>
