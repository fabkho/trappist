import { describe, expect, it } from 'vitest'
import {
  buildPayload,
  endpointAllowed,
  fromBase64Url,
  parseHosts,
  secretsMatch,
  toBase64Url,
  vapidJwks,
} from '../../supabase/functions/push/payload'
import { throwawayVapidKey } from './support/push'

// What the push function says (#18, supabase/functions/push/payload.ts): the
// German copy of docs/parity.md ("Push-Benachrichtigungen"), the address a tap
// opens, the tag, and where it may send at all. No stack needed.

const CONV = '0b8a7b0c-1111-4222-8333-444455556666'

describe('the payload', () => {
  it('a message: her first name, never the text, the chat', () => {
    expect(buildPayload({ kind: 'message', conversation_id: CONV, actor_first_name: 'Ida' })).toEqual({
      kind: 'message',
      title: 'Neue Nachricht',
      body: 'Ida hat dir geschrieben.',
      url: `/inbox/${CONV}`,
      tag: `chat:${CONV}`,
    })
  })

  it('a photo or a GIF: what it was, never the picture, the chat', () => {
    expect(buildPayload({ kind: 'message', conversation_id: CONV, actor_first_name: 'Ida', media: 'image' })).toMatchObject({
      title: 'Neue Nachricht',
      body: 'Ida hat dir ein Foto geschickt.',
      url: `/inbox/${CONV}`,
      tag: `chat:${CONV}`,
    })
    expect(buildPayload({ kind: 'message', conversation_id: CONV, actor_first_name: 'Ida', media: 'gif' }).body).toBe(
      'Ida hat dir ein GIF geschickt.',
    )
    expect(buildPayload({ kind: 'message', conversation_id: CONV, actor_first_name: null, media: 'gif' }).body).toBe(
      'Ein Mitglied hat dir ein GIF geschickt.',
    )
    expect(buildPayload({ kind: 'message', conversation_id: CONV, actor_first_name: 'Ida', media: 'voice' }).body).toBe(
      'Ida hat dir eine Sprachnachricht geschickt.',
    )
    // Only a message has a picture.
    expect(buildPayload({ kind: 'accept', conversation_id: CONV, actor_first_name: 'Ida', media: 'gif' }).body).toBe(
      'Ida hat deine Anfrage angenommen.',
    )
  })

  it('a book card: which kind it was, never the book or her words, the chat (G7)', () => {
    expect(buildPayload({ kind: 'message', conversation_id: CONV, actor_first_name: 'Mira', media: 'book_reading' })).toMatchObject({
      title: 'Neue Nachricht',
      body: 'Mira hat ihren Lesestand geteilt.',
      url: `/inbox/${CONV}`,
      tag: `chat:${CONV}`,
    })
    expect(buildPayload({ kind: 'message', conversation_id: CONV, actor_first_name: 'Mira', media: 'book_finished' }).body).toBe(
      'Mira hat ein Buch beendet.',
    )
    expect(buildPayload({ kind: 'message', conversation_id: CONV, actor_first_name: null, media: 'book_quote' }).body).toBe(
      'Ein Mitglied hat eine Stelle geteilt.',
    )
  })

  it('a request: the inbox, and the newest request replaces an older one', () => {
    expect(buildPayload({ kind: 'request', conversation_id: null, actor_first_name: 'Mia' })).toEqual({
      kind: 'request',
      title: 'Neue Anfrage',
      body: 'Mia möchte sich mit dir verbinden.',
      url: '/inbox',
      tag: 'request',
    })
  })

  it('an accept: the chat the accept opened', () => {
    expect(buildPayload({ kind: 'accept', conversation_id: CONV, actor_first_name: 'Nina' })).toEqual({
      kind: 'accept',
      title: 'Anfrage angenommen',
      body: 'Nina hat deine Anfrage angenommen.',
      url: `/inbox/${CONV}`,
      tag: `chat:${CONV}`,
    })
    expect(buildPayload({ kind: 'accept', conversation_id: null, actor_first_name: null })).toMatchObject({
      body: 'Ein Mitglied hat deine Anfrage angenommen.',
      url: '/inbox',
      tag: 'accept',
    })
  })
})

