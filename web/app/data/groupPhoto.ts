/**
 * The names of a group's picture in the private bucket `chat-group-photos` (docs/plans/groups.md, G9). Framework-free, so
 * Vitest checks them in plain Node and a native port copies them.
 *
 * `{conversation}/photo-<unix ms>.jpg` is the picture (cropped square on the admin's phone), `…-256.jpg` its face, the
 * only rendition any list, head or sheet draws. The name is the version: a new picture is a new path, never a replaced
 * object, so the service worker may keep both for good (`storageCache.ts`).
 */

export const GROUP_PHOTO_BUCKET = 'chat-group-photos'
/** How long a signed URL of a face lives; the cache key ignores the signature, so only the first look downloads. */
export const GROUP_PHOTO_URL_SECONDS = 15 * 60

const PHOTO_PATH = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/photo-(\d+)(-256)?\.jpg$/i

/** A new picture's path in the group's folder; `now` is a clock for the tests. */
export function newGroupPhotoPath(conversationId: string, now: number = Date.now()): string {
  return `${conversationId}/photo-${now}.jpg`
}

/** The face that belongs to the picture at `path`; null for a name that is no group picture's (or already a face). */
export function groupFacePath(path: string | null | undefined): string | null {
  if (!path) return null
  const match = PHOTO_PATH.exec(path)
  if (!match || match[3]) return null
  return `${match[1]}/photo-${match[2]}-256.jpg`
}
