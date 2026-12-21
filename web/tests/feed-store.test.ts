import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFeed, newPostId } from '@/data/feed'
import { useFeedStore } from '@/stores/feed'
import { useProfileStore } from '@/stores/profile'
import { useSafetyStore } from '@/stores/safety'
import { useSessionStore } from '@/stores/session'
import { connectMembers } from './support/conversation'
import { completeMember, signUpMember, type Member } from './support/member'
import { closeApp, launchApp, newDevice, type Device } from './support/nuxt'
import { tinyJpeg } from './support/photo'
import { sql, withPin } from './support/stack'

/**
 * The Feed as the screens drive it (stores/feed.ts): the stream and its filter, the pages, the pill for a new post,
 * an optimistic reaction, its rollback and the rule a hidden profile reads, the composer (her last choice of who sees it is kept on the device), edit
 * and delete, the Orga's pin and the tab's dot, a blocked author leaving at once. What the database refuses, and why,
 * is feed.test.ts and pgTAP.
 */

async function members() {
  const [ida, berit, clara, olga] = await Promise.all(['Ida Store', 'Berit Store', 'Clara Store', 'Olga Store'].map((n) => signUpMember(n)))
  for (const m of [ida, berit, clara, olga]) await completeMember(m)
  await connectMembers(ida, berit)
  await sql(`update public.accounts set role = 'admin' where id = $1`, [olga.id])
  return { ida, berit, clara, olga }
}

async function opened(member: Member, device: Device = newDevice()) {
  launchApp(device, { backend: member.client })
  await useSessionStore().restore()
  const store = useFeedStore()
  await store.open(member.id)
  return { store, device }
}

const say = async (m: Member, visibility: 'all' | 'friends', body: string) => (await createFeed(m.client).create(newPostId(), visibility, body)).data!

/** `fn` refused the way a dropped connection refuses it; everything else is the real thing. */
function refuse(member: Member, table: string) {
  const real = member.client.from.bind(member.client)
  vi.spyOn(member.client, 'from').mockImplementation(((name: string) => {
    const builder = real(name)
    if (name !== table) return builder
    const refused = { data: null, error: { message: 'TypeError: Failed to fetch', details: '', hint: '', code: '' } }
    const stub: Record<string, unknown> = {
      upsert: () => ({ then: (resolve: (v: typeof refused) => unknown) => resolve(refused) }),
      delete: () => ({ eq: () => ({ eq: () => ({ then: (resolve: (v: typeof refused) => unknown) => resolve(refused) }) }) }),
    }
    return stub as never
  }) as never)
}

