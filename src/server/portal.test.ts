// Exercise the real migration and conditional writes against in-memory SQLite.
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { it, expect } from 'vitest'
import { sample, options, example } from '../logic/sample'
import { portal } from './portal'
import type { PrivateState } from '../portal/contracts'

function fixture() {
  const sql = new DatabaseSync(':memory:')
  sql.exec(readFileSync('migrations/0001_projects.sql', 'utf8'))
  // D1's first/run API wrapped around Node SQLite, with real bound queries.
  const binding = {
    prepare: (query: string) => ({
      bind: (...args: string[]) => ({
        first: async () => sql.prepare(query).get(...args) ?? null,
        run: async () => ({ meta: sql.prepare(query).run(...args) }),
      }),
    }),
  } as unknown as D1Database
  async function send(data: unknown, expected = 200) {
    const res = await portal(
      new Request('https://example.test/portal', {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'content-type': 'application/json' },
      }),
      binding,
    )
    const result = (await res.json()) as {
      project: PrivateState
      client: string
      freelancer: string
      error?: string
    }
    expect(res.status, result.error).toBe(expected)
    return result
  }
  async function make() {
    const { points } = sample()
    const draft = { message: example, points, options }
    const keys = await send(
      { action: 'create', draft, questions: ['When should the bakery open?'] },
      201,
    )
    const f = { role: 'freelancer', key: keys.freelancer }
    const c = { role: 'client', key: keys.client }
    async function get(auth: typeof f) {
      return (await send({ ...auth, action: 'get' })).project
    }
    async function update(auth: typeof f, data: object, expected = 200) {
      return (
        await send(
          { ...auth, version: (await get(auth)).version, ...data },
          expected,
        )
      ).project
    }
    return { f, c, get, update }
  }
  return { make, sql, send }
}
it('stores only hashes, opens on client read, and separates capabilities', async () => {
  const { make, sql, send } = fixture()
  const { f, c, get } = await make()
  expect(f.key).toMatch(/^[a-f0-9]{64}$/)
  expect(c.key).not.toBe(f.key)
  const row = JSON.stringify(sql.prepare('SELECT * FROM projects').get())
  expect(row).not.toContain(c.key)
  expect(row).not.toContain(f.key)
  expect((await get(f)).status).toBe('Not opened')
  const visible = await get(c)
  expect(visible.status).toBe('Waiting for client')
  for (const field of [
    'history',
    'pending',
    'points',
    'manual',
    'chosen',
    'later',
  ])
    expect(visible).not.toHaveProperty(field)
  await send({ ...f, key: c.key, action: 'get' }, 404)
  await send({ ...c, key: f.key, action: 'get' }, 404)
  await send({ ...c, version: visible.version, action: 'send' }, 403)
  await send({ ...f, version: visible.version, action: 'confirm' }, 403)
  await send({ ...c, action: 'get', includePrivate: true }, 400)
})
it('invalidates both links after expiry, withdrawal and deletion', async () => {
  const { make, sql, send } = fixture()
  for (const mode of ['expire', 'disable', 'delete']) {
    const { f, c, update } = await make()
    if (mode === 'expire') sql.exec('UPDATE projects SET expires=0')
    else await update(f, { action: mode })
    await send({ ...c, action: 'get' }, 410 + (mode === 'delete' ? -6 : 0))
    if (mode === 'expire' || mode === 'delete')
      await send({ ...f, action: 'get' }, mode === 'delete' ? 404 : 410)
    if (mode === 'disable') await update(f, { action: 'delete' })
  }
})
it('blocks stale approvals, keeps past answers private and requires confirmation', async () => {
  const { make, send } = fixture()
  const { f, c, get, update } = await make()
  const open = await get(c)
  const review = open.facts.map((p) => ({
    id: p.id,
    correct: true,
    comment: '',
  }))
  const answer = (value: string) => ({
    action: 'submit',
    submission: {
      review,
      choice: 'B',
      extra: '',
      request: '',
      answers: [{ id: open.questions[0].id, value }],
    },
  })
  await update(c, answer('soon'))
  const prev = await get(f)
  expect(prev.status).toBe('Client replied')
  const old = prev.pending.find((c) => c.newValue === 'soon')!
  expect(old.suggested).toMatch(/date/)
  await update(c, answer('20 January'))
  await send(
    {
      ...f,
      action: 'decide',
      change: old.id,
      decision: 'approve',
      version: prev.version,
    },
    409,
  )
  expect((await get(f)).chosen).toBeNull()
  await update(f, { action: 'send' }, 400)
  for (const change of (await get(f)).pending)
    await update(f, {
      action: 'decide',
      change: change.id,
      decision: 'approve',
    })
  expect((await get(f)).chosen).toBe('B')
  expect((await update(f, { action: 'send' })).status).toBe(
    'Waiting for final confirmation',
  )
  expect((await get(c)).final?.brief).toContain('20 January')
  expect((await update(c, { action: 'confirm' })).status).toBe('Confirmed')
  await update(c, answer('tomorrow'), 409)
})
it('has a real access budget even for invalid tokens', async () => {
  const { send } = fixture()
  for (let i = 0; i < 12; i++)
    await send({ role: 'client', key: '3'.repeat(64), action: 'get' }, 404)
  await send({ role: 'client', key: '3'.repeat(64), action: 'get' }, 429)
})
it('withdraws a stale proposed edit when the client switches back to the original fact', async () => {
  const { make } = fixture()
  const { f, c, update, get } = await make()
  const client = await get(c)
  const first = client.facts[0]
  const changed = (correct: boolean) => ({
    action: 'submit',
    submission: {
      review: client.facts.map((p) => ({
        id: p.id,
        correct: p.id !== first.id || correct,
        comment: p.id === first.id && !correct ? 'Only show the drinks' : '',
      })),
      answers: [{ id: client.questions[0].id, value: '20 January' }],
      choice: 'A',
      request: '',
      extra: 'Add a contact link',
    },
  })
  await update(c, changed(false))
  const old = (await get(f)).pending.find(
    (x) => x.newValue === 'Only show the drinks',
  )!
  expect(old).toBeDefined()
  const revised = changed(true)
  revised.submission.extra = 'Add a phone link'
  await update(c, revised)
  const state = await get(f)
  expect(
    state.pending.some(
      (p) => p.id === old.id || p.newValue === 'Add a contact link',
    ),
  ).toBe(false)
  expect(
    state.pending.filter((p) => p.newValue === 'Add a phone link'),
  ).toHaveLength(1)
  expect(state.history).toEqual([])
})
it('prevents an old manual message from answering a fresh follow-up', async () => {
  const { make } = fixture()
  const { f, update } = await make()
  const p = await update(f, { action: 'manual', reply: 'B' })
  await update(f, {
    action: 'decide',
    change: p.pending[0].id,
    decision: 'approve',
  })
  await update(f, {
    action: 'follow',
    target: p.questions[0].pointId,
    text: 'Which exact day will you open?',
  })
  await update(f, { action: 'send' }, 400)
})
it('handles neither, corrections, rejected changes and unknowns without a silent acceptance', async () => {
  const { make } = fixture()
  const { f, c, update, get } = await make()
  const p = await get(c)
  const review = p.facts.map((item, i) => ({
    id: item.id,
    correct: i !== 0,
    comment: i === 0 ? 'Leave out the menu' : '',
  }))
  const packet = {
    review,
    choice: 'neither',
    request: 'Only one contact form',
    extra: 'No chat',
    answers: [{ id: p.questions[0].id, value: "I'm not sure" }],
  }
  await update(c, { action: 'submit', submission: packet })
  const before = await get(f)
  expect(before.chosen).toBeNull()
  expect(before.pending.some((x) => x.newValue === 'Leave out the menu')).toBe(
    true,
  )
  for (const change of before.pending)
    await update(f, {
      action: 'decide',
      change: change.id,
      decision: change.newValue === 'No chat' ? 'reject' : 'approve',
    })
  const waiting = await update(f, { action: 'send' })
  expect(waiting.final?.brief).toContain('To be confirmed')
  expect(waiting.final?.brief).not.toContain('No chat')
  expect(waiting.final?.brief).toContain('Only one contact form')
  expect(waiting.chosen).toBeNull()
  await update(c, { action: 'wrong', text: 'The delivery date is wrong.' })
  const mismatch = await get(f)
  expect(mismatch.status).toBe('Needs your answer')
  expect(mismatch.final).toBeNull()
  const thread = mismatch.threads.at(-1)!
  await update(f, {
    action: 'answer',
    thread: thread.id,
    text: 'What date should we use?',
  })
  await update(f, {
    action: 'follow',
    target: p.questions[0].pointId,
    text: 'What exact day works?',
  })
  await update(c, { action: 'confirm' }, 400)
})
