import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ChatGroupHead from '~/components/chat/ChatGroupHead.vue'
import ChatSystemLine from '~/components/chat/ChatSystemLine.vue'
import InboxGroupFace from '~/components/inbox/InboxGroupFace.vue'
import type { GroupInfo } from '~/data/groups'
import { stubs } from './stubs'

/**
 * The group chat's own pieces (docs/plans/groups.md, g2): the head (face, title, the mono line) and a system line, worded
 * from the ids the database names: „Du“ / „dich“ for herself, a first name, „Gelöschtes Mitglied“ for a member who has gone,
 * „Ehemaliges Mitglied“ for one the group no longer lists. Rendered with the base's components stood in for.
 */

const ME = 'me'
const members = [
  { id: ME, name: 'Ida Beispiel' },
  { id: 'mira', name: 'Mira Schmidt' },
  { id: 'lena', name: 'Lena Brandt' },
]

const info = (over: Partial<GroupInfo> = {}): GroupInfo => ({
  kind: 'group',
  conversationId: 'g1',
  name: 'Krimi-Runde',
  photoUrl: null,
  book: null,
  sourcePostId: null,
  history: 'since_join',
  entryClosed: false,
  createdAt: '2027-05-03T10:00:00Z',
  role: 'member',
  mutedUntil: null,
  canManage: false,
  memberCount: 4,
  members: members.map((m) => ({ ...m, avatarUrl: null, role: 'member' as const, joinedAt: '2027-05-03T10:00:00Z' })),
  ...over,
})

const head = (over: Partial<GroupInfo> = {}) => mount(ChatGroupHead, { props: { info: info(over), me: ME }, global: { components: { ...stubs, InboxGroupFace } } })

describe('the group chat\'s head', () => {
  it('names the group and counts its members on the mono line', () => {
    const wrapper = head()
    expect(wrapper.get('[data-testid="chat.name"]').text()).toBe('Krimi-Runde')
    expect(wrapper.get('[data-testid="chat.stageMeta"]').text()).toBe('Gruppe · 4 Mitglieder')
  })

  it('says „Buddy-Read“ for a call\'s group, and draws its book\'s cover instead of faces', () => {
    const wrapper = head({ book: { title: 'Effi Briest', author: null, cover: 'https://c.test/effi.jpg', isbn: null }, memberCount: 6 })
    expect(wrapper.get('[data-testid="chat.stageMeta"]').text()).toBe('Buddy-Read · 6 Mitglieder')
    expect(wrapper.get('[data-testid="group.faceCover"]').attributes('data-cover')).toBe('https://c.test/effi.jpg')
  })

  it('says „1 Mitglied“ for a group of one', () => {
    expect(head({ memberCount: 1 }).get('[data-testid="chat.stageMeta"]').text()).toBe('Gruppe · 1 Mitglied')
  })

  it('draws two faces of the group by hand, never her own, in the head\'s size', () => {
    const wrapper = head()
    expect(wrapper.get('[data-testid="group.facePair"]').attributes('data-count')).toBe('2')
    expect(wrapper.findAll('[data-avatar]').map((a) => a.attributes('data-avatar'))).toEqual(['mira', 'lena'])
    expect(wrapper.get('[data-testid="group.face"]').classes()).toContain('face-head')
  })
})

const line = (props: { body: string; actorId?: string | null; subjectId?: string | null; book?: string | null; members?: typeof members }) =>
  mount(ChatSystemLine, { props: { actorId: null, subjectId: null, members, me: ME, ...props } })

describe('a system line', () => {
  it('says „dich“ when she is the one added, and „Du“ when she did it', () => {
    expect(line({ body: 'group_added', actorId: 'mira', subjectId: ME }).text()).toBe('Mira hat dich hinzugefügt.')
    expect(line({ body: 'group_added', actorId: ME, subjectId: 'lena' }).text()).toBe('Du hast Lena hinzugefügt.')
    expect(line({ body: 'group_removed', actorId: 'mira', subjectId: ME }).text()).toBe('Mira hat dich entfernt.')
    expect(line({ body: 'group_created', actorId: ME }).text()).toBe('Du hast die Gruppe erstellt.')
    expect(line({ body: 'group_joined', subjectId: ME }).text()).toBe('Du bist dazugekommen.')
  })

  it('says another member by her first name', () => {
    expect(line({ body: 'group_left', actorId: 'lena' }).text()).toBe('Lena hat die Gruppe verlassen.')
    expect(line({ body: 'group_admin', subjectId: 'mira' }).text()).toBe('Mira ist jetzt Admin.')
    expect(line({ body: 'group_renamed', actorId: 'mira' }).text()).toBe('Mira hat die Gruppe umbenannt.')
  })

  it('says „Gelöschtes Mitglied“ for a member who has gone (no id)', () => {
    expect(line({ body: 'group_added', actorId: null, subjectId: 'lena' }).text()).toBe('Gelöschtes Mitglied hat Lena hinzugefügt.')
    expect(line({ body: 'group_joined', subjectId: null }).text()).toBe('Gelöschtes Mitglied ist dazugekommen.')
  })

  it('says „Ehemaliges Mitglied“ for one the group no longer lists (she left or was removed)', () => {
    expect(line({ body: 'group_added', actorId: 'former', subjectId: 'lena' }).text()).toBe('Ehemaliges Mitglied hat Lena hinzugefügt.')
  })

  it('names a member who left (D8) with her name, from the members the page hands it', () => {
    const withFormer = [...members, { id: 'former', name: 'Greta Winter' }]
    expect(line({ body: 'group_left', actorId: 'former', members: withFormer }).text()).toBe('Greta hat die Gruppe verlassen.')
    expect(line({ body: 'group_removed', actorId: 'mira', subjectId: 'former', members: withFormer }).text()).toBe('Mira hat Greta entfernt.')
  })

  it('opens a call\'s group with its book', () => {
    expect(line({ body: 'call_group_created', actorId: 'mira', book: 'Effi Briest' }).text()).toBe(
      'Mira hat einen Gruppenchat für euer nächstes Buch eröffnet: Effi Briest.',
    )
  })

  it('draws nothing for a key it does not know', () => {
    expect(line({ body: 'group_from_the_future', actorId: 'mira' }).find('p').exists()).toBe(false)
  })

  it('is a quiet, centred line that is no bubble', () => {
    const wrapper = line({ body: 'call_gone' })
    expect(wrapper.element.tagName).toBe('P')
    expect(wrapper.classes()).toEqual(expect.arrayContaining(['text-center', 'text-caption', 'text-ink-faint']))
    expect(wrapper.attributes('data-testid')).toBe('chat.system')
  })
})
