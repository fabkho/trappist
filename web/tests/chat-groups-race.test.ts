import { Client as PgClient } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { connectMembers } from './support/conversation'
import { completeMember, signUpMember, type Member } from './support/member'
import { createInviteCode, sql, stack, uniqueEmail } from './support/stack'

/**
 * The rules of a group that only two requests at the same moment can break (docs/plans/groups.md, G1; pgTAP
 * `chat_groups_test.sql` holds the rest, in one transaction, where nothing can run beside another): the cap of
 * 30 active members (D4), the idempotent `create_group`, the daily limit of added members across two groups, and a
 * message of a member who is being removed. Each is serialised by an advisory lock; without it the second request
 * reads the same state as the first and both pass.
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

describe('the daily limit of added members, across two groups at once', () => {
  let admin: Member
  let [a, b, c, d]: Member[] = []
  const made: string[] = []

  beforeAll(async () => {
    admin = await signUpMember('Vera Limit')
    ;[a, b, c, d] = await Promise.all(['Anna', 'Bea', 'Cora', 'Dana'].map((n) => signUpMember(`${n} Limit`)))
    for (const m of [admin, a!, b!, c!, d!]) await completeMember(m)
    for (const m of [a!, b!, c!, d!]) await connectMembers(admin, m)
  })

  afterAll(async () => {
    if (made.length > 0) await sql(`delete from public.conversations where id = any($1::uuid[])`, [made])
  })

  it('lets one of two adds into two different groups through when one place of the 60 is left', async () => {
    const g1 = await admin.client.rpc('create_group', { p_title: 'Eins', p_members: [a!.id, b!.id], p_client_id: crypto.randomUUID() })
    const g2 = await admin.client.rpc('create_group', { p_title: 'Zwei', p_members: [a!.id, b!.id], p_client_id: crypto.randomUUID() })
    expect(g1.error).toBeNull()
    expect(g2.error).toBeNull()
    made.push(g1.data as string, g2.data as string)
    // 4 used by the two groups; 55 more makes 59. Each add alone passes the limit, the two together do not.
    await sql(`insert into public.chat_group_rate_log (actor_id, kind, n) values ($1, 'add', 55)`, [admin.id])

    const [first, second] = await Promise.all([
      admin.client.rpc('add_group_members', { p_conversation: g1.data, p_members: [c!.id] }),
      admin.client.rpc('add_group_members', { p_conversation: g2.data, p_members: [d!.id] }),
    ])
    const failures = [first, second].filter((r) => r.error !== null)
    expect(failures).toHaveLength(1)
    expect(failures[0]!.error!.message).toBe('group_rate_limited')
  })
})

describe('a message of a member who is being removed', () => {
  let ida: Member
  let berit: Member
  let clara: Member
  let group: string
  const db = new PgClient({ connectionString: stack.dbUrl })

  beforeAll(async () => {
    ida = await signUpMember('Ida Weg')
    berit = await signUpMember('Berit Weg')
    clara = await signUpMember('Clara Weg')
    for (const m of [ida, berit, clara]) await completeMember(m)
    await connectMembers(ida, berit)
    await connectMembers(ida, clara)
    const made = await ida.client.rpc('create_group', { p_title: 'Weg', p_members: [berit.id, clara.id], p_client_id: crypto.randomUUID() })
    expect(made.error).toBeNull()
    group = made.data as string
    await db.connect()
  })

  afterAll(async () => {
    await db.end()
    await sql(`delete from public.conversations where id = $1`, [group])
  })

  it('is refused when it passed the gate before the removal committed', async () => {
    // Ida's removal runs and stays open: it holds the conversation's lock (its system line) until the commit.
    await db.query('begin')
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: ida.id, role: 'authenticated' })])
    await db.query('select public.remove_group_member($1, $2)', [group, berit.id])

    // Berit's message sees her as a member (the removal is not committed), and waits for the lock.
    // The builder is lazy: it only goes out when awaited, so it is awaited inside a promise of its own.
    const sending = (async () => await berit.client.rpc('send_message', { p_conversation: group, p_body: 'Noch eine Sache', p_client_id: crypto.randomUUID() }))()
    let waiting = 0
    for (let i = 0; i < 100 && waiting === 0; i++) {
      await new Promise((r) => setTimeout(r, 50))
      const [row] = await sql<{ n: string }>(`select count(*) as n from pg_locks where locktype = 'advisory' and not granted`)
      waiting = Number(row!.n)
    }
    expect(waiting).toBeGreaterThan(0)

    await db.query('commit')
    const sent = await sending
    expect(sent.error?.message).toBe('message_conversation_unavailable')
    const [{ n }] = await sql<{ n: string }>(`select count(*) as n from public.messages where conversation_id = $1 and sender_id = $2`, [group, berit.id])
    expect(Number(n)).toBe(0)
  })
})
