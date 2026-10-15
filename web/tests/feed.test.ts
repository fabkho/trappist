import { beforeAll, describe, expect, it } from 'vitest'
import { createFeed, FEED_PAGE_SIZE, newPostId } from '@/data/feed'
import { connectMembers } from './support/conversation'
import { completeMember, signUpMember, type Member } from './support/member'
import { sql, withPin } from './support/stack'

/**
 * The Feed through the data layer the screens use (data/feed.ts, wave F1): who sees a post, the pages, the filter, the
 * writes, the reactions, the Orga's steps and a report, walked once from the client. Every rule and every refusal is
 * covered in full by supabase/tests/feed_test.sql; the pure helpers are tests/feed-pure.test.ts.
 */

describe('the Feed', () => {
  let anna: Member
  let berit: Member
  let clara: Member
  let olga: Member

  beforeAll(async () => {
    ;[anna, berit, clara, olga] = await Promise.all(['Anna Feed', 'Berit Feed', 'Clara Feed', 'Olga Feed'].map((n) => signUpMember(n)))
    for (const m of [anna, berit, clara, olga]) await completeMember(m)
    await connectMembers(anna, berit)
    await sql(`update public.accounts set role = 'admin' where id = $1`, [olga.id])
  })

  const feed = (m: Member) => createFeed(m.client)

  it('shows a post for friends to her friend and not to a member she is not connected with', async () => {
    const made = await feed(anna).create(newPostId(), 'friends', '  Nur für euch.  ')
    expect(made.error).toBeNull()
    expect(made.data).toMatchObject({ body: 'Nur für euch.', visibility: 'friends', mine: true, canEdit: true, editedAt: null })

    expect((await feed(berit).post(made.data!.id)).data).toMatchObject({ authorName: 'Anna Feed', mine: false, canEdit: false })
    const hidden = await feed(clara).post(made.data!.id)
    expect(hidden.error).toBe('Diesen Beitrag gibt es nicht mehr.')
    expect((await feed(clara).page('all')).data!.some((p) => p.id === made.data!.id)).toBe(false)
  })

  it('posts once for a retried client id', async () => {
    const id = newPostId()
    const first = await feed(berit).create(id, 'all', 'Einmal ist genug')
    const again = await feed(berit).create(id, 'all', 'Einmal ist genug')
    expect(again.data!.id).toBe(first.data!.id)
  })

  it('refuses an empty post and one that is too long, in German', async () => {
    expect((await feed(anna).create(newPostId(), 'all', '   ')).error).toBe('Schreib erst etwas, bevor du es teilst.')
    expect((await feed(anna).create(newPostId(), 'all', 'x'.repeat(2001))).error).toBe('Dein Beitrag darf höchstens 2000 Zeichen lang sein.')
  })

  it('pages newest first by keyset and filters friends', async () => {
    const author = await signUpMember('Paula Pages')
    await completeMember(author)
    const reader = await signUpMember('Rita Reader')
    await completeMember(reader)
    await connectMembers(author, reader)
    const ids: string[] = []
    for (let i = 1; i <= 5; i++) {
      const p = await feed(author).create(newPostId(), i % 2 ? 'all' : 'friends', `Beitrag ${i}`)
      ids.push(p.data!.id)
      // One transaction per call: the times differ already, nudged apart for a stable order.
      await sql(`update public.feed_posts set created_at = now() - interval '${6 - i} minutes' where id = $1`, [p.data!.id])
    }
    const first = (await feed(reader).page('friends', null, 2)).data!
    expect(first.map((p) => p.body)).toEqual(['Beitrag 5', 'Beitrag 4'])
    const second = (await feed(reader).page('friends', { createdAt: first[1]!.createdAt, id: first[1]!.id }, 2)).data!
    expect(second.map((p) => p.body)).toEqual(['Beitrag 3', 'Beitrag 2'])
    expect(FEED_PAGE_SIZE).toBe(20)
  })

  it('edits her own post with „bearbeitet“ and deletes it; not another’s', async () => {
    const made = (await feed(anna).create(newPostId(), 'all', 'Vorher')).data!
    expect((await feed(berit).edit(made.id, 'meins')).error).toBe('Diesen Beitrag gibt es nicht mehr.')
    expect((await feed(berit).remove(made.id)).error).toBe('Diesen Beitrag gibt es nicht mehr.')
    const edited = await feed(anna).edit(made.id, 'Nachher')
    expect(edited.data).toEqual(expect.any(String))
    expect((await feed(anna).post(made.id)).data).toMatchObject({ body: 'Nachher', editedAt: edited.data })
    expect(await feed(anna).remove(made.id)).toEqual({ error: null })
    expect((await feed(anna).post(made.id)).error).not.toBeNull()
  })

  it('reacts, replaces, takes back, and lists who reacted', async () => {
    const made = (await feed(anna).create(newPostId(), 'all', 'Reagiert')).data!
    expect((await feed(berit).react(made.id, berit.id, '🔥')).error).toBeNull()
    expect((await feed(clara).react(made.id, clara.id, '❤️')).error).toBeNull()
    expect((await feed(berit).react(made.id, berit.id, '📚')).error).toBeNull()
    const seen = (await feed(anna).post(made.id)).data!
    expect(seen.reactions).toEqual({ '📚': 1, '❤️': 1 })
    expect((await feed(berit).post(made.id)).data!.myReaction).toBe('📚')
    expect((await feed(anna).reactors(made.id)).data!.map((r) => [r.name, r.emoji]).sort()).toEqual([
      ['Berit Feed', '📚'],
      ['Clara Feed', '❤️'],
    ])
    expect((await feed(berit).react(made.id, berit.id, null)).error).toBeNull()
    expect((await feed(anna).post(made.id)).data!.reactions).toEqual({ '❤️': 1 })
  })

  // The pinned announcement is one row for the whole stack (`feed_posts_one_pin`), so this test and
  // feed-store.test.ts (which pins too) wait for each other: `pinned()` only answers about this post
  // while nobody else is pinning. Everything the Orga may do is a member-visible rule of its own
  // (supabase/tests/feed_test.sql) — keeping it here guards the client path the screens take.
  it('lets only the Orga pin, hide and delete', () =>
    withPin(async () => {
      const made = (await feed(anna).create(newPostId(), 'all', 'Ankündigung')).data!
      expect((await feed(anna).pin(made.id)).error).toBe('Das kann nur die Orga.')
      expect(await feed(olga).pin(made.id)).toEqual({ error: null })
      expect((await feed(clara).pinned()).data).toMatchObject({ id: made.id, pinned: true })
      expect((await feed(clara).page('all', null, 50)).data!.some((p) => p.id === made.id)).toBe(false)

      const friendsOnly = (await feed(anna).create(newPostId(), 'friends', 'Nicht für alle')).data!
      expect((await feed(olga).pin(friendsOnly.id)).error).toBe('Angepinnt werden nur Beiträge für „Alle“, die nicht ausgeblendet sind.')

      expect(await feed(olga).hide(made.id)).toEqual({ error: null })
      // `hide` clears the pin; the one pinned row belongs to the whole stack, not to this file, so this
      // asks about her post and not about a foreign announcement (that none is left at all is
      // supabase/tests/feed_test.sql's rule).
      expect((await feed(clara).pinned()).data?.id).not.toBe(made.id)
      expect((await feed(clara).post(made.id)).error).not.toBeNull()
      expect((await feed(anna).post(made.id)).data).toMatchObject({ hidden: true })
      expect((await feed(anna).edit(made.id, 'neu')).error).toMatch(/ausgeblendet/)
      expect(await feed(olga).unhide(made.id)).toEqual({ error: null })
      expect(await feed(olga).adminDelete(made.id)).toEqual({ error: null })
      expect((await feed(anna).post(made.id)).error).not.toBeNull()
    }))

  it('files a report about a post with its text for the Orga, and shares the limit', async () => {
    const made = (await feed(anna).create(newPostId(), 'all', 'Etwas Unfreundliches')).data!
    expect((await feed(clara).report(made.id, { reason: 'unangemessen', note: 'Bitte ansehen' })).error).toBeNull()
    expect((await feed(anna).report(made.id, { reason: 'spam' })).error).toBe('Dich selbst kannst du nicht melden.')
    const [filed] = await sql<{ excerpt: string; note: string }>('select excerpt, note from public.reports where post_id = $1', [made.id])
    expect(filed).toEqual({ excerpt: 'Etwas Unfreundliches', note: 'Bitte ansehen' })
  })

  it('comments with a GIF from KLIPY, alone or with words, and refuses another address in German', async () => {
    const post = (await feed(anna).create(newPostId(), 'all', 'GIFs?')).data!
    const gif = { url: 'https://static.klipy.com/ii/e2e/freude.webp', width: 480, height: 288 }
    const alone = (await feed(berit).comment(post.id, newPostId(), '', null, gif)).data!
    const both = (await feed(clara).comment(post.id, newPostId(), 'Ich auch!', null, gif)).data!
    const thread = (await feed(anna).comments(post.id)).data!
    expect(thread.find((c) => c.id === alone)).toMatchObject({ body: '', gif })
    expect(thread.find((c) => c.id === both)).toMatchObject({ body: 'Ich auch!', gif })
    expect((await feed(anna).post(post.id)).data!.commentCount).toBe(2)

    expect((await feed(berit).comment(post.id, newPostId(), '', null, { ...gif, url: 'https://example.com/a.gif' })).error).toBe(
      'Das GIF konnte nicht geschickt werden. Bitte wähle ein anderes.',
    )
    expect((await feed(berit).comment(post.id, newPostId(), '', null)).error).toBe('Schreib erst etwas, bevor du es abschickst.')
  })

  it('comments, replies one level, edits, tombstones and deletes through the layer', async () => {
    const post = (await feed(anna).create(newPostId(), 'all', 'Wer liest mit?')).data!
    expect((await feed(berit).comments(post.id)).data).toEqual([])

    const top = (await feed(berit).comment(post.id, newPostId(), '  Ich bin dabei!  ')).data!
    const reply = (await feed(clara).comment(post.id, newPostId(), 'Ich auch', { parentId: top, replyToId: null })).data!
    const deeper = (await feed(anna).comment(post.id, newPostId(), '@Clara Wie schön!', { parentId: top, replyToId: reply })).data!
    expect(deeper).toEqual(expect.any(String))

    const thread = (await feed(anna).comments(post.id)).data!
    expect(thread).toHaveLength(1)
    expect(thread[0]).toMatchObject({ id: top, body: 'Ich bin dabei!', authorName: 'Berit Feed', mine: false, canDelete: true })
    expect(thread[0]!.replies.map((r) => r.body)).toEqual(['Ich auch', '@Clara Wie schön!'])
    expect((await feed(anna).post(post.id)).data!.commentCount).toBe(3)

    // A reply to a reply passes the top-level comment as its parent: the database refuses anything else.
    expect((await feed(anna).comment(post.id, newPostId(), 'x', { parentId: reply, replyToId: null })).error).toBe(
      'Auf diesen Kommentar kannst du nicht mehr antworten.',
    )
    expect((await feed(anna).comment(post.id, newPostId(), '   ')).error).toBe('Schreib erst etwas, bevor du es abschickst.')
    expect((await feed(anna).comment(post.id, newPostId(), 'x'.repeat(1001))).error).toBe('Dein Kommentar darf höchstens 1000 Zeichen lang sein.')

    // Her own words, any time, with „bearbeitet“; nobody else's.
    expect((await feed(berit).editComment(top, 'Ich bin sehr gern dabei!')).data).toEqual(expect.any(String))
    expect((await feed(berit).editComment(top, 'Ich bin sehr gern dabei!')).data).toBeNull()
    expect((await feed(clara).editComment(top, 'gehackt')).error).toBe('Diesen Kommentar gibt es nicht mehr.')
    expect((await feed(clara).comments(post.id)).data![0]).toMatchObject({ body: 'Ich bin sehr gern dabei!', editedAt: expect.any(String) })

    // With replies a delete is a tombstone, and the replies keep their place.
    expect(await feed(berit).removeComment(top)).toEqual({ error: null })
    const tomb = (await feed(clara).comments(post.id)).data![0]!
    expect(tomb).toMatchObject({ deleted: true, body: '', authorId: null })
    expect(tomb.replies).toHaveLength(2)
    expect((await feed(clara).post(post.id)).data!.commentCount).toBe(2)

    // The post's author deletes any comment under hers; the tombstone goes with its last reply.
    expect(await feed(anna).removeComment(reply)).toEqual({ error: null })
    expect(await feed(anna).removeComment(deeper)).toEqual({ error: null })
    expect((await feed(clara).comments(post.id)).data).toEqual([])
  })

  it('files a report about a comment for the Orga, and lets the Orga hide and delete it', async () => {
    const post = (await feed(anna).create(newPostId(), 'all', 'Kommentierbar')).data!
    const bad = (await feed(berit).comment(post.id, newPostId(), 'Eine Werbung')).data!
    expect((await feed(clara).reportComment(bad, { reason: 'spam', note: 'Werbung' })).error).toBeNull()
    expect((await feed(berit).reportComment(bad, { reason: 'spam' })).error).toBe('Dich selbst kannst du nicht melden.')
    const [filed] = await sql<{ excerpt: string; item_kind: string }>('select excerpt, item_kind from public.reports where comment_id = $1', [bad])
    expect(filed).toEqual({ excerpt: 'Eine Werbung', item_kind: 'comment' })

    expect((await feed(clara).hideComment(bad)).error).toBe('Das kann nur die Orga.')
    expect(await feed(olga).hideComment(bad)).toEqual({ error: null })
    expect((await feed(clara).comments(post.id)).data![0]).toMatchObject({ hidden: true, body: '' })
    expect((await feed(berit).comments(post.id)).data![0]).toMatchObject({ hidden: true, body: 'Eine Werbung', canEdit: false })
    expect((await feed(berit).editComment(bad, 'anders')).error).toBe('Die Orga hat diesen Kommentar ausgeblendet. Du kannst ihn nicht mehr ändern.')
    expect(await feed(olga).unhideComment(bad)).toEqual({ error: null })
    expect(await feed(olga).adminDeleteComment(bad)).toEqual({ error: null })
    expect((await feed(clara).comments(post.id)).data).toEqual([])
  })
})
