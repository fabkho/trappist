import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  avatarFacePath,
  avatarFaceUrl,
  avatarPathOfUrl,
  faceIsThere,
  faceToDraw,
  forgetMissingFaces,
  rememberMissingFace,
  AVATAR_FACE_EDGE,
  AVATAR_FACE_SUFFIX,
} from '@/data/avatarFace'
import { avatarPublicUrl, newAvatarPath } from '@/data/profile'
import { facePathOf, parseArgs } from '../scripts/backfill-avatar-faces.mjs'

/**
 * The face of a member's photo (web/AGENTS.md, "Storage images"): the 256 px
 * rendition a 40 px circle is drawn from, next to the stored 1024 px picture the
 * viewer enlarges. The naming is what everything else rests on — the upload
 * writes it, every list draws it, and a photo without one falls back to the
 * stored picture — so it is what these tests hold on to. No stack, no browser:
 * `resizeToFace` needs a canvas and is checked only for its refusal.
 */
const ID = '6f9b1d9c-6a0f-4b0e-9a1e-2f3b4c5d6e7f'

/** A client with the one Storage call `avatarPublicUrl` makes, as tests/covers.test.ts has one. */
const client = {
  storage: {
    from: (bucket: string) => ({
      getPublicUrl: (path: string) => ({ data: { publicUrl: `http://x/storage/v1/object/public/${bucket}/${path}` } }),
    }),
  },
} as unknown as SupabaseClient

describe('the name of the face', () => {
  it('sits next to the stored photo, in her own folder', () => {
    expect(AVATAR_FACE_EDGE).toBe(256)
    expect(avatarFacePath(`${ID}/avatar.jpg`)).toBe(`${ID}/avatar${AVATAR_FACE_SUFFIX}.jpg`)
    expect(avatarFacePath(`${ID}/avatar-256.jpg`)).toBe(`${ID}/avatar-256.jpg`)
  })

  it('is nothing for a path that is not a stored photo', () => {
    expect(avatarFacePath(null)).toBeNull()
    expect(avatarFacePath(undefined)).toBeNull()
    expect(avatarFacePath('')).toBeNull()
    expect(avatarFacePath('avatar.jpg')).toBeNull()
    expect(avatarFacePath('books/aa.jpg')).toBeNull()
  })

  it('is the public URL with `-256` in it', () => {
    const full = avatarPublicUrl(client, `${ID}/avatar-1760000000000.jpg`)
    expect(full).toBe(`http://x/storage/v1/object/public/avatars/${ID}/avatar-1760000000000.jpg`)
    expect(avatarFaceUrl(full)).toBe(`http://x/storage/v1/object/public/avatars/${ID}/avatar-1760000000000-256.jpg`)
    // A photo stored before the names were unique (`avatar.jpg`) works the same.
    expect(avatarFaceUrl(`http://x/storage/v1/object/public/avatars/${ID}/avatar.webp`)).toBe(
      `http://x/storage/v1/object/public/avatars/${ID}/avatar-256.webp`,
    )
    // Already a face: the URL is left as it is.
    expect(avatarFaceUrl(`http://x/storage/v1/object/public/avatars/${ID}/avatar-256.jpg?v=1`)).toBe(
      `http://x/storage/v1/object/public/avatars/${ID}/avatar-256.jpg?v=1`,
    )
  })

  it('is nothing for a URL of another bucket or site', () => {
    expect(avatarFaceUrl(null)).toBeNull()
    expect(avatarFaceUrl(undefined)).toBeNull()
    expect(avatarFaceUrl('')).toBeNull()
    expect(avatarFaceUrl('http://x/storage/v1/object/public/covers/books/aa.jpg')).toBeNull()
    expect(avatarFaceUrl('http://x/storage/v1/object/sign/chat-media/me/a.jpg?token=x')).toBeNull()
    expect(avatarFaceUrl('https://covers.openlibrary.org/a/olid/OL1A-M.jpg?default=false')).toBeNull()
  })

  it('a face URL and the stored photo tell a face-less photo apart', () => {
    const full = avatarPublicUrl(client, `${ID}/avatar-1760000000000.jpg`)
    const face = avatarFaceUrl(full)
    expect(face).not.toBeNull()
    expect(face!.endsWith(`/avatar-1760000000000-256.jpg`)).toBe(true)
    // The fallback is the stored photo itself, so both are always available.
    expect(full.endsWith(`/avatar-1760000000000.jpg`)).toBe(true)
  })

  it('finds the stored path again in a public URL', () => {
    expect(avatarPathOfUrl(avatarPublicUrl(client, `${ID}/avatar-1760000000000.jpg`))).toBe(`${ID}/avatar-1760000000000.jpg`)
    expect(avatarPathOfUrl(`http://x/storage/v1/object/public/avatars/${ID}/avatar.jpg?v=old`)).toBe(`${ID}/avatar.jpg`)
    expect(avatarPathOfUrl('http://x/storage/v1/object/public/covers/books/aa.jpg')).toBeNull()
    expect(avatarPathOfUrl(null)).toBeNull()
  })
})

