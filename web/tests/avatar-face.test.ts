import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { avatarFacePath, avatarFaceUrl, faceIsThere, AVATAR_FACE_EDGE, AVATAR_FACE_SUFFIX } from '@/data/avatarFace'
import { avatarPublicUrl } from '@/data/profile'

/**
 * The face of a member's photo (docs/plans/storage-egress.md): the 256 px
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

  it('is the public URL with `-256` in it, keeping the version that busts the cache', () => {
    const full = avatarPublicUrl(client, `${ID}/avatar.jpg`, '2026-10-14T09:00:00Z')
    expect(full).toBe(`http://x/storage/v1/object/public/avatars/${ID}/avatar.jpg?v=2026-10-14T09%3A00%3A00Z`)
    expect(avatarFaceUrl(full)).toBe(`http://x/storage/v1/object/public/avatars/${ID}/avatar-256.jpg?v=2026-10-14T09%3A00%3A00Z`)
    // The version is what makes a replaced photo a new URL, so it must survive.
    expect(avatarFaceUrl(full)).toContain('?v=')
    // A photo without a version (an older URL) works the same.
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
    const full = avatarPublicUrl(client, `${ID}/avatar.jpg`, 'v1')
    const face = avatarFaceUrl(full)
    expect(face).not.toBeNull()
    expect(face!.endsWith(`/avatar-256.jpg?v=v1`)).toBe(true)
    // The fallback is the stored photo itself, so both are always available.
    expect(full.endsWith(`/avatar.jpg?v=v1`)).toBe(true)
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
