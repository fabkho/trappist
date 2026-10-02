<script setup lang="ts">
import { computed } from 'vue'
import Icon from '~/components/proto/Icon.vue'
import type { Member } from '~/components/proto/data'
import { useVariantClasses } from '../../variants'
import Avatar from '../../kit/Avatar.vue'
import Button from '../../kit/Button.vue'
import Callout from '../../kit/Callout.vue'
import Chip from '../../kit/Chip.vue'
import Overline from '../../kit/Overline.vue'
import Sheet from '../../kit/Sheet.vue'
import SparkleItem from '../../kit/SparkleItem.vue'
import SparkleList from '../../kit/SparkleList.vue'
import Tile from '../../kit/Tile.vue'
import ProfileBody from '../profil/ProfileBody.vue'
import MapCanvas from './MapCanvas.vue'
import MapMarkers from './MapMarkers.vue'

/**
 * Tapping a face opens the profile over the dimmed map (SPEC.md §4.3,
 * docs/DESIGN.md §6) — here at the large detent, so everything from the
 * weekends to "Über mich" stands on one screen.
 *
 * Since the decision (README §0) V4 draws **the same body as "Mein Profil"** here:
 * the Bento tiles of `screens/profil/ProfileBody.vue`. So the white tiles read on
 * the sheet, the sheet carries a screen's surface instead of the white card tone
 * (`<Sheet surface="base">`). V1–V3 keep their sections; `layout="offen"` shows
 * the documented alternative A.
 *
 * The action at the bottom is the **pinned area of the sheet**, not a card:
 * `connect` draws it in one of the four states of docs/DESIGN.md §6, and the
 * `action` slot replaces it entirely where a screen needs something else.
 *
 * No bow above the name, not even in Briefpapier: the flyer's mark belongs to
 * your own moments (sign-in, the end of the wizard), and the sheet needs every
 * pixel for the five sections.
 */
const props = withDefaults(
  defineProps<{
    member: Member
    /**
     * verbinden — noch nicht verbunden · angefragt — Anfrage gesendet
     * · eingehend — sie hat dich angefragt · verbunden — ihr schreibt euch.
     */
    connect?: 'verbinden' | 'angefragt' | 'eingehend' | 'verbunden'
    /**
     * Which body stands in the sheet. `auto` is the decision: V4 draws the tiles
     * of "Mein Profil", V1–V3 stay with their sections. `kacheln` and `offen`
     * force one build — `offen` is the documented alternative A.
     */
    layout?: 'auto' | 'kacheln' | 'offen'
  }>(),
  { connect: 'verbinden', layout: 'auto' },
)

const { heading, motifs, prose, variant } = useVariantClasses()
const nope = computed(() => props.member.nope.split(', '))

/**
 * `abschnitte` is the build of V1–V3, `kacheln` the chosen one, `offen` the
 * documented alternative. Both new bodies come out of `ProfileBody.vue`, so the
 * sheet draws exactly what "Mein Profil" draws.
 */
const mode = computed<'abschnitte' | 'kacheln' | 'offen'>(() => {
  if (props.layout !== 'auto') return props.layout
  return variant.value.key === 'v4' ? 'kacheln' : 'abschnitte'
})
</script>