describe('the version of a photo', () => {
  it('is its name: a new upload is a new path, and a photo keeps its URL otherwise', () => {
    expect(newAvatarPath(ID, 1760000000000)).toBe(`${ID}/avatar-1760000000000.jpg`)
    expect(newAvatarPath(ID, 1760000000001)).not.toBe(newAvatarPath(ID, 1760000000000))
    // Same path, same URL, however often (and whatever profile write) it is read: never a `?v=`.
    const path = newAvatarPath(ID, 1760000000000)
    expect(avatarPublicUrl(client, path)).toBe(avatarPublicUrl(client, path))
    expect(avatarPublicUrl(client, path)).not.toContain('?')
    // Its face follows the name, so it is replaced with the photo and never outlives it.
    expect(avatarFacePath(path)).toBe(`${ID}/avatar-1760000000000-256.jpg`)
  })
})

describe('a face this session found missing', () => {
  const full = () => avatarPublicUrl(client, `${ID}/avatar-1760000000000.jpg`)

  it('is asked for until it fails, and not again', () => {
    forgetMissingFaces()
    expect(faceToDraw(full())).toBe(avatarFaceUrl(full()))
    rememberMissingFace(faceToDraw(full()))
    // The next avatar of hers goes straight to the stored photo.
    expect(faceToDraw(full())).toBeNull()
    // Another member's face is unaffected.
    expect(faceToDraw(`http://x/storage/v1/object/public/avatars/${ID.replace('6f', '7a')}/avatar.jpg`)).not.toBeNull()
    // A new photo is a new name, so it asks again.
    expect(faceToDraw(avatarPublicUrl(client, `${ID}/avatar-1760000000999.jpg`))).not.toBeNull()
    forgetMissingFaces()
    expect(faceToDraw(full())).not.toBeNull()
  })

  it('is nothing for what is no avatar URL', () => {
    expect(faceToDraw(null)).toBeNull()
    expect(faceToDraw('https://covers.openlibrary.org/a.jpg')).toBeNull()
    rememberMissingFace(null)
  })
})

describe('whether the face is there', () => {
  it('is yes for a picture Storage serves', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(faceIsThere('http://x/face.jpg')).resolves.toBe(true)
    expect(fetchMock).toHaveBeenCalledWith('http://x/face.jpg', expect.objectContaining({ signal: expect.anything() }))
    vi.unstubAllGlobals()
  })

  it('is no for a photo that predates the face, and for anything that fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('not found', { status: 404 })))
    await expect(faceIsThere('http://x/face.jpg')).resolves.toBe(false)
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline')
      }),
    )
    await expect(faceIsThere('http://x/face.jpg')).resolves.toBe(false)
    vi.unstubAllGlobals()
  })
})

describe('the resize itself', () => {
  it('says nothing where there is no canvas (a native port, a test run)', async () => {
    const { resizeToFace } = await import('@/data/avatarFace')
    await expect(resizeToFace(new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }))).resolves.toBeNull()
  })
})

describe('the one-off backfill (scripts/backfill-avatar-faces.mjs)', () => {
  it('names a face exactly as the app does, so the two never drift apart', () => {
    for (const path of [`${ID}/avatar.jpg`, `${ID}/avatar-1760000000000.jpg`, `${ID}/avatar-256.jpg`, 'books/aa.jpg', '']) {
      expect(facePathOf(path)).toBe(avatarFacePath(path))
    }
  })

  it('takes a dry run, a project and a Keychain item, and refuses anything else', () => {
    expect(parseArgs(['--url', 'https://p.supabase.co/', '--dry-run'], {})).toMatchObject({ url: 'https://p.supabase.co', dryRun: true, force: false })
    expect(parseArgs([], { SUPABASE_URL: 'https://e.supabase.co' }).url).toBe('https://e.supabase.co')
    expect(parseArgs(['--keychain-service', 'mine'], {}).service).toBe('mine')
    expect(() => parseArgs(['--key', 'x'], {})).toThrow(/unknown argument/)
  })
})