describe('a group\'s notifications (G5)', () => {
  const POST = '5b1f3c2a-1111-4222-8333-444455556666'
  const group = (over: Record<string, unknown> = {}) =>
    buildPayload({ kind: 'group_message', conversation_id: CONV, actor_first_name: 'Mira', group_title: 'Krimi-Runde', ...over } as never)

  it('a message: the group\'s name as the title, the sender and the kind, never the text', () => {
    expect(group()).toEqual({
      kind: 'group_message',
      title: 'Krimi-Runde',
      body: 'Mira hat geschrieben.',
      url: `/friends/${CONV}`,
      tag: `chat:${CONV}`,
    })
  })

  it('a photo, a GIF, a recording: said into the group, without „dir“', () => {
    expect(group({ media: 'image' }).body).toBe('Mira hat ein Foto geschickt.')
    expect(group({ media: 'gif' }).body).toBe('Mira hat ein GIF geschickt.')
    expect(group({ media: 'voice' }).body).toBe('Mira hat eine Sprachnachricht geschickt.')
  })

  it('a book card: which kind it was, never the book or her words', () => {
    expect(group({ media: 'book_reading' }).body).toBe('Mira hat ihren Lesestand geteilt.')
    expect(group({ media: 'book_finished' }).body).toBe('Mira hat ein Buch beendet.')
    expect(group({ media: 'book_quote' }).body).toBe('Mira hat eine Stelle geteilt.')
    expect(group({ media: 'book_quote', group_title: null }).title).toBe('Gruppe')
  })

  it('a member who has gone is „Ein Mitglied“; a group without a name has a fallback title', () => {
    expect(group({ actor_first_name: null, group_title: '  ' })).toMatchObject({ title: 'Gruppe', body: 'Ein Mitglied hat geschrieben.' })
  })

  it('being added: „Neue Gruppe“, the group named in the sentence, the chat', () => {
    expect(group({ kind: 'group_added' })).toEqual({
      kind: 'group_added',
      title: 'Neue Gruppe',
      body: 'Mira hat dich zur Gruppe „Krimi-Runde“ hinzugefügt.',
      url: `/friends/${CONV}`,
      tag: `chat:${CONV}`,
    })
    expect(group({ kind: 'group_added', group_title: null }).body).toBe('Mira hat dich zu einer Gruppe hinzugefügt.')
  })

  it('an invitation: the book\'s title as the title, the call with the prompt on a tap, the chat\'s tag', () => {
    expect(group({ kind: 'group_invite', group_title: 'Effi Briest', post_id: POST })).toEqual({
      kind: 'group_invite',
      title: 'Effi Briest',
      body: 'Mira hat einen Gruppenchat für euer nächstes Buch eröffnet. Magst du beitreten?',
      url: `/feed/${POST}?gruppenchat`,
      tag: `chat:${CONV}`,
    })
    // The call is gone: the chat is what is left to open.
    expect(group({ kind: 'group_invite', group_title: 'Effi Briest', post_id: null }).url).toBe(`/friends/${CONV}`)
  })
})

describe('an answer in a buddy read (G11, D22)', () => {
  const READ = '9d1f3c2a-1111-4222-8333-444455556666'
  const reply = (over: Record<string, unknown> = {}) =>
    buildPayload({
      kind: 'chapter_reply',
      conversation_id: CONV,
      actor_first_name: 'Lena',
      chapter: { buddy_read_id: READ, position: 7, kind: 'chapter', book_title: 'Effi Briest' },
      ...over,
    } as never)

  it('the book and the chapter as the title, who answered, never the words; the tap opens the thread', () => {
    expect(reply()).toEqual({
      kind: 'chapter_reply',
      title: 'Effi Briest · Kapitel 7',
      body: 'Lena hat dir geantwortet.',
      url: `/friends/${CONV}/lesen/${READ}/7`,
      tag: `chapter:${READ}:7`,
    })
  })

  it('a custom chapter is named by its title, not by its position', () => {
    const custom = reply({ chapter: { buddy_read_id: READ, position: 1, kind: 'chapter', book_title: 'Effi Briest', title: 'Prolog' } })
    expect(custom.title).toBe('Effi Briest · Prolog')
    expect(custom.url).toBe(`/friends/${CONV}/lesen/${READ}/1`)
    expect(reply({ chapter: { buddy_read_id: READ, position: 4, kind: 'chapter', book_title: 'Effi Briest', title: 'Kapitel 3' } }).title).toBe('Effi Briest · Kapitel 3')
  })

  it('„Das ganze Buch“ has no number', () => {
    expect(reply({ chapter: { buddy_read_id: READ, position: 23, kind: 'end', book_title: 'Effi Briest' } }).title).toBe('Effi Briest · Das ganze Buch')
  })

  it('a read the database no longer names: the chat is what is left to open', () => {
    expect(reply({ chapter: null })).toEqual({
      kind: 'chapter_reply',
      title: 'Buddy-Read',
      body: 'Lena hat dir geantwortet.',
      url: `/friends/${CONV}`,
      tag: `chat:${CONV}`,
    })
  })

  it('a member who has gone is „Ein Mitglied“', () => {
    expect(reply({ actor_first_name: null }).body).toBe('Ein Mitglied hat dir geantwortet.')
  })
})

