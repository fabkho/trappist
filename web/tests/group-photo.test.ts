import { beforeAll, describe, expect, it } from 'vitest'
import { GROUP_PHOTO_BUCKET, groupFacePath, newGroupPhotoPath } from '@/data/groupPhoto'
import { createGroups } from '@/data/groups'
import { createInbox } from '@/data/inbox'
import { connectMembers, makeGroup } from './support/conversation'
import { completeMember, signUpMember, type Member } from './support/member'
import { tinyJpeg } from './support/photo'
import { sql } from './support/stack'

/**
 * The group's picture through the data layer the screens use (docs/plans/groups.md, G9): an admin uploads the photo and its
 * face into the group's folder and `set_group_photo` points the group at them; every member's list and info sheet get a
 * signed URL of the face (one call for all of a list's groups); a member who left reads nothing; replacing or removing
 * queues the old pair. The rules themselves are pgTAP's (`chat_group_photos_test.sql`); this proves the client's path.
 */

describe('the names of a group picture (pure)', () => {
  const conversation = '9f1c2f3e-0000-4000-8000-000000000001'

  it('names the picture after its time and the face next to it', () => {
    expect(newGroupPhotoPath(conversation, 1789000000000)).toBe(`${conversation}/photo-1789000000000.jpg`)
    expect(groupFacePath(`${conversation}/photo-1789000000000.jpg`)).toBe(`${conversation}/photo-1789000000000-256.jpg`)
  })

  it('knows no face of a face, of another bucket or of nothing', () => {
    expect(groupFacePath(`${conversation}/photo-1789000000000-256.jpg`)).toBeNull()
    expect(groupFacePath(`${conversation}/avatar.jpg`)).toBeNull()
    expect(groupFacePath('books/aa.jpg')).toBeNull()
    expect(groupFacePath(null)).toBeNull()
    expect(groupFacePath(undefined)).toBeNull()
  })
})

async function member(name: string): Promise<Member> {
  const m = await signUpMember(name)
  await completeMember(m)
  return m
}

describe('a group picture, uploaded by an admin and read by the members', () => {
  let ida: Member
  let berit: Member
  let clara: Member
  let group: string
  let first: string

  beforeAll(async () => {
    ida = await member('Ida Bild')
    berit = await member('Berit Bild')
    clara = await member('Clara Bild')
    await connectMembers(ida, berit)
    await connectMembers(ida, clara)
    group = await makeGroup(ida, [berit, clara], 'Bild-Runde')
  })

  it('refuses a member who is no admin, and takes her objects back', async () => {
    const answer = await createGroups(berit.client).setPhoto(group, tinyJpeg(), { face: tinyJpeg() })
    expect(answer.error).not.toBeNull()
    const left = await sql<{ n: number }>(`select count(*)::int as n from storage.objects where bucket_id = '${GROUP_PHOTO_BUCKET}' and name like '${group}/%'`)
    expect(left[0]!.n).toBe(0)
  })

  it('refuses a picture whose face cannot be made', async () => {
    const answer = await createGroups(ida.client).setPhoto(group, tinyJpeg(), { face: null })
    expect(answer.error).toBe('Dieses Bild können wir nicht als Gruppenbild nehmen. Bitte wähle ein anderes.')
  })

  it('stores the photo and its face, points the group at them and says so in the thread', async () => {
    const answer = await createGroups(ida.client).setPhoto(group, tinyJpeg(), { face: tinyJpeg(), now: 1789000000000 })
    expect(answer.error).toBeNull()
    first = answer.data!
    expect(first).toBe(`${group}/photo-1789000000000.jpg`)
    const names = await sql<{ name: string }>(`select name from storage.objects where bucket_id = '${GROUP_PHOTO_BUCKET}' and name like '${group}/%' order by name`)
    expect(names.map((r) => r.name).sort()).toEqual([`${group}/photo-1789000000000-256.jpg`, first])
    const lines = await sql<{ n: number }>(`select count(*)::int as n from messages where conversation_id = '${group}' and body = 'group_photo'`)
    expect(lines[0]!.n).toBe(1)
  })

  it('signs the face for every member, in the info sheet and in one call for the list', async () => {
    for (const reader of [ida, berit, clara]) {
      const info = (await createGroups(reader.client).info(group)).data!
      expect(info.photoPath).toBe(first)
      expect(info.photoUrl).toContain(`/storage/v1/object/sign/${GROUP_PHOTO_BUCKET}/${group}/photo-1789000000000-256.jpg`)
      const response = await fetch(info.photoUrl!)
      expect(response.status).toBe(200)
      expect(response.headers.get('content-type')).toContain('image/jpeg')

      const inbox = (await createInbox(reader.client).inbox()).data!
      const row = inbox.conversations.find((c) => c.kind === 'group' && c.conversationId === group)
      expect(row).toMatchObject({ kind: 'group', photoUrl: expect.stringContaining(`/${group}/photo-1789000000000-256.jpg`) })
    }
  })

  it('signs nothing for a stranger', async () => {
    const stranger = await member('Stefan Fremd')
    const urls = await createGroups(stranger.client).photoUrls([first])
    expect(urls).toEqual({})
  })

  it('replaces it: the new pair is read, the old one is queued for the sweep', async () => {
    const second = (await createGroups(ida.client).setPhoto(group, tinyJpeg(), { face: tinyJpeg(), now: 1789000001000 })).data!
    expect((await createGroups(berit.client).info(group)).data!.photoPath).toBe(second)
    const trash = await sql<{ path: string }>(`select path from chat_media_trash where bucket = '${GROUP_PHOTO_BUCKET}' and path like '${group}/%' order by path`)
    expect(trash.map((r) => r.path).sort()).toEqual([`${group}/photo-1789000000000-256.jpg`, first])
  })

  it('lets a member who left read nothing more', async () => {
    const info = (await createGroups(clara.client).info(group)).data!
    expect((await createGroups(clara.client).leave(group)).error).toBeNull()
    expect(await createGroups(clara.client).photoUrls([info.photoPath!])).toEqual({})
  })

  it('takes the picture away: the group is back to its faces', async () => {
    expect((await createGroups(ida.client).removePhoto(group)).error).toBeNull()
    const info = (await createGroups(berit.client).info(group)).data!
    expect(info.photoPath).toBeNull()
    expect(info.photoUrl).toBeNull()
    expect((await createGroups(berit.client).removePhoto(group)).error).toBe('Das dürfen nur Admins.')
  })
})
