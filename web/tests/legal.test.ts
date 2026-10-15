import { describe, expect, it } from 'vitest'
import { isLegalSlug, LEGAL_DOCUMENTS, LEGAL_SLUGS, legalDate } from '../app/content/legal'
import { parseInline, parseMarkdown, plainText } from '../app/content/legal/markdown'

// The legal pages (#22): the bundled texts and the small Markdown reader that
// draws them. No stack needed; it runs with the suite.

describe('parseMarkdown', () => {
  it('reads headings, paragraphs with their line breaks, and lists', () => {
    const blocks = parseMarkdown(
      ['# Titel', '', 'Erste Zeile', 'Zweite Zeile', '', '## Teil', '- eins', '- zwei', '  weiter', 'Danach'].join('\n'),
    )
    expect(blocks.map((b) => b.type)).toEqual(['heading', 'paragraph', 'heading', 'list', 'paragraph'])
    expect(blocks[0]).toMatchObject({ type: 'heading', level: 1 })
    const paragraph = blocks[1]!
    expect(paragraph.type === 'paragraph' && paragraph.lines.map(plainText)).toEqual(['Erste Zeile', 'Zweite Zeile'])
    const list = blocks[3]!
    expect(list.type === 'list' && list.items.map(plainText)).toEqual(['eins', 'zwei weiter'])
  })

  it('marks bold, links and placeholders inline', () => {
    expect(parseInline('**Fett** bei [Supabase](https://supabase.com) für [Name der Betreiberin].')).toEqual([
      { kind: 'strong', text: 'Fett' },
      { kind: 'text', text: ' bei ' },
      { kind: 'link', text: 'Supabase', href: 'https://supabase.com' },
      { kind: 'text', text: ' für ' },
      { kind: 'placeholder', text: '[Name der Betreiberin]' },
      { kind: 'text', text: '.' },
    ])
  })
})

describe('the legal documents', () => {
  it('are the three pages, each with its own title first', () => {
    expect(LEGAL_SLUGS).toEqual(['datenschutz', 'nutzungsbedingungen', 'impressum'])
    for (const slug of LEGAL_SLUGS) {
      const doc = LEGAL_DOCUMENTS[slug]
      expect(doc.blocks[0]).toMatchObject({ type: 'heading', level: 1 })
      expect(doc.blocks.length).toBeGreaterThan(3)
      expect(doc.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    }
    expect(isLegalSlug('impressum')).toBe(true)
    expect(isLegalSlug('agb')).toBe(false)
  })

  it('a final text has no placeholder left; a draft says it is one', () => {
    for (const slug of LEGAL_SLUGS) {
      const doc = LEGAL_DOCUMENTS[slug]
      const placeholders = /\[[^\]]+\](?!\()/.test(doc.markdown)
      if (doc.draft) expect(placeholders, `${slug} is a draft with placeholders`).toBe(true)
      else expect(placeholders, `${slug} is final but still has a [placeholder]`).toBe(false)
    }
  })

  it('the privacy policy names what the app really uses', () => {
    const text = LEGAL_DOCUMENTS.datenschutz.markdown
    for (const name of ['Supabase', 'Frankfurt', 'Geoapify', 'OpenFreeMap', 'Kein Tracking', 'Meine Daten exportieren', 'Konto löschen', 'Gelöschtes Mitglied',
      // Push notifications (#18): the three push services, the encryption, how to switch it off.
      'Push-Benachrichtigungen', 'Apple', 'Google', 'Mozilla', 'RFC 8291', 'Auf diesem Gerät ausschalten',
      // Photos and GIFs in the chat: KLIPY, and what the phone itself sends to it.
      'Kikliko, Inc.', 'KLIPY', 'deine IP-Adresse', 'Hashwert', 'Foto entfernt',
      // The book search: both catalogues, and that only the typed words reach them.
      'Apple Inc.', 'Open Library', 'Internet Archive', 'nur die Wörter, die du in das Titelfeld tippst',
      // Covers and posters kept with the book: copied by our server, from where, and that nobody else's phone asks.
      'Titelbilder und Plakate', 'Wikimedia Foundation', 'in unseren Speicher bei Supabase',
      // Optional „Mehr über dich“ fields (round 8).
      'dein Lese-Format', 'die Höhe deines SuBs', 'deine Haustiere', 'eine Stadt, in der du gern mal für eine Zeit leben würdest', 'ein Buch, das du jedem empfehlen würdest', 'von denen du jedes Buch ungesehen kaufst',
      // The author search behind Auto-Buy-Autor:innen: Open Library again, only the typed words, from our server.
      'Autorensuche', 'in das Namensfeld tippst',
      // The Orga sees who is connected with whom (accepted ones only), never requests or messages.
      'wer mit wem verbunden ist', 'Offene und abgelehnte Anfragen',
      // The Feed: what is stored, who sees an „Alle“ and a „Nur Freunde“ post, what the Orga sees and can do.
      'Beiträge im Feed', 'Ein Beitrag für „Nur Freunde“', 'nie öffentlich im Netz', 'Sie kann Beiträge anpinnen, ausblenden und löschen', 'Kommentare ausblenden und löschen', 'Ida hat deinen Beitrag kommentiert', 'Kommentar gelöscht']) {
      expect(text).toContain(name)
    }
  })

  it('dates the text in German', () => {
    expect(legalDate('2026-10-03')).toBe('3. Oktober 2026')
  })
})
