import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { connectMembers } from './support/conversation'
import { completeMember, signUpMember, type Member } from './support/member'
import { createInviteCode, sql, uniqueEmail } from './support/stack'

/**
 * The two rules of a group that only two requests at the same moment can break (docs/plans/groups.md, G1; pgTAP
 * `chat_groups_test.sql` holds the rest, in one transaction, where nothing can run beside another): the cap of
 * 30 active members (D4) and the idempotent `create_group`. Both are serialised by an advisory lock; without it
 * the second request reads the same count as the first and both pass.
 */

describe('a group under two requests at once', () => {
  let ida: Member
  let berit: Member
  let nora: Member
  let group: string
  const made: string[] = []

  beforeAll(async () => {
    ida = await signUpMember('Ida Gruppe')
    berit = await signUpMember('Berit Gruppe')
    nora = await signUpMember('Nora Gruppe')
    for (const m of [ida, berit, nora]) await completeMember(m)
    await connectMembers(ida, berit)
    await connectMembers(ida, nora)

    // 28 more members, made as the database makes them (the pgTAP fixtures do the same), and a group of 29 around
    // Ida: one place left. The group is built over SQL: making 28 connections through the API would only be slow.
    const code = await createInviteCode({ maxUses: 40 })
    const fillers: string[] = []
    for (let i = 0; i < 28; i++) {
      const [row] = await sql<{ id: string }>(
        `insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
         values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $1,
                 jsonb_build_object('terms_accepted', true, 'invite_code', $2::text, 'name', $3::text), now(), now(), now())
         returning id`,
        [uniqueEmail('filler'), code, `Füller ${i}`],
      )
      fillers.push(row!.id)
    }
    await sql(
      `update public.profiles set birth_date = '1985-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731,
              genres = array['lyrik'], completed_at = now() where id = any($1::uuid[])`,
      [fillers],
    )
    const [conversation] = await sql<{ id: string }>(`insert into public.conversations (kind) values ('group') returning id`)
    group = conversation!.id
    made.push(group)
    await sql(
      `insert into public.chat_groups (conversation_id, title, history, created_by, client_id)
       values ($1, 'Volle Runde', 'since_join', $2, gen_random_uuid())`,
      [group, ida.id],
    )
    await sql(
      `insert into public.chat_group_members (conversation_id, member_id, role)
       select $1::uuid, $2::uuid, 'admin' union all select $1::uuid, unnest($3::uuid[]), 'member'`,
      [group, ida.id, fillers],
    )
  })

  afterAll(async () => {
    // The fixture users go with the run's sweep; a group has no owner to take it along.
    if (made.length > 0) await sql(`delete from public.conversations where id = any($1::uuid[])`, [made])
  })

  it('lets one of two adds into the last place through, and refuses the other as full', async () => {
    const active = async () =>
      Number(
        (await sql<{ n: string }>(
          `select count(*) as n from public.chat_group_members where conversation_id = $1 and left_at is null`,
          [group],
        ))[0]!.n,
      )
    expect(await active()).toBe(29)

    const [first, second] = await Promise.all([
      ida.client.rpc('add_group_members', { p_conversation: group, p_members: [berit.id] }),
      ida.client.rpc('add_group_members', { p_conversation: group, p_members: [nora.id] }),
    ])
    const failures = [first, second].filter((r) => r.error !== null)
    expect(failures).toHaveLength(1)
    expect(failures[0]!.error!.message).toBe('group_full')
    expect(await active()).toBe(30)
  })

  it('answers two creations with the same client id with one group', async () => {
    const clientId = crypto.randomUUID()
    const [first, second] = await Promise.all([
      ida.client.rpc('create_group', { p_title: 'Doppelt', p_members: [berit.id, nora.id], p_client_id: clientId }),
      ida.client.rpc('create_group', { p_title: 'Doppelt', p_members: [berit.id, nora.id], p_client_id: clientId }),
    ])
    expect(first.error).toBeNull()
    expect(second.error).toBeNull()
    expect(first.data).toBe(second.data)
    made.push(first.data as string)
    const [{ n }] = await sql<{ n: string }>(`select count(*) as n from public.chat_groups where created_by = $1 and client_id = $2`, [ida.id, clientId])
    expect(Number(n)).toBe(1)
  })
})