describe('the Feed\'s notifications', () => {
  const POST = '5b1f3c2a-1111-4222-8333-444455556666'

  it('a comment and a reply open the post and share its tag, never the text', () => {
    expect(buildPayload({ kind: 'feed_comment', conversation_id: null, post_id: POST, actor_first_name: 'Anna' })).toEqual({
      kind: 'feed_comment',
      title: 'Neuer Kommentar',
      body: 'Anna hat deinen Beitrag kommentiert.',
      url: `/feed/${POST}`,
      tag: `post:${POST}`,
    })
    expect(buildPayload({ kind: 'feed_reply', conversation_id: null, post_id: POST, actor_first_name: 'Berit' })).toEqual({
      kind: 'feed_reply',
      title: 'Neue Antwort',
      body: 'Berit hat dir geantwortet.',
      url: `/feed/${POST}`,
      tag: `post:${POST}`,
    })
  })

  it('a reaction has its own tag, so the newest replaces the older', () => {
    expect(buildPayload({ kind: 'feed_reaction', conversation_id: null, post_id: POST, actor_first_name: 'Clara' })).toEqual({
      kind: 'feed_reaction',
      title: 'Neue Reaktion',
      body: 'Clara hat auf deinen Beitrag reagiert.',
      url: `/feed/${POST}`,
      tag: `react:${POST}`,
    })
  })

  it('the Orga\'s mail news: no name, the Protokoll, one tag per sort (docs/plans/mail-fallback.md)', () => {
    const d = { conversation_id: null, post_id: null, actor_first_name: null }
    expect(buildPayload({ ...d, kind: 'orga_mail_cap' })).toEqual({
      kind: 'orga_mail_cap',
      title: 'Orga',
      body: 'Anmelde-Mail: Resend-Limit erreicht, Brevo hat übernommen',
      url: '/orga/protokoll',
      tag: 'orga_mail_cap',
    })
    expect(buildPayload({ ...d, kind: 'orga_mail_fallback' })).toMatchObject({
      body: 'Anmelde-Mail: Resend hat nicht gesendet, Brevo hat übernommen',
      url: '/orga/protokoll',
    })
    expect(buildPayload({ ...d, kind: 'orga_mail_failed' })).toMatchObject({
      body: 'Anmelde-Mail konnte nicht gesendet werden',
      tag: 'orga_mail_failed',
    })
  })

  it('the Orga\'s birthdays: first names and the age, the Geburtstage, one tag', () => {
    const d = { kind: 'birthday' as const, conversation_id: null, post_id: null, actor_first_name: null }
    expect(buildPayload({ ...d, birthdays: [{ first_name: 'Mira', age: 34 }] })).toEqual({
      kind: 'birthday',
      title: 'Geburtstag heute',
      body: 'Mira wird 34',
      url: '/orga/geburtstage',
      tag: 'birthday',
    })
    // The age only when the database gave it; a name it no longer has is „Ein Mitglied“.
    expect(buildPayload({ ...d, birthdays: [{ first_name: 'Mira', age: null }] }).body).toBe('Mira hat heute Geburtstag')
    expect(buildPayload({ ...d, birthdays: [{ first_name: null, age: 30 }] }).body).toBe('Ein Mitglied wird 30')
    // Several: no ages, up to three names, then „n weitere“.
    const two = buildPayload({ ...d, birthdays: [{ first_name: 'Mira', age: 34 }, { first_name: 'Jonas', age: 29 }] })
    expect(two).toMatchObject({ title: 'Geburtstage heute', body: 'Mira und Jonas haben heute Geburtstag' })
    const three = [{ first_name: 'Mira', age: 34 }, { first_name: 'Jonas', age: 29 }, { first_name: 'Lena', age: 41 }]
    expect(buildPayload({ ...d, birthdays: three }).body).toBe('Mira, Jonas und Lena haben heute Geburtstag')
    expect(buildPayload({ ...d, birthdays: [...three, { first_name: 'Kai', age: 20 }, { first_name: 'Ute', age: 22 }] }).body).toBe(
      'Mira, Jonas, Lena und 2 weitere haben heute Geburtstag',
    )
    // An older database names nobody: still a push that opens the Geburtstage.
    expect(buildPayload(d)).toMatchObject({ title: 'Geburtstag heute', body: 'Heute hat jemand Geburtstag.', url: '/orga/geburtstage' })
    // Nothing of a birth date but the age: no year, no day in the payload.
    expect(JSON.stringify(buildPayload({ ...d, birthdays: three }))).not.toMatch(/19\d\d|20\d\d/)
  })

  it('an announcement and a friend\'s post: one tag each for the whole feed', () => {
    expect(buildPayload({ kind: 'feed_pinned', conversation_id: null, post_id: POST, actor_first_name: 'Nina' })).toEqual({
      kind: 'feed_pinned',
      title: 'Neue Ankündigung',
      body: 'Nina hat etwas angepinnt.',
      url: `/feed/${POST}`,
      tag: 'pinned',
    })
    expect(buildPayload({ kind: 'feed_friend_post', conversation_id: null, post_id: POST, actor_first_name: 'Anna' })).toMatchObject({
      title: 'Neuer Beitrag',
      body: 'Anna hat etwas gepostet.',
      tag: 'friend-post',
    })
    expect(buildPayload({ kind: 'feed_poll_ended', conversation_id: null, post_id: POST, actor_first_name: 'Eva' })).toMatchObject({
      title: 'Umfrage beendet',
      body: 'Die Umfrage von Eva ist beendet. Das Ergebnis steht fest.',
      url: `/feed/${POST}`,
      tag: `poll:${POST}`,
    })
    // The creator hears of her own poll: no name, the same tag.
    expect(buildPayload({ kind: 'feed_poll_ended', conversation_id: null, post_id: POST, actor_first_name: 'Eva', own: true })).toMatchObject({
      body: 'Deine Umfrage ist beendet. Das Ergebnis steht fest.',
      tag: `poll:${POST}`,
    })
  })

  it('without a post (an older database) the tap opens the Feed, and a missing name reads as a member', () => {
    expect(buildPayload({ kind: 'feed_comment', conversation_id: null, actor_first_name: null })).toMatchObject({
      body: 'Ein Mitglied hat deinen Beitrag kommentiert.',
      url: '/feed',
    })
  })
})