<template>
  <div class="relative h-full overflow-hidden bg-surface">
    <MapCanvas />
    <MapMarkers />

    <Sheet :surface="mode === 'kacheln' ? 'base' : 'lowest'">
      <div class="flex h-[742px] flex-col">
        <!-- V1–V3: der mittige Kopf über den Abschnitten. -->
        <header
          v-if="mode === 'abschnitte'"
          class="relative flex flex-col items-center px-[20px] text-center"
        >
          <button
            type="button"
            class="absolute top-0 right-[12px] flex size-11 items-center justify-center text-ink-muted"
            aria-label="Mehr"
          >
            <Icon name="more" :size="22" />
          </button>

          <Avatar :member="member" size="xl" />
          <h2 class="mt-sm text-title font-medium text-ink" :class="heading">{{ member.short }}</h2>
          <p class="mt-[2px] text-label tabular-nums text-ink-muted">
            {{ member.age }} · {{ member.city }}
          </p>
        </header>

        <!-- Der Körper: in V4 derselbe wie in "Mein Profil", sonst die Abschnitte. -->
        <div class="flex-1 overflow-y-auto px-[20px] pt-sm pb-sm">
          <template v-if="mode !== 'abschnitte'">
            <!-- Kacheln: die Kopfkachel von "Mein Profil"; das ⋯ steht, wo dort "Bearbeiten" steht. -->
            <Tile
              v-if="mode === 'kacheln'"
              flush
              class="mb-sm flex items-center gap-md px-[14px] py-[14px]"
            >
              <Avatar :member="member" :size="56" />
              <div class="min-w-0 flex-1">
                <h2 class="truncate text-heading font-semibold text-ink" :class="heading">
                  {{ member.short }}
                </h2>
                <p class="mt-[1px] text-caption tabular-nums text-ink-muted">
                  {{ member.age }} · {{ member.city }}
                </p>
              </div>
              <button
                type="button"
                class="-mr-[6px] flex size-[36px] shrink-0 items-center justify-center text-ink-muted"
                aria-label="Mehr"
              >
                <Icon name="more" :size="22" />
              </button>
            </Tile>

            <!-- A Offen: derselbe Kopf ohne Kachel, frei auf der Fläche. -->
            <header v-else class="flex items-center gap-md pb-[10px]">
              <Avatar :member="member" size="lg" />
              <div class="min-w-0 flex-1">
                <h2 class="truncate text-title font-medium text-ink" :class="heading">
                  {{ member.short }}
                </h2>
                <p class="mt-[1px] text-label tabular-nums text-ink-muted">
                  {{ member.age }} · {{ member.city }}
                </p>
              </div>
              <button
                type="button"
                class="-mr-[8px] flex size-11 shrink-0 items-center justify-center text-ink-muted"
                aria-label="Mehr"
              >
                <Icon name="more" :size="22" />
              </button>
            </header>

            <ProfileBody :member="member" :layout="mode" />
          </template>

          <template v-else>
            <section>
              <Overline>Wochenenden</Overline>
              <div v-if="!motifs.sparkle" class="mt-sm flex flex-wrap gap-sm">
                <Chip v-for="weekend in member.weekends" :key="weekend">{{ weekend }}</Chip>
              </div>
              <SparkleList v-else class="mt-sm">
                <SparkleItem v-for="weekend in member.weekends" :key="weekend">{{ weekend }}</SparkleItem>
              </SparkleList>
            </section>

            <section class="mt-[14px]">
              <Overline>Lieblingsgenre</Overline>
              <p class="mt-sm text-body text-ink" :class="prose">{{ member.genre }}</p>
            </section>

            <section class="mt-[14px]">
              <Overline>Top 3</Overline>
              <SparkleList class="mt-sm">
                <SparkleItem v-for="(book, index) in member.top3" :key="book.title" :index="index + 1">
                  <span class="text-ink">{{ book.title }}</span>
                  <span class="text-ink-muted"> — {{ book.author }}</span>
                </SparkleItem>
              </SparkleList>
            </section>

            <section class="mt-[14px]">
              <Overline>Nicht meins</Overline>
              <p v-if="!motifs.sparkle" class="mt-sm text-body text-ink-muted" :class="prose">
                {{ member.nope }}
              </p>
              <SparkleList v-else class="mt-sm">
                <SparkleItem v-for="item in nope" :key="item">{{ item }}</SparkleItem>
              </SparkleList>
            </section>

            <section class="mt-[14px]">
              <Overline>Über mich</Overline>
              <Callout emphasis class="mt-sm block">{{ member.about }}</Callout>
            </section>
          </template>
        </div>

        <footer class="border-t-[0.5px] border-outline/50 px-[20px] pt-md pb-[30px]">
          <slot name="action">
            <!-- Noch nicht verbunden -->
            <Button v-if="connect === 'verbinden'" tone="primary">
              <span class="inline-flex items-center gap-sm"
                ><Icon name="heart" :size="18" />Verbinden</span
              >
            </Button>

            <!-- Anfrage gesendet: noch einmal tippen nimmt sie zurück -->
            <template v-else-if="connect === 'angefragt'">
              <Button tone="secondary">Angefragt</Button>
              <p class="mt-sm text-center text-caption text-ink-faint" :class="prose">
                Noch einmal tippen, um die Anfrage zurückzuziehen.
              </p>
            </template>

            <!-- Sie hat dich angefragt: Annehmen und Ablehnen nebeneinander -->
            <div v-else-if="connect === 'eingehend'" class="flex items-center gap-sm">
              <Button tone="primary" :block="false" class="flex-1">Annehmen</Button>
              <Button tone="tertiary" :block="false" class="w-[116px]">Ablehnen</Button>
            </div>

            <!-- Verbunden -->
            <Button v-else tone="primary">Nachricht</Button>
          </slot>
        </footer>
      </div>
    </Sheet>

    <slot name="overlay" />
  </div>
</template>
