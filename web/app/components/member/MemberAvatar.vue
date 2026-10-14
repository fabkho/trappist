<script setup lang="ts">
import { initialsAvatar } from '~/data/initialsAvatar'
import { faceToDraw, rememberMissingFace } from '~/data/avatarFace'

// A member's face in layout C: the layer's UiAvatar (Libellus' ring with the
// initials in mono, or her photo over them), fed from a member instead of from
// ready-made initials. The initials are the data layer's rule
// (`initialsAvatar`: first and last initial), so every screen and a native port
// write the same two letters.
//
// A member who deleted her account (#21) has no id any more (`memberId: null`):
// a neutral face, the outline of a person in place of her initials, no photo.
//
// Drawing only, like UiAvatar: the button or link around it is the 44 px target
// and carries the label ("Ida Brandt, Profil öffnen").
//
// `solid` lays the quiet fill on the room colour, so a face without a photo is
// opaque where it overlaps a cover or another face (the owner: avatars without a
// photo sit on a solid fill).
const props = withDefaults(
  defineProps<{
    /** Her id; null for a member who deleted her account. */
    memberId: string | null
    name?: string | null
    photo?: string | null
    /** xs 30 · sm 32 · md 40 · lg `coverSm` · xl 72 (UiAvatar's sizes). */
    size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
    solid?: boolean
  }>(),
  { name: null, photo: null, size: 'sm', solid: false },
)

const initials = computed(() => (props.memberId ? initialsAvatar(props.name).initials : ''))

/** The person outline fills a little over half the circle, as the initials do. */
const ICON = { xs: 14, sm: 15, md: 18, lg: 22, xl: 32 } as const

/**
 * The face to draw: the small rendition of her photo (`avatarFace.ts`), 25 kB
 * instead of the stored 350 kB, with the stored one as the fallback for photos
 * that have no face yet. Null when this is not a stored avatar URL at all (a
 * member who deleted her account has none either).
 */
const face = computed(() => faceToDraw(props.photo))

/**
 * The face was refused (a photo from before faces, whose owner has not opened the app since): the stored photo is
 * drawn instead (UiAvatar does that), and the session remembers it, so the next avatar of hers to mount goes
 * straight to the photo — one failed request per face per session instead of one per mount. (`face` is not
 * recomputed here: the avatar on screen keeps what it shows.) Not while the device is offline: the face failed
 * for lack of a network, not for lack of a face, and must be asked for again.
 */
function onFallback() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return
  rememberMissingFace(face.value)
}
</script>

<template>
  <span class="relative inline-flex shrink-0 rounded-pill" aria-hidden="true">
    <UiAvatar :initials="initials" :photo="memberId ? (face ?? photo) : null" :fallback="memberId && face ? photo : null" :size="size" :solid="solid" @fallback="onFallback" />
    <span
      v-if="!memberId"
      class="absolute inset-0 flex items-center justify-center text-ink-faint"
      data-testid="avatar.departed"
    >
      <UiIcon name="person" :size="ICON[size]" />
    </span>
  </span>
</template>
