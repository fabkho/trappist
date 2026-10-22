import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import InboxGroupFace from '~/components/inbox/InboxGroupFace.vue'
import InboxGroupRow from '~/components/inbox/InboxGroupRow.vue'
import type { InboxGroup } from '~/data/inbox'
import { stubs } from './support/dom'

/**
 * A group's row in Friends (components/inbox/InboxGroupRow.vue, docs/plans/groups.md, g1): the face slot (picture, a call's
 * cover or two faces), the title instead of a name, „Mira: …“ before the last line, „Du: “ before hers, a muted group's mark,
 * the unread dot and the link's name („Gruppe Krimi-Runde, 3 ungelesen“, „99+ ungelesen“ at the cap). Rendered with the
 * base's components stood in for; the row and its face are the real files.
 */

const group = (over: Partial<InboxGroup> = {}): InboxGroup => ({
  kind: 'group',
  conversationId: 'g1',
  name: 'Krimi-Runde',
  photoUrl: null,
  bookCover: null,
  faces: [
    { id: 'm1', name: 'Mira Schmidt', avatarUrl: null },
    { id: 'm2', name: 'Lena Brandt', avatarUrl: null },
  ],
  memberCount: 3,
  lastMessage: { kind: 'text', preview: 'Mira: Wer hat den Täter erraten?', at: '2027-05-03T11:00:00Z', mine: false },
  last: null,
  unread: 0,
  muted: false,
  ...over,
})

const render = (conversation: InboxGroup) =>
  mount(InboxGroupRow, { props: { conversation }, global: { components: { ...stubs, InboxGroupFace } } })

describe('a group row', () => {
  it('shows the title as the link to the chat and the last line with its sender', () => {
    const row = render(group())
    const link = row.get('[data-testid="inbox.conversationLink"]')
    expect(link.text()).toBe('Krimi-Runde')
    expect(link.attributes('href')).toBe('/friends/g1')
    expect(row.get('[data-testid="inbox.conversationPreview"]').text()).toBe('Mira: Wer hat den Täter erraten?')
    expect(row.attributes('data-kind')).toBe('group')
    expect(row.attributes('data-conversation-id')).toBe('g1')
  })

  it('puts „Du: “ before her own line, and nothing before a system line', () => {
    const mine = render(group({ lastMessage: { kind: 'text', preview: 'Willkommen', at: '2027-05-03T11:00:00Z', mine: true } }))
    expect(mine.get('[data-testid="inbox.conversationPreview"]').text()).toBe('Du: Willkommen')
    const system = render(group({ lastMessage: { kind: 'system', preview: 'Mira hat dich hinzugefügt.', at: '2027-05-03T11:00:00Z', mine: false } }))
    expect(system.get('[data-testid="inbox.conversationPreview"]').text()).toBe('Mira hat dich hinzugefügt.')
  })

  it('says „Noch keine Nachricht“ for a group nobody wrote in', () => {
    expect(render(group({ lastMessage: null })).get('[data-testid="inbox.conversationPreview"]').text()).toBe('Noch keine Nachricht')
  })

  it('names the link with the unread count, and reads the cap as „99+“', () => {
    expect(render(group({ unread: 3 })).get('[data-testid="inbox.conversationLink"]').attributes('aria-label')).toBe('Gruppe Krimi-Runde, 3 ungelesen')
    expect(render(group({ unread: 99 })).get('[data-testid="inbox.conversationLink"]').attributes('aria-label')).toBe('Gruppe Krimi-Runde, 99 ungelesen')
    expect(render(group({ unread: 100 })).get('[data-testid="inbox.conversationLink"]').attributes('aria-label')).toBe('Gruppe Krimi-Runde, 99+ ungelesen')
    expect(render(group({ unread: 0 })).get('[data-testid="inbox.conversationLink"]').attributes('aria-label')).toBe('Gruppe Krimi-Runde')
  })

  it('draws the unread dot only when there is something unread, hidden from assistive tech', () => {
    expect(render(group({ unread: 0 })).find('[data-testid="inbox.unreadBadge"]').exists()).toBe(false)
    const dot = render(group({ unread: 4 })).get('[data-testid="inbox.unreadBadge"]')
    expect(dot.attributes('aria-hidden')).toBe('true')
  })

  it('marks a muted group with the bell-off mark and „stumm“ for a screen reader, and keeps its dot', () => {
    const row = render(group({ muted: true, unread: 2 }))
    const mark = row.get('[data-testid="inbox.muted"]')
    expect(mark.text()).toBe('stumm')
    expect(mark.get('svg').attributes('aria-hidden')).toBe('true')
    expect(row.attributes('data-muted')).toBe('true')
    expect(row.find('[data-testid="inbox.unreadBadge"]').exists()).toBe(true)
    expect(render(group()).find('[data-testid="inbox.muted"]').exists()).toBe(false)
  })

  it('opens the group\'s info from the face, a button of its own named for it', async () => {
    const row = render(group())
    const face = row.get('[data-testid="inbox.conversationAvatar"]')
    expect(face.element.tagName).toBe('BUTTON')
    expect(face.text()).toBe('Gruppeninfo zu Krimi-Runde öffnen')
    await face.trigger('click')
    expect(row.emitted('info')).toHaveLength(1)
  })

  it('has the time at the end of the row', () => {
    expect(render(group()).get('[data-testid="inbox.conversationTime"]').text()).not.toBe('')
  })
})

describe('what is in the face slot', () => {
  const face = (over: Record<string, unknown>) =>
    mount(InboxGroupFace, {
      props: { title: 'Krimi-Runde', faces: [{ id: 'm1', name: 'Mira Schmidt', avatarUrl: null }, { id: 'm2', name: 'Lena Brandt', avatarUrl: null }], ...over },
      global: { components: stubs },
    })

  it('is two faces on the diagonal for a group made by hand', () => {
    const wrapper = face({})
    const stack = wrapper.get('[data-testid="group.facePair"]')
    expect(stack.attributes('data-layout')).toBe('pair')
    expect(stack.attributes('data-count')).toBe('2')
    expect(wrapper.findAll('[data-avatar]').map((a) => a.attributes('data-avatar'))).toEqual(['m1', 'm2'])
  })

  it('is the book\'s cover for a call\'s group', () => {
    const wrapper = face({ cover: 'https://c.test/effi.jpg' })
    expect(wrapper.get('[data-testid="group.faceCover"]').attributes('data-cover')).toBe('https://c.test/effi.jpg')
    expect(wrapper.find('[data-testid="group.facePair"]').exists()).toBe(false)
  })

  it('is the group\'s own picture when it has one, before anything else', () => {
    const wrapper = face({ photoUrl: 'https://p.test/g.jpg', cover: 'https://c.test/effi.jpg' })
    expect(wrapper.get('[data-testid="group.facePhoto"]').attributes('src')).toBe('https://p.test/g.jpg')
    expect(wrapper.find('[data-testid="group.faceCover"]').exists()).toBe(false)
  })

  it('is decoration: hidden from assistive tech (the control around it carries the name)', () => {
    expect(face({}).attributes('aria-hidden')).toBe('true')
  })

  it('draws at most the first two faces', () => {
    const wrapper = face({ faces: [1, 2, 3].map((n) => ({ id: `m${n}`, name: `Mitglied ${n}`, avatarUrl: null })) })
    expect(wrapper.get('[data-testid="group.facePair"]').attributes('data-count')).toBe('2')
  })
})