describe('the Feed store', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    closeApp()
  })

  it('reads page 1 newest first, the next page after the last post, and the other view', async () => {
    const { ida, berit, clara } = await members()
    const ids: string[] = []
    for (const [m, v, t] of [[berit, 'friends', 'eins'], [clara, 'all', 'zwei'], [berit, 'all', 'drei']] as const) {
      const p = await say(m, v, t)
      ids.push(p.id)
      await sql(`update public.feed_posts set created_at = now() - interval '${4 - ids.length} minutes' where id = $1`, [p.id])
    }
    const { store } = await opened(ida)
    expect(store.status).toBe('ready')
    expect(store.posts.filter((p) => ids.includes(p.id)).map((p) => p.body)).toEqual(['drei', 'zwei', 'eins'])

    await store.setFilter('friends')
    expect(store.filter).toBe('friends')
    const mine = store.posts.map((p) => p.authorId)
    expect(mine.every((a) => a === berit.id || a === ida.id)).toBe(true)
    expect(store.posts.map((p) => p.body)).toEqual(expect.arrayContaining(['eins', 'drei']))
    expect(store.posts.map((p) => p.body)).not.toContain('zwei')
  })

  it('pages on by keyset without a post twice', async () => {
    const author = await signUpMember('Paula Seiten')
    const reader = await signUpMember('Rita Seiten')
    for (const m of [author, reader]) await completeMember(m)
    await connectMembers(author, reader)
    // More than the day's limit of 20 for one member, so straight into the table.
    await sql(
      `insert into public.feed_posts (author_id, visibility, body, client_id, created_at)
       select $1, 'all', 'Seite ' || n, gen_random_uuid(), now() - (100 - n) * interval '1 minute' from generate_series(0, 22) n`,
      [author.id],
    )
    const { store } = await opened(reader)
    expect(store.posts).toHaveLength(20)
    expect(store.hasMore).toBe(true)
    await store.loadMore()
    const bodies = store.posts.map((p) => p.body).filter((b) => b.startsWith('Seite'))
    expect(new Set(bodies).size).toBe(bodies.length)
    expect(bodies).toContain('Seite 0')
    expect(store.hasMore).toBe(false)
  })

  it('raises the pill when somebody else posts, and reading again takes it away', async () => {
    const { ida, berit } = await members()
    const { store } = await opened(ida)
    store.applyEvent({ postId: 'x', authorId: ida.id })
    expect(store.newPosts).toBe(false)
    store.applyEvent({ postId: 'x', authorId: berit.id })
    expect(store.newPosts).toBe(true)
    await store.showNew()
    expect(store.newPosts).toBe(false)
  })

  it('puts her reaction on at once and takes it back with the sentence when it is refused', async () => {
    const { ida, berit } = await members()
    const post = await say(berit, 'all', 'Reagiere darauf')
    const { store } = await opened(ida)
    const shown = () => store.posts.find((p) => p.id === post.id)!

    const put = store.react(shown(), '🔥')
    expect(shown()).toMatchObject({ myReaction: '🔥', reactions: { '🔥': 1 } })
    await put
    expect(shown().myReaction).toBe('🔥')
    // The same again takes it back.
    await store.react(shown(), '🔥')
    expect(shown()).toMatchObject({ myReaction: null, reactions: {} })

    refuse(ida, 'feed_reactions')
    await store.react(shown(), '❤️')
    expect(shown()).toMatchObject({ myReaction: null, reactions: {} })
    expect(store.actionError).toBe('Deine Reaktion ist nicht angekommen. Bitte versuch es noch einmal.')
  })

  it('names her hidden profile when the database refuses the reaction, not the tap', async () => {
    const { ida, berit } = await members()
    const post = await say(berit, 'all', 'Verborgen reagieren')
    const { store } = await opened(ida)
    const shown = () => store.posts.find((p) => p.id === post.id)!

    // The flag the Orga sets in the Einstellungen (set_profile_hidden is hers alone; the constraint
    // accounts_hidden_is_admin ties the flag to the role); the policy on feed_reactions then refuses
    // every write, whatever the post. The audit's one hidden account (2026-10-14, issue 8) read
    // „Deine Reaktion ist nicht angekommen — versuch es noch einmal“ and tapped into a refusal that
    // could not change.
    await sql(`update public.accounts set role = 'admin', hidden = true where id = $1`, [ida.id])
    await useProfileStore().load()
    try {
      await store.react(shown(), '🔥')
      expect(shown()).toMatchObject({ myReaction: null, reactions: {} })
      expect(store.actionError).toBe(
        'Solange dein Profil für Mitglieder ausgeblendet ist, kannst du nichts posten, kommentieren oder reagieren.',
      )
    } finally {
      await sql(`update public.accounts set hidden = false, role = 'member' where id = $1`, [ida.id])
      await useProfileStore().load()
    }
  })

  it('writes a post (hers on top, the choice kept), edits it and deletes it', async () => {
    const { ida } = await members()
    const { store, device } = await opened(ida)
    store.openComposer()
    expect(store.composer.visibility).toBe('all')
    expect(store.canSubmit).toBe(false)
    store.setText('  Hallo ihr Lieben  ')
    store.composer.visibility = 'friends'
    expect(await store.submit()).toBe(true)
    expect(store.composer.open).toBe(false)
    const posted = store.posts[0]!
    expect(posted).toMatchObject({ body: 'Hallo ihr Lieben', visibility: 'friends', mine: true })
    expect(store.composer.text).toBe('')

    // Next time the sheet opens on what she chose, also after a relaunch of the app.
    closeApp()
    launchApp(device, { backend: ida.client })
    await useSessionStore().restore()
    const again = useFeedStore()
    again.openComposer()
    expect(again.composer.visibility).toBe('friends')
    again.closeComposer()

    await again.open(ida.id)
    // The Feed is shared with the other files' members: a post of theirs can be newer than hers and sit above it,
    // so hers is looked up by id, wherever in the page it is.
    const herPost = () => again.posts.find((p) => p.id === posted.id)
    again.openEdit(herPost()!)
    expect(again.composer.text).toBe('Hallo ihr Lieben')
    again.setText('Hallo ihr Lieben, ganz neu')
    expect(await again.submit()).toBe(true)
    expect(herPost()).toMatchObject({ body: 'Hallo ihr Lieben, ganz neu' })
    expect(herPost()!.editedAt).not.toBeNull()

    again.ask({ kind: 'delete', post: herPost()! })
    expect(await again.confirmDelete()).toBe(true)
    expect(herPost()).toBeUndefined()
  })

  it('refuses an empty post with the sentence and keeps the sheet open', async () => {
    const { ida } = await members()
    const { store } = await opened(ida)
    store.openComposer()
    store.setText('   ')
    expect(await store.submit()).toBe(false)
    expect(store.composer.error).toBe('Schreib erst etwas, bevor du es teilst.')
    expect(store.composer.open).toBe(true)
  })

  it('writes a photo post: the photos go up when she shares, hers is on top with them, the sheet is empty again', async () => {
    const { ida } = await members()
    const { store } = await opened(ida)
    store.openComposer()
    expect(store.composer.kind).toBe('text')
    store.setKind('image')
    expect(store.canSubmit).toBe(false)

    // `preparePhoto` needs a browser's canvas: the photos arrive here as it would have made them.
    const photo = (id: string) => ({ id, blob: tinyJpeg(), preview: `blob:${id}`, width: 2, height: 2, kind: 'image' as const, uploaded: null })
    store.composer.photos.push(photo('a'), photo('b'))
    expect(store.canSubmit).toBe(true)
    store.setText('  Mein Lesesessel  ')
    store.composer.visibility = 'friends'
    expect(await store.submit()).toBe(true)

    const posted = store.posts[0]!
    expect(posted).toMatchObject({ kind: 'image', body: 'Mein Lesesessel', visibility: 'friends', mine: true })
    expect(posted.images).toHaveLength(2)
    expect(posted.images[0]!.path).toMatch(new RegExp(`^${ida.id}/[0-9a-f-]{36}\\.jpg$`))
    expect(store.composer).toMatchObject({ open: false, kind: 'text', text: '', photos: [] })

    // Its photos are asked for as one call, and read by path.
    expect(store.mediaUrl(posted.images[0]!.path)).toBeNull()
    store.ensureMedia(posted.images.map((i) => i.path))
    await vi.waitFor(() => expect(store.mediaUrl(posted.images[1]!.path)).toMatch(/\/storage\/v1\/object\/sign\/feed-media\//))
  })

  it('sends a photo post without a caption, and changes only the caption of one', async () => {
    const { ida } = await members()
    const { store } = await opened(ida)
    store.openComposer()
    store.setKind('image')
    store.composer.photos.push({ id: 'a', blob: tinyJpeg(), preview: 'blob:a', width: 2, height: 2, kind: 'image', uploaded: null })
    expect(await store.submit()).toBe(true)
    const posted = store.posts[0]!
    expect(posted.body).toBe('')

    store.openEdit(posted)
    expect(store.composer.kind).toBe('image')
    store.setKind('text')
    expect(store.composer.kind).toBe('image')
    store.setText('Jetzt mit Worten')
    expect(await store.submit()).toBe(true)
    expect(store.posts.find((p) => p.id === posted.id)).toMatchObject({ body: 'Jetzt mit Worten', images: posted.images })
    store.openEdit(store.posts.find((p) => p.id === posted.id)!)
    store.setText('')
    expect(store.canSubmit).toBe(true)
    expect(await store.submit()).toBe(true)
    expect(store.posts.find((p) => p.id === posted.id)!.body).toBe('')
    expect(store.posts.find((p) => p.id === posted.id)!.images).toHaveLength(1)
  })

  it('names a file that is no photo, and holds at most four', async () => {
    const { ida } = await members()
    const { store } = await opened(ida)
    store.openComposer()
    store.setKind('image')
    await store.addPhotos([new File(['x'], 'brief.txt', { type: 'text/plain' })])
    expect(store.composer.error).toBe('Bitte wähle ein Foto (JPEG, PNG, WebP) oder ein GIF.')
    expect(store.composer.photos).toHaveLength(0)
    expect(store.composer.preparing).toBe(0)

    for (const id of ['a', 'b', 'c', 'd']) store.composer.photos.push({ id, blob: tinyJpeg(), preview: `blob:${id}`, width: 2, height: 2, kind: 'image', uploaded: null })
    await store.addPhotos([new File(['x'], 'e.jpg', { type: 'image/jpeg' })])
    expect(store.composer.error).toBe('Es passen höchstens 4 Fotos in einen Beitrag.')
    expect(store.composer.photos).toHaveLength(4)
    store.removePhoto('b')
    expect(store.composer.photos.map((p) => p.id)).toEqual(['a', 'c', 'd'])
  })

  // The one pinned announcement is a row of the whole stack (`feed_posts_one_pin`), so the two tests
  // that pin here wait for the other file that pins (feed.test.ts): `pinned()` only answers about this
  // post while nobody else is pinning.
  it('shows the dot only for an announcement not seen on this device, and a new pin brings it back', () =>
    withPin(async () => {
      const { ida, olga } = await members()
      const first = await say(olga, 'all', 'Erste Ankündigung')
      await createFeed(olga.client).pin(first.id)
      const { store, device } = await opened(ida)
      expect(store.pinned?.id).toBe(first.id)
      expect(store.announcementUnseen).toBe(true)
      store.markPinnedSeen()
      expect(store.announcementUnseen).toBe(false)

      // A new start on the same device remembers.
      closeApp()
      launchApp(device, { backend: ida.client })
      await useSessionStore().restore()
      const relaunched = useFeedStore()
      await relaunched.refreshPinned(ida.id)
      expect(relaunched.announcementUnseen).toBe(false)

      // The next pin replaces the first one: unseen again.
      const second = await say(olga, 'all', 'Zweite Ankündigung')
      await createFeed(olga.client).pin(second.id)
      await relaunched.refreshPinned(ida.id)
      expect(relaunched.pinned?.id).toBe(second.id)
      expect(relaunched.announcementUnseen).toBe(true)
    }))

  it('lets the Orga pin from the menu and read again', () =>
    withPin(async () => {
      const { olga, berit } = await members()
      const post = await say(berit, 'all', 'Anpinnen bitte')
      const { store } = await opened(olga)
      await store.setPinned(store.posts.find((p) => p.id === post.id)!, true)
      expect(store.pinned?.id).toBe(post.id)
      expect(store.posts.some((p) => p.id === post.id)).toBe(false)
      await store.setPinned(store.pinned!, false)
      expect(store.pinned).toBeNull()
      expect(store.posts.some((p) => p.id === post.id)).toBe(true)
    }))

  it('drops a blocked author at once and reads the stream again', async () => {
    const { ida, berit } = await members()
    await say(berit, 'all', 'Von der, die gleich weg ist')
    const { store } = await opened(ida)
    expect(store.posts.some((p) => p.authorId === berit.id)).toBe(true)
    const safety = useSafetyStore()
    safety.start({ memberId: berit.id, name: 'Berit Store', conversationId: null })
    safety.askBlock()
    const done = safety.block()
    expect(store.posts.some((p) => p.authorId === berit.id)).toBe(false)
    await done
    await store.load()
    expect(store.posts.some((p) => p.authorId === berit.id)).toBe(false)
  })

  it('reports a post through the safety flow, with its text', async () => {
    const { ida, berit } = await members()
    const post = await say(berit, 'all', 'Meldenswert')
    const { store } = await opened(ida)
    expect(store.posts.some((p) => p.id === post.id)).toBe(true)
    const safety = useSafetyStore()
    safety.start({ memberId: berit.id, name: 'Berit Store', conversationId: null, postId: post.id })
    safety.askReport()
    safety.pick('spam')
    expect(await safety.sendReport()).toBe(true)
    expect(safety.step).toBe('thanks')
    const [filed] = await sql<{ excerpt: string }>('select excerpt from public.reports where post_id = $1', [post.id])
    expect(filed?.excerpt).toBe('Meldenswert')
  })

  it('reads the comments of the open post, sends one and an answer under it', async () => {
    const { ida, berit } = await members()
    const post = await say(ida, 'all', 'Wer liest mit?')
    const { store } = await opened(berit)
    await store.loadComments(post.id)
    expect(store.commentsStatus).toBe('ready')
    expect(store.comments).toEqual([])

    store.setCommentText('  Ich bin dabei!  ')
    expect(await store.sendComment(post.id)).toBe(true)
    expect(store.commenter.text).toBe('')
    expect(store.comments.map((c) => c.body)).toEqual(['Ich bin dabei!'])

    // Ida answers: the bar's reply mode, then her text goes under it.
    const other = await opened(ida)
    await other.store.loadComments(post.id)
    const first = other.store.comments[0]!
    other.store.startReply(first)
    expect(other.store.commenter.replying).toMatchObject({ parentId: first.id, replyToId: null, name: 'Berit Store' })
    other.store.setCommentText('Wie schön!')
    expect(await other.store.sendComment(post.id)).toBe(true)
    expect(other.store.comments[0]!.replies.map((r) => r.body)).toEqual(['Wie schön!'])
    expect(other.store.commenter.replying).toBeNull()
  })

  it('answers a reply with „@Name“ under the same comment, and takes the mention back with ✕', async () => {
    const { ida, berit, clara } = await members()
    const post = await say(ida, 'all', 'Thema')
    const top = (await createFeed(berit.client).comment(post.id, newPostId(), 'Hallo')).data!
    await createFeed(clara.client).comment(post.id, newPostId(), 'Hi', { parentId: top, replyToId: null })
    const { store } = await opened(ida)
    await store.loadComments(post.id)
    const reply = store.comments[0]!.replies[0]!
    store.startReply(reply)
    expect(store.commenter.text).toBe('@Clara ')
    expect(store.commenter.replying).toMatchObject({ parentId: top, replyToId: reply.id })
    store.cancelReply()
    expect(store.commenter.text).toBe('')
    expect(store.commenter.replying).toBeNull()

    store.startReply(reply)
    store.setCommentText('@Clara Danke dir')
    expect(await store.sendComment(post.id)).toBe(true)
    expect(store.comments[0]!.replies.map((r) => r.body)).toEqual(['Hi', '@Clara Danke dir'])
  })

  it('edits a comment in the same bar, and a delete leaves a tombstone while replies hang below', async () => {
    const { ida, berit } = await members()
    const post = await say(ida, 'all', 'Wer liest mit?')
    const top = (await createFeed(berit.client).comment(post.id, newPostId(), 'Erster')).data!
    await createFeed(ida.client).comment(post.id, newPostId(), 'Antwort', { parentId: top, replyToId: null })
    const { store } = await opened(berit)
    await store.loadComments(post.id)

    store.startEditComment(store.comments[0]!)
    expect(store.commenter.text).toBe('Erster')
    store.setCommentText('Erster, verbessert')
    expect(await store.sendComment(post.id)).toBe(true)
    expect(store.comments[0]).toMatchObject({ body: 'Erster, verbessert', editedAt: expect.any(String) })
    expect(store.commenter.editing).toBeNull()

    store.ask({ kind: 'deleteComment', comment: store.comments[0]!, postId: post.id })
    expect(await store.confirmDeleteComment()).toBe(true)
    expect(store.comments[0]).toMatchObject({ deleted: true, body: '' })
    expect(store.comments[0]!.replies).toHaveLength(1)
  })

  it('reads again on feed.comment for the open post only, and drops a blocked member’s comments at once', async () => {
    const { ida, berit, clara } = await members()
    const post = await say(ida, 'all', 'Live')
    const { store } = await opened(ida)
    await store.loadComments(post.id)
    await createFeed(berit.client).comment(post.id, newPostId(), 'Von Berit')
    store.applyCommentEvent({ postId: 'another-post' })
    expect(store.comments).toHaveLength(0)
    store.applyCommentEvent({ postId: post.id })
    await vi.waitFor(() => expect(store.comments.map((c) => c.body)).toEqual(['Von Berit']))

    await createFeed(clara.client).comment(post.id, newPostId(), 'Von Clara')
    await store.loadComments(post.id)
    store.dropAuthor(berit.id)
    expect(store.comments.map((c) => c.body)).toEqual(['Von Clara'])
  })

  it('reports a comment through the safety flow, with its text', async () => {
    const { ida, berit } = await members()
    const post = await say(berit, 'all', 'Beitrag')
    const comment = (await createFeed(berit.client).comment(post.id, newPostId(), 'Meldenswert')).data!
    await opened(ida)
    const safety = useSafetyStore()
    safety.start({ memberId: berit.id, name: 'Berit Store', conversationId: null, commentId: comment })
    safety.askReport()
    safety.pick('spam')
    expect(await safety.sendReport()).toBe(true)
    const [filed] = await sql<{ excerpt: string; item_kind: string }>('select excerpt, item_kind from public.reports where comment_id = $1', [comment])
    expect(filed).toEqual({ excerpt: 'Meldenswert', item_kind: 'comment' })
  })
})