describe('where the function sends', () => {
  it('only to the push services the privacy policy names, over https', () => {
    for (const ok of [
      'https://web.push.apple.com/QGuQ',
      'https://fcm.googleapis.com/fcm/send/abc',
      'https://updates.push.services.mozilla.com/wpush/v2/x',
    ]) {
      expect(endpointAllowed(ok), ok).toBe(true)
    }
    for (const no of [
      'http://fcm.googleapis.com/fcm/send/abc',
      'https://kong:8000/rest/v1/',
      'https://evil.example/fcm.googleapis.com',
      'https://fcm.googleapis.com.evil.example/x',
      'https://wns2-par02p.notify.windows.com/w/?token=x', // not named in the privacy policy
      'kein URL',
    ]) {
      expect(endpointAllowed(no), no).toBe(false)
    }
  })

  it('and to hosts a local test names (PUSH_EXTRA_ENDPOINT_HOSTS), also over http', () => {
    const hosts = parseHosts(' host.docker.internal , ')
    expect(hosts).toEqual(['host.docker.internal'])
    expect(endpointAllowed('http://host.docker.internal:4711/x', hosts)).toBe(true)
    expect(endpointAllowed('http://host.docker.internal:4711/x')).toBe(false)
  })
})

describe('the keys and the secret', () => {
  it('reads a VAPID pair as web-push prints it', async () => {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign'])) as CryptoKeyPair
    const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
    const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey)
    const jwks = vapidJwks(toBase64Url(raw), jwk.d!)
    expect(jwks.privateKey).toMatchObject({ kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, d: jwk.d })
    await expect(crypto.subtle.importKey('jwk', jwks.privateKey, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])).resolves.toBeTruthy()
    expect(() => vapidJwks(throwawayVapidKey(), 'zu-kurz')).toThrow(/private key/)
    expect(toBase64Url(fromBase64Url(toBase64Url(raw)))).toBe(toBase64Url(raw))
  })

  it('compares the shared secret', async () => {
    expect(await secretsMatch('local-push-webhook-secret', 'local-push-webhook-secret')).toBe(true)
    expect(await secretsMatch('local-push-webhook-secreT', 'local-push-webhook-secret')).toBe(false)
    expect(await secretsMatch('', '')).toBe(false)
  })
})
