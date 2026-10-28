<script setup lang="ts">
import { computed } from 'vue'
import { initialsAvatar } from '~/data/initialsAvatar'

// What stands in a group's face slot (docs/plans/groups.md, § UI): the group's own picture; or, for a call's group, its
// book's cover (the book's shape tells it apart from a person); or, for a group made by hand, two members' faces on the
// diagonal (`UiAvatarStack layout="pair"`); one other member alone: her face drawn as a 1:1 chat's avatar; none: the title's
// initials. Decoration: the control around it carries the name (the row's face button, the
// head's heading), so the whole is hidden from assistive tech.
//
// Stays in the app although it knows no Trappist word: it draws `MemberAvatar` (the face cache, the departed outline), which
// is the app's. The base's generic part is `UiAvatarStack` and `UiCover`; this only chooses between them.
const props = withDefaults(
  defineProps<{
    title: string
    photoUrl?: string | null
    cover?: string | null
    /** The two faces (at most two are drawn). */
    faces?: ReadonlyArray<{ id: string; name: string; avatarUrl: string | null }>
    /** `row`: the 40 px slot of a list; `head`: the chat's head. */
    size?: 'row' | 'head'
  }>(),
  { photoUrl: null, cover: null, faces: () => [], size: 'row' },
)

const stack = computed(() => props.faces.slice(0, 2).map((f) => ({ initials: initialsAvatar(f.name).initials, photo: f.avatarUrl, label: f.name })))
</script>

<template>
  <span class="inline-flex shrink-0 items-center justify-center" :class="size === 'head' ? 'face-head' : 'face-row'" aria-hidden="true" data-testid="group.face">
    <img v-if="photoUrl" :src="photoUrl" alt="" class="picture rounded-pill object-cover" data-testid="group.facePhoto" />
    <UiCover v-else-if="cover" :title="title" :src="cover" :size="size === 'head' ? 'md' : 'xs'" decorative data-testid="group.faceCover" />
    <!-- One other member: her face as a 1:1 chat draws it (same size, centered), not the first of two stacked faces. -->
    <MemberAvatar
      v-else-if="faces.length === 1"
      :member-id="faces[0]!.id"
      :name="faces[0]!.name"
      :photo="faces[0]!.avatarUrl"
      :size="size === 'head' ? 'xl' : 'lg'"
      solid
      data-testid="group.faceSingle"
    />
    <!-- Everyone else left: the group name's initials in the same circle. -->
    <UiAvatar v-else-if="faces.length === 0" :initials="initialsAvatar(title).initials" :size="size === 'head' ? 'xl' : 'lg'" solid data-testid="group.faceNone" />
    <UiAvatarStack v-else :faces="stack" layout="pair" :size="size === 'head' ? 'md' : 'xs'" data-testid="group.facePair">
      <template #face="{ index }">
        <MemberAvatar :member-id="faces[index]?.id ?? null" :name="faces[index]?.name" :photo="faces[index]?.avatarUrl" :size="size === 'head' ? 'md' : 'xs'" solid />
      </template>
    </UiAvatarStack>
  </span>
</template>

<style scoped>
.face-row {
  width: var(--size-cover-sm);
  height: var(--size-cover-sm);
}
.face-head {
  width: var(--size-cover-md);
  height: var(--size-cover-md);
}
.picture {
  width: 100%;
  height: 100%;
}
</style>
