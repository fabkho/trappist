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
