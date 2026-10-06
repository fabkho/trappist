<script setup lang="ts">
// Libellus' cover (`components/ui/Cover.vue`), ported for layout C: a book in its 2:3 shape at
// one of the token widths, the image never stretched, fading in once it is decoded, with a
// printed-book finish (a faint spine crease and a hairline edge). `glow` puts the lamp light
// behind it — a blurred copy of the image, or a pool in the cloth's colour until there is one.
// No image → Libellus' Placeholder cover: cloth-bound, title and author set in type, a thin
// inset rule; under `md` the cloth, the rule and the mark carry it alone.
//
// Bookretreats stores no cover with a book, so the image is looked up in the browser by title
// and author (`design-variants/b/kit/covers.ts`, dev only, as layout B does it).
import { fold, useCover } from '../../b/kit/covers'

const props = withDefaults(
  defineProps<{
    title: string
    author?: string | null
    size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
    glow?: boolean
    /** A series or film: its poster instead of a book cover. */
    kind?: 'book' | 'screen'
    /** The title is written right beside it: the cover adds nothing for assistive tech. */
    decorative?: boolean
  }>(),
  { author: null, size: 'sm', glow: false, kind: 'book', decorative: false },
)

const WIDTHS = {
  xs: 'w-(--size-cover-xs)',
  sm: 'w-(--size-cover-sm)',
  md: 'w-(--size-cover-md)',
  lg: 'w-(--size-cover-lg)',
  xl: 'w-(--size-cover-xl)',
} as const
const RADII = {
  xs: 'rounded-cover-sm',
  sm: 'rounded-cover-sm',
  md: 'rounded-cover',
  lg: 'rounded-cover',
  xl: 'rounded-cover-lg',
} as const

const src = useCover(
  () => ({ title: props.title, author: props.author }),
  () => props.kind,
)

const loaded = ref(false)
watch(src, () => (loaded.value = false))
const showImage = computed(() => Boolean(src.value))

function onLoad(event: Event) {
  const image = event.target as HTMLImageElement
  const shown = image.src
  const reveal = () => {
    if (src.value && image.src === shown) loaded.value = true
  }
  image.decode().then(reveal, reveal)
}

/** Which of the six cloths this title gets; the same title always gets the same one. */
const cloth = computed(() => {
  let hash = 0
  for (const char of fold(props.title)) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return `var(--color-cloth${(hash % 6) + 1})`
})

/** Under `md` the Placeholder is cloth, rule and mark only. */
const compact = computed(() => props.size === 'xs' || props.size === 'sm')
const titleTier = computed(() => (props.title.length <= 36 ? 'short' : props.title.length <= 70 ? 'medium' : 'long'))
const glowStyle = computed(() => ({
  '--pool-a': `color-mix(in srgb, ${cloth.value} 55%, white)`,
  '--pool-b': cloth.value,
}))
</script>

<template>
  <div class="relative aspect-2/3 shrink-0" :class="WIDTHS[size]">
    <template v-if="glow">
      <img v-if="showImage" :src="src!" alt="" class="halo" :class="!loaded && 'out'" aria-hidden="true" loading="lazy" />
      <span class="pool" :class="showImage && loaded && 'out'" :style="glowStyle" aria-hidden="true" />
    </template>

    <div class="sheet relative size-full overflow-hidden shadow-cover" :class="RADII[size]" data-cover>
      <img
        v-if="showImage"
        :src="src!"
        :alt="decorative ? '' : title"
        loading="lazy"
        decoding="async"
        class="block size-full object-cover transition-opacity duration-(--duration-standard) ease-standard"
        :class="loaded ? 'opacity-100' : 'opacity-0'"
        @load="onLoad"
      />
      <div
        v-else
        class="cloth"
        :class="compact && 'compact'"
        :style="{ background: cloth }"
        :role="decorative ? undefined : 'img'"
        :aria-label="decorative ? undefined : title"
        :aria-hidden="decorative || undefined"
      >
        <span class="rule" />
        <template v-if="compact">
          <span class="mark" />
        </template>
        <template v-else>
          <span class="cloth-title" :class="`tier-${titleTier}`">{{ title }}</span>
          <span class="mark" />
          <span v-if="author" class="cloth-author">{{ author }}</span>
        </template>
      </div>
      <span class="finish" aria-hidden="true" />
    </div>
  </div>
</template>

<style scoped>
/* Placeholder type scales with the cover: everything in container units. */
.sheet {
  container-type: inline-size;
  background-image: linear-gradient(160deg, var(--color-fill-strong), var(--color-fill));
}

.halo {
  position: absolute;
  inset: 8% -6% -10%;
  width: 112%;
  height: 102%;
  object-fit: cover;
  filter: blur(var(--blur-halo)) saturate(1.5);
  opacity: var(--opacity-halo);
  transform: translateZ(0);
  pointer-events: none;
  transition: opacity var(--duration-standard) var(--ease-standard);
}

.pool {
  position: absolute;
  inset: -12% -24%;
  background:
    radial-gradient(50% 46% at 50% 52%, color-mix(in srgb, var(--pool-a) 55%, transparent), transparent 72%),
    radial-gradient(40% 30% at 80% 20%, color-mix(in srgb, var(--pool-b) 30%, transparent), transparent 70%);
  filter: blur(calc(var(--blur-halo) / 2));
  opacity: var(--opacity-halo);
  pointer-events: none;
  transition: opacity var(--duration-standard) var(--ease-standard);
}

.halo.out,
.pool.out {
  opacity: 0;
}

/* Spine crease and a hairline edge, the same in both rooms. */
.finish {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: linear-gradient(90deg, rgb(0 0 0 / 0.22) 0, rgb(255 255 255 / 0.1) 1.6%, rgb(0 0 0 / 0.06) 3.5%, transparent 7%);
  box-shadow: inset 0 0 0 var(--stroke-hairline) rgb(255 255 255 / 0.12);
  pointer-events: none;
}

.cloth {
  position: relative;
  display: flex;
  height: 100%;
  flex-direction: column;
  align-items: center;
  overflow: hidden;
  padding: max(5px, 10cqi) max(5px, 9cqi);
  text-align: center;
  color: var(--color-cloth-ink);
}

.cloth.compact {
  justify-content: center;
}

.compact .mark {
  margin: 0;
}

.rule {
  position: absolute;
  inset: max(3px, 5cqi);
  border: var(--stroke-hairline) solid color-mix(in srgb, var(--color-cloth-ink) 35%, transparent);
  border-radius: 1px;
}

.cloth-title {
  display: -webkit-box;
  overflow: hidden;
  min-width: 0;
  max-width: 100%;
  margin-top: 18%;
  font-family: var(--font-serif);
  font-size: max(5px, 12.5cqi);
  font-weight: var(--font-weight-medium);
  line-height: 1.12;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 4;
}

.tier-medium {
  font-size: max(5px, 10.5cqi);
  -webkit-line-clamp: 6;
}

.tier-long {
  font-size: max(5px, 8.5cqi);
  -webkit-line-clamp: 8;
}

.mark {
  width: max(6px, 14cqi);
  height: var(--stroke-hairline);
  flex-shrink: 0;
  margin: 9% 0;
  background: color-mix(in srgb, var(--color-cloth-ink) 55%, transparent);
}

.cloth-author {
  display: -webkit-box;
  max-width: 100%;
  flex-shrink: 0;
  overflow: hidden;
  font-size: max(3.5px, 6.8cqi);
  font-weight: var(--font-weight-medium);
  line-height: 1.2;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  opacity: 0.78;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}
</style>
