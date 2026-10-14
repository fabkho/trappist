import { beforeAll, describe, expect, it } from 'vitest'
import { createAccount } from '@/data/account'
import { createAdmin } from '@/data/admin'
import { createFeed, FEED_IMAGES_MAX, newPostId, type FeedImage } from '@/data/feed'
import { connectMembers } from './support/conversation'
import { completeMember, signUpMember, type Member } from './support/member'
import { tinyJpeg } from './support/photo'
import { sql } from './support/stack'

/**
 * Photo posts through the data layer the composer uses (data/feed.ts, wave F3): a photo goes into her folder of the
 * private bucket, the post names it, and who may read the file is the post's own rule — a friend of the author, a
 * stranger for „Alle“ only, the Orga for a reported one. The rules and every refusal are covered in full by
 * supabase/tests/feed_media_test.sql; the grid is tests/feed-image-grid.test.ts.
 */

describe('Feed photos', () => {
  let anna: Member
  let berit: Member
  let clara: Member
  let olga: Member

  beforeAll(async () => {
    ;[anna, berit, clara, olga] = await Promise.all(['Anna Foto', 'Berit Foto', 'Clara Foto', 'Olga Foto'].map((n) => signUpMember(n)))
    for (const m of [anna, berit, clara, olga]) await completeMember(m)
    await connectMembers(anna, berit)
    await sql(`update public.accounts set role = 'admin' where id = $1`, [olga.id])
  })

  const feed = (m: Member) => createFeed(m.client)

  /** Uploads `n` photos for `m` and names them as the composer does. */
  async function uploaded(m: Member, n: number): Promise<FeedImage[]> {
    const images: FeedImage[] = []
    for (let i = 0; i < n; i++) {
      const stored = await feed(m).uploadImage(tinyJpeg())
      expect(stored.error).toBeNull()
      images.push({ path: stored.data!, width: 2, height: 2, kind: 'image' })
    }
    return images
  }

  it('uploads into her folder, posts the photos in order with a caption, and a friend reads them', async () => {
    const images = await uploaded(anna, 3)
    for (const image of images) expect(image.path).toMatch(new RegExp(`^${anna.id}/[0-9a-f-]{36}\\.jpg$`))

    const made = await feed(anna).create(newPostId(), 'friends', '  Mein Lesesessel  ', images)
    expect(made.error).toBeNull()
    expect(made.data).toMatchObject({ kind: 'image', body: 'Mein Lesesessel', mine: true })
    expect(made.data!.images).toEqual(images)

    const seen = (await feed(berit).post(made.data!.id)).data!
    expect(seen.images.map((i) => i.path)).toEqual(images.map((i) => i.path))
    const urls = await feed(berit).mediaUrls(seen.images.map((i) => i.path))
    expect(Object.keys(urls.data!)).toHaveLength(3)
    expect(Object.values(urls.data!)[0]).toMatch(/\/storage\/v1\/object\/sign\/feed-media\//)
    const bytes = new Uint8Array(await (await fetch(Object.values(urls.data!)[0]!)).arrayBuffer())
    expect([...bytes.slice(0, 3)]).toEqual([0xff, 0xd8, 0xff])

    const page = (await feed(berit).page('friends', null, 50)).data!
    expect(page.find((p) => p.id === made.data!.id)?.images).toHaveLength(3)
  })

  it('keeps a friends-only post’s photos from a member who is no friend; an „Alle“ post’s are for everybody', async () => {
    const [onlyFriends] = await uploaded(anna, 1)
    const [everybody] = await uploaded(anna, 1)
    await feed(anna).create(newPostId(), 'friends', '', [onlyFriends!])
    await feed(anna).create(newPostId(), 'all', 'Für alle', [everybody!])

    const hidden = await feed(clara).mediaUrls([onlyFriends!.path])
    expect(hidden.data?.[onlyFriends!.path]).toBeUndefined()
    expect((await clara.client.storage.from('feed-media').download(onlyFriends!.path)).data).toBeNull()
    const open = await feed(clara).mediaUrls([everybody!.path])
    expect(open.data?.[everybody!.path]).toBeDefined()
  })

  it('posts photos without a caption', async () => {
    const made = await feed(anna).create(newPostId(), 'all', '', await uploaded(anna, 1))
    expect(made.error).toBeNull()
    expect(made.data).toMatchObject({ kind: 'image', body: '' })
  })

  it('refuses what is not a photo post, in German', async () => {
    const [mine] = await uploaded(anna, 1)
    const [bits] = await uploaded(berit, 1)
    const missing = { ...mine!, path: `${anna.id}/${crypto.randomUUID()}.jpg` }
    expect((await feed(anna).create(newPostId(), 'all', 'x', [missing])).error).toBe('Eines der Fotos ist nicht angekommen. Bitte versuch es noch einmal.')
    expect((await feed(anna).create(newPostId(), 'all', 'x', [bits!])).error).toBe(
      'Eines der Fotos konnte nicht geteilt werden. Bitte wähle es noch einmal aus.',
    )
    const five = await uploaded(anna, FEED_IMAGES_MAX + 1)
    expect((await feed(anna).create(newPostId(), 'all', 'x', five)).error).toBe('Ein Fotobeitrag hat ein bis vier Fotos.')
    // The photo is not used up by a refused post.
    expect((await feed(anna).create(newPostId(), 'all', 'x', [mine!])).error).toBeNull()
    expect((await feed(anna).create(newPostId(), 'all', 'x', [mine!])).error).toBe(
      'Eines der Fotos konnte nicht geteilt werden. Bitte wähle es noch einmal aus.',
    )
  })

  it('does not take a photo into another member’s folder', async () => {
    const path = `${berit.id}/${crypto.randomUUID()}.jpg`
    const { error } = await anna.client.storage.from('feed-media').upload(path, tinyJpeg(), { contentType: 'image/jpeg' })
    expect(error).not.toBeNull()
  })

  it('posts once for a retried client id, and takes the caption away without touching the photos', async () => {
    const images = await uploaded(anna, 2)
    const id = newPostId()
    const first = await feed(anna).create(id, 'all', 'Einmal', images)
    const again = await feed(anna).create(id, 'all', 'Einmal', images)
    expect(again.data!.id).toBe(first.data!.id)

    const edited = await feed(anna).edit(first.data!.id, '')
    expect(edited.data).toEqual(expect.any(String))
    const after = (await feed(anna).post(first.data!.id)).data!
    expect(after).toMatchObject({ body: '', editedAt: edited.data })
    expect(after.images.map((i) => i.path)).toEqual(images.map((i) => i.path))
  })

  it('queues the files of a deleted post for the sweep, hers and the Orga’s', async () => {
    const mine = await uploaded(anna, 2)
    const post = (await feed(anna).create(newPostId(), 'all', 'weg', mine)).data!
    expect(await feed(anna).remove(post.id)).toEqual({ error: null })
    const orga = await uploaded(anna, 1)
    const other = (await feed(anna).create(newPostId(), 'all', 'weg auch', orga)).data!
    expect(await feed(olga).adminDelete(other.id)).toEqual({ error: null })

    const queued = await sql<{ path: string }>(`select path from public.chat_media_trash where bucket = 'feed-media' and path = any($1)`, [
      [...mine, ...orga].map((i) => i.path),
    ])
    expect(queued.map((r) => r.path).sort()).toEqual([...mine, ...orga].map((i) => i.path).sort())
    const batch = await sql<{ b: string[] }>(`select public.chat_media_sweep_batch(1000, interval '24 hours', 'feed-media') as b`)
    expect(batch[0]!.b).toEqual(expect.arrayContaining([...mine, ...orga].map((i) => i.path)))
  })

  it('lets the Orga read the photos of a reported friends-only post, until it is resolved', async () => {
    const images = await uploaded(anna, 1)
    const post = (await feed(anna).create(newPostId(), 'friends', 'Ansehen', images)).data!
    expect((await feed(olga).mediaUrls([images[0]!.path])).data?.[images[0]!.path]).toBeUndefined()

    expect((await feed(berit).report(post.id, { reason: 'unangemessen' })).error).toBeNull()
    const [report] = await sql<{ id: string }>('select id from public.reports where post_id = $1', [post.id])
    const detail = await createAdmin(olga.client).report(report!.id)
    expect(detail.data!.post!.images.map((i) => i.path)).toEqual([images[0]!.path])
    expect((await feed(olga).mediaUrls([images[0]!.path])).data?.[images[0]!.path]).toBeDefined()

    await sql('update public.reports set resolved_at = now() where id = $1', [report!.id])
    expect((await feed(olga).mediaUrls([images[0]!.path])).data?.[images[0]!.path]).toBeUndefined()
  })

  it('goes with her account: her posts, and her photos from the bucket', async () => {
    const dora = await signUpMember('Dora Foto')
    await completeMember(dora)
    const images = await uploaded(dora, 2)
    const post = (await feed(dora).create(newPostId(), 'all', 'Zum Abschied', images)).data!
    expect((await feed(dora).post(post.id)).data!.images).toHaveLength(2)

    expect(await createAccount(dora.client).deleteAccount()).toEqual({ error: null })

    const [left] = await sql<{ n: number }>(`select count(*)::int as n from storage.objects where bucket_id = 'feed-media' and split_part(name, '/', 1) = $1`, [dora.id])
    expect(left!.n).toBe(0)
    const [posts] = await sql<{ n: number }>('select count(*)::int as n from public.feed_posts where id = $1', [post.id])
    expect(posts!.n).toBe(0)
  })
})
