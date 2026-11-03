// `./photo` is the chat layer's (node_modules/@fabkho/chat) and is loaded when a face is made, not with this file: the Playwright
// specs load this file (tests/support/member → data/profile) in a loader that cannot import a .ts file out of node_modules.
type DecodeImage = typeof import('./photo').decodeImage

/**
 * The small rendition of a member's photo: the *face* her 40 px pin, avatar and
 * list row draw, and her 72 px profile head. The stored picture next to it is
 * what the viewer enlarges when she taps it — and it is 1024 px (150–360 kB),
 * which is fifteen times the pixels a 40 px circle can show.
 *
 * The free plan has no image transformations, so the phone makes the face while
 * it uploads, and repairs photos stored before the face existed on the next
 * start (`healAvatarFace`, `data/profile.ts`). Measured: 350 kB → 25 kB
 * (web/AGENTS.md, "Storage images").
 *
 * Framework-free: the naming and the checks run anywhere, the resize needs a
 * browser (canvas), like `photo.ts`.
 */

/** The edge of the face, in pixels: 72 px at three device pixels, with room to spare. */
export const AVATAR_FACE_EDGE = 256
/** JPEG quality of the face: a 256 px square of a photo lands around 15–27 kB. */
export const AVATAR_FACE_QUALITY = 0.86
/** What turns `{id}/avatar.jpg` into the face `{id}/avatar-256.jpg`. */
export const AVATAR_FACE_SUFFIX = '-256'

/**
 * A stored avatar path: her id (a UUID, as `profiles.avatar_path`'s own check demands) and a file name
 * with an extension. The id is required so a cover's path (`books/<hash>.jpg`) is not mistaken for one.
 */
const AVATAR_PATH = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/([^/]+?)(\.[A-Za-z0-9]+)$/i
/** A public avatar URL, with the version query `avatarPublicUrl` puts on it. */
const AVATAR_PUBLIC_URL = /^(.*\/storage\/v1\/object\/public\/avatars\/[^/]+\/)([^/?]+?)(\.[A-Za-z0-9]+)(\?[^#]*)?$/

/** The path of the face that belongs to the stored photo at `path`; null for anything else. */
export function avatarFacePath(path: string | null | undefined): string | null {
  if (!path) return null
  const match = AVATAR_PATH.exec(path)
  if (!match) return null
  const [, folder, name, extension] = match
  if (name!.endsWith(AVATAR_FACE_SUFFIX)) return path
  return `${folder}/${name}${AVATAR_FACE_SUFFIX}${extension}`
}

/**
 * The URL of the face that belongs to the public avatar URL `url` — the same
 * address with `-256` before its extension. Null for anything that is not a
 * public avatar URL. (A photo is versioned by its own name, `newAvatarPath`
 * in `data/profile.ts`, so the face needs no query; a legacy `?v=` is kept
 * as it was.)
 */
export function avatarFaceUrl(url: string | null | undefined): string | null {
  if (!url) return null
  const match = AVATAR_PUBLIC_URL.exec(url)
  if (!match) return null
  const [, prefix, name, extension, query = ''] = match
  const face = name!.endsWith(AVATAR_FACE_SUFFIX) ? name : `${name}${AVATAR_FACE_SUFFIX}`
  return `${prefix}${face}${extension}${query}`
}

/** The stored path (`{id}/avatar-….jpg`) a public avatar URL points at; null for anything else. */
export function avatarPathOfUrl(url: string | null | undefined): string | null {
  if (!url) return null
  const match = AVATAR_PUBLIC_URL.exec(url)
  if (!match) return null
  const [, prefix, name, extension] = match
  const folder = /\/avatars\/([^/]+)\/$/.exec(prefix!)?.[1]
  return folder ? `${folder}/${name}${extension}` : null
}

/**
 * The faces this session found missing (a 400/404 from Storage): the face URL is not asked a second
 * time, the stored photo is drawn straight away. Without it every mount of every avatar whose owner has
 * not opened the app since 1.25.0 cost a failed request (Storage answers 400, a DB lookup behind it) and
 * then the full photo — 1,141 of them in an evening (web/AGENTS.md, "Storage images", §10.2). A plain Set, not
 * reactive: an avatar already on screen keeps what it draws; the next one to mount skips the face.
 */
const missingFaces = new Set<string>()

/** Remembers that the face at `url` was refused, for the rest of the session. */
export function rememberMissingFace(url: string | null | undefined): void {
  if (url) missingFaces.add(url)
}

/** Whether the face at `url` was refused earlier in this session. */
export function faceIsKnownMissing(url: string | null | undefined): boolean {
  return !!url && missingFaces.has(url)
}

/** Forgets what the session knows (a test; a sign-out of one member and in of another). */
export function forgetMissingFaces(): void {
  missingFaces.clear()
}

/**
 * The face to ask for when drawing the public avatar URL `photo`: its face URL, unless this session
 * already learned the face is missing — then null, and the caller draws the photo itself.
 */
export function faceToDraw(photo: string | null | undefined): string | null {
  const face = avatarFaceUrl(photo)
  return faceIsKnownMissing(face) ? null : face
}

/**
 * The same square, small: the biggest centred square of `photo` at
 * `AVATAR_FACE_EDGE`, as a JPEG. Null in a browser that cannot (no canvas, no
 * encoder, a broken picture) — the app then keeps drawing the stored picture,
 * which is what it did before the face existed.
 */
export async function resizeToFace(photo: Blob): Promise<Blob | null> {
  if (typeof document === 'undefined') return null
  const { decodeImage } = await import('./photo')
  let image: Awaited<ReturnType<DecodeImage>>
  try {
    image = await decodeImage(photo)
  } catch {
    return null
  }
  try {
    const edge = Math.min(image.width, image.height)
    if (!(edge > 0)) return null
    const canvas = document.createElement('canvas')
    canvas.width = AVATAR_FACE_EDGE
    canvas.height = AVATAR_FACE_EDGE
    const context = canvas.getContext('2d')
    if (!context) return null
    // Her stored photo is the square she cropped; this keeps that square's middle
    // even if something else ever hands us a wider picture.
    context.drawImage(
      image.source,
      (image.width - edge) / 2,
      (image.height - edge) / 2,
      edge,
      edge,
      0,
      0,
      AVATAR_FACE_EDGE,
      AVATAR_FACE_EDGE,
    )
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', AVATAR_FACE_QUALITY),
    )
    return blob && blob.size > 0 ? blob : null
  } catch {
    return null
  } finally {
    image.close()
  }
}

/** Whether the face object is already there (a 404 means the photo predates the face). */
export async function faceIsThere(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) })
    await response.body?.cancel()
    return response.ok
  } catch {
    return false
  }
}
