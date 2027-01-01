// Exercise the real migration and conditional writes against in-memory SQLite.
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { it, expect } from 'vitest'
import { sample, options, example } from '../logic/sample'
import { portal } from './portal'
import { splitRequest, type PrivateState } from '../portal/contracts'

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
  await update(f, { action: 'send' }, 400)
  await update(c, { action: 'confirm' }, 400)
  expect((await get(f)).chosen).toBeNull()
  await update(f, {
    action: 'revise',
    additions: ['Email receipt', 'SMS receipt'],
  })
  await update(c, {
    action: 'submit',
    submission: {
      ...packet,
      answers: [],
      choice: 'A',
      request: '',
      extra: '',
      revision: 1,
    },
  })
  for (const change of (await get(f)).pending)
    await update(f, {
      action: 'decide',
      change: change.id,
      decision: 'approve',
    })
  const waiting = await update(f, { action: 'send' })
  expect(waiting.final?.brief).toContain('To be confirmed')
  expect(waiting.final?.brief).not.toContain('No chat')
  expect(waiting.final?.brief).toContain('Only one contact form')
  expect(waiting.chosen).toBe('A')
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
    target: before.questions[0].pointId,
    text: 'What exact day works?',
  })
  await update(c, { action: 'confirm' }, 400)
})

it('sends no earlier private quote, rejected decision or edit flag to the client', async () => {
  const { make } = fixture()
  const { c, f, get, update } = await make()
  const opened = await get(c)
  const review = opened.facts.map((t) => ({
    id: t.id,
    correct: true,
    comment: '',
  }))
  await update(c, {
    action: 'submit',
    submission: {
      review,
      choice: 'B',
      extra: 'Internal rejection sentinel',
      request: '',
      answers: [{ id: opened.questions[0].id, value: '15 March' }],
    },
  })
  const changes = (await get(f)).pending
  for (const change of changes) {
    await update(f, {
      action: 'decide',
      decision:
        change.newValue === 'Internal rejection sentinel'
          ? 'reject'
          : 'approve',
      change: change.id,
    })
  }
  await update(f, { action: 'send' })
  const publicRecord = await get(c)
  expect(publicRecord).not.toHaveProperty('manual')
  expect(publicRecord).not.toHaveProperty('later')
  expect(publicRecord.final?.brief).not.toContain('Internal rejection sentinel')
  expect(JSON.stringify(publicRecord)).not.toContain('editedByUser')
  expect(JSON.stringify(publicRecord)).not.toContain('pointId')
  expect(JSON.stringify(publicRecord)).not.toContain('category')
  expect(publicRecord.final?.brief).toContain('15 March')
  await update(c, { action: 'confirm' })
  await update(c, { action: 'wrong', text: 'No longer needed.' }, 409)
  await update(f, { action: 'manual', reply: 'A' }, 409)
})
it('never extends the first round beyond seven, even with an early follow-up', async () => {
  const { send } = fixture()
  const { points } = sample()
  const list = Array.from(
    { length: 7 },
    (_, i) => 'What is your answer to item ' + i + '?',
  )
  const { freelancer } = await send(
    {
      action: 'create',
      draft: { message: example, points, options },
      questions: list,
    },
    201,
  )
  const auth = { key: freelancer, role: 'freelancer' }
  const { project } = await send({ ...auth, action: 'get' })
  await send(
    {
      ...auth,
      action: 'follow',
      version: project.version,
      target: 'chosen',
      text: 'What would you change?',
    },
    400,
  )
  const record = await send({ ...auth, action: 'get' })
  expect(record.project.questions).toHaveLength(7)
})
it('rejects forged actions, duplicate answers and oversized bodies', async () => {
  const { send, make } = fixture()
  const { c, f, get, update } = await make()
  const initial = await get(c)
  await send({ ...c, action: 'get', role: 'admin' }, 400)
  await send({ ...c, action: 'get', facts: [] }, 400)
  await send(
    {
      ...f,
      action: 'follow',
      version: initial.version,
      target: 'chosen',
      text: ' '.repeat(90000),
    },
    413,
  )
  await update(
    c,
    {
      action: 'submit',
      submission: {
        choice: 'B',
        review: initial.facts.map((t) => ({
          id: t.id,
          correct: true,
          comment: '',
        })),
        answers: [
          { id: 'q0', value: 'today' },
          { id: 'q0', value: 'never' },
        ],
        request: '',
        extra: '',
      },
    },
    400,
  )
  await update(f, { action: 'confirm' }, 403)
  await update(c, { action: 'delete' }, 403)
  expect((await get(f)).pending).toHaveLength(0)
})

it('cannot approve the old answer even with a newly downloaded version, and records an approved update once', async () => {
  const { make } = fixture()
  const { f, c, get, update } = await make()
  const initial = await get(c)
  const review = initial.facts.map((t) => ({
    id: t.id,
    correct: true,
    comment: '',
  }))
  const reply = (v: string) => ({
    action: 'submit',
    submission: {
      review,
      answers: [{ id: initial.questions[0].id, value: v }],
      choice: 'A',
      request: '',
      extra: '',
    },
  })
  await update(c, reply('6 July'))
  const outdated = (await get(f)).pending.find((x) => x.newValue === '6 July')!
  await update(c, reply('7 July'))
  await update(
    f,
    { action: 'decide', change: outdated.id, decision: 'approve' },
    400,
  )
  const current = (await get(f)).pending.find((x) => x.newValue === '7 July')!
  await update(f, { action: 'decide', change: current.id, decision: 'approve' })
  await update(
    f,
    { action: 'decide', change: current.id, decision: 'approve' },
    400,
  )
  const done = await get(f)
  expect(done.history).toHaveLength(1)
  expect(done.history[0].date).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  expect(done.history[0].source).toBe('Client')
  expect(done.points.some((t) => t.text === '7 July')).toBe(true)
  expect(done.points.some((t) => t.text === '6 July')).toBe(false)
})
it('keeps corrections and follow-up details from the same reply available for review', async () => {
  const { send } = fixture()
  const { points } = sample()
  const original = points.find((p) => p.label === 'unclear')!
  const key = await send(
    {
      action: 'create',
      draft: { message: example, points, options },
      questions: [
        { text: 'Which example do you prefer?', pointId: original.id },
      ],
    },
    201,
  )
  const c = { role: 'client', key: key.client }
  const f = { role: 'freelancer', key: key.freelancer }
  const { project } = await send({ ...c, action: 'get' })
  const version = project.version
  const review = project.facts.map((t) => ({
    id: t.id,
    correct: t.id !== original.id,
    comment: t.id === original.id ? 'Use the traditional look' : '',
  }))
  await send({
    ...c,
    version,
    action: 'submit',
    submission: {
      review,
      answers: [{ id: 'q0', value: 'Try a menu first' }],
      choice: 'A',
      request: '',
      extra: '',
    },
  })
  const desk = (await send({ ...f, action: 'get' })).project
  expect(desk.pending.map((c) => c.newValue)).toContain(
    'Use the traditional look',
  )
  expect(desk.pending.map((c) => c.newValue)).toContain('Try a menu first')
  expect(desk.history).toHaveLength(0)
})

it('rejects stale questions and keeps answers attached to their original thread', async () => {
  const { make, send } = fixture()
  const { f, c, get, update } = await make()
  const old = await get(c)
  await update(c, {
    action: 'ask',
    about: old.questions[0].id,
    text: 'Please explain the first item.',
  })
  const state = await get(f)
  const { id } = state.threads[0]
  await update(f, {
    action: 'answer',
    thread: id,
    text: 'It sets the launch date.',
  })
  await update(f, { action: 'answer', thread: id, text: 'Overwrite it' }, 400)
  expect((await get(c)).threads[0].answer).toBe('It sets the launch date.')
  await send(
    {
      ...c,
      action: 'ask',
      version: old.version,
      about: old.questions[0].id,
      text: 'stale',
    },
    409,
  )
  expect((await get(f)).threads).toHaveLength(1)
})
it('client may ask about A and B, with an answer shown only in its original thread', async () => {
  const { make } = fixture()
  const { f, c, get, update } = await make()
  for (const about of ['A', 'B'])
    await update(c, {
      action: 'ask',
      about,
      text: 'What happens with ' + about + '?',
    })
  const state = await get(f)
  expect(state.threads[0].about).not.toBe(state.threads[1].about)
  await update(f, {
    action: 'answer',
    thread: state.threads[1].id,
    text: 'Payment is included in the second choice.',
  })
  const client = await get(c)
  expect(client.threads[0].answer).toBeUndefined()
  expect(client.threads[1].answer).toContain('Payment')
  expect((await get(f)).status).toBe('Needs your answer')
  await update(c, { action: 'ask', about: 'fake', text: 'X' }, 400)
})
it('requires every fact and rejects a budget change supplied by a client as a private command', async () => {
  const { make } = fixture()
  const { f, c, update, get } = await make()
  const initial = await get(c)
  const packet = {
    review: initial.facts.map((t) => ({
      id: t.id,
      correct: true,
      comment: '',
    })),
    choice: 'A',
    answers: [{ id: initial.questions[0].id, value: 'soon' }],
    request: '',
    extra: '',
  }
  await update(
    c,
    { action: 'submit', submission: { ...packet, review: [] } },
    400,
  )
  await update(
    c,
    { action: 'submit', submission: { ...packet, choice: 'neither' } },
    400,
  )
  await update(c, { action: 'submit', submission: packet })
  const item = (await get(f)).pending[0]
  await update(
    c,
    { action: 'decide', change: item.id, decision: 'approve' },
    403,
  )
  expect((await get(f)).history).toHaveLength(0)
})

it('keeps Neither in the working brief and rejects old or pasted choices after revision', async () => {
  const { make } = fixture()
  const { c, f, update, get } = await make()
  const p = await get(c)
  const request = 'Online payments without customer accounts'
  const packet = {
    review: p.facts.map(({ id }) => ({ id, correct: true, comment: '' })),
    answers: [{ id: p.questions[0].id, value: '20 January' }],
    choice: 'neither',
    request,
    extra: '',
  }
  await update(c, { action: 'submit', submission: packet })
  for (const change of (await get(f)).pending)
    await update(f, {
      action: 'decide',
      change: change.id,
      decision: 'approve',
    })
  const approved = await get(f)
  expect(approved.chosen).toBeNull()
  const { makeBrief } = await import('../portal/project')
  const output = makeBrief(approved)
  expect(output.brief.split('Approved decisions')[0]).toContain(
    'Neither A nor B: changes requested',
  )
  for (const text of [
    output.brief.split('Approved decisions')[0],
    output.checklist,
  ]) {
    expect(text).toContain('Required: Online payments')
    expect(text).toContain('Excluded: customer accounts')
  }
  await update(f, { action: 'manual', reply: 'B' }, 400)
  const revision = {
    action: 'revise',
    additions: ['Menu', 'Menu and delivery'],
  }
  await update(
    f,
    { ...revision, additions: ['Payment processing', 'Customer accounts'] },
    400,
  )
  await update(
    f,
    { ...revision, additions: ['Menu without online payments', 'Delivery'] },
    400,
  )
  for (const addition of [
    'Require every buyer to register and sign in',
    'Menu with mandatory user profiles',
    'Cake menu and account login',
    'Create a login for every buyer',
    'Sign-up before checkout',
    'Member registration',
    'Cash on delivery only',
  ]) {
    await update(
      f,
      { ...revision, additions: [addition, 'Menu and delivery'] },
      400,
    )
  }
  await update(f, revision)
  await update(f, { action: 'manual', reply: 'A' }, 400)
  const choice = { ...packet, answers: [], choice: 'A', request: '' }
  await update(c, { action: 'submit', submission: choice }, 400)
  await update(c, { action: 'submit', submission: { ...choice, revision: 1 } })
  const old = (await get(f)).pending.find((x) => x.target === 'chosen')!
  await update(f, { action: 'decide', change: old.id, decision: 'approve' })
  const waiting = await update(f, { action: 'send' })
  expect(waiting.final?.brief).toContain('Option A')
  await update(c, { action: 'wrong', text: 'Please change the delivery plan.' })
  const thread = (await get(f)).threads.at(-1)!
  await update(f, {
    action: 'answer',
    thread: thread.id,
    text: 'I will revise both.',
  })
  await update(f, { ...revision, additions: ['Menu page', 'Delivery dates'] })
  await update(
    f,
    { action: 'decide', change: old.id, decision: 'approve' },
    400,
  )
  await update(
    c,
    { action: 'submit', submission: { ...choice, revision: 1 } },
    400,
  )
  await update(f, { action: 'send' }, 400)
  await update(c, { action: 'confirm' }, 400)
})
it('blocks final delivery for a pasted answer without an approved option', async () => {
  const { make } = fixture()
  const { f, update } = await make()
  const p = await update(f, { action: 'manual', reply: 'B' })
  await update(f, {
    action: 'decide',
    change: p.pending[0].id,
    decision: 'reject',
  })
  await update(f, { action: 'send' }, 400)
})

it('invalidates a previously approved B on Neither and protects an already confirmed project', async () => {
  const { make } = fixture()
  const { get, f, c, update } = await make()
  const p = await get(c)
  const packet = {
    review: p.facts.map(({ id }) => ({ id, correct: true, comment: '' })),
    answers: [{ id: p.questions[0].id, value: '21 May' }],
    choice: 'B',
    request: '',
    extra: '',
  }
  async function approveAll() {
    for (const item of (await get(f)).pending)
      await update(f, {
        action: 'decide',
        change: item.id,
        decision: 'approve',
      })
  }
  await update(c, { action: 'submit', submission: packet })
  await approveAll()
  expect((await get(f)).chosen).toBe('B')
  await update(c, {
    action: 'submit',
    submission: {
      ...packet,
      choice: 'neither',
      request: 'Take online payments, but no customer accounts',
    },
  })
  await approveAll()
  expect((await get(f)).chosen).toBeNull()
  await update(f, { action: 'send' }, 400)
  const revise = {
    action: 'revise',
    additions: ['Basic menu', 'Weekly offers'],
  }
  const next = await update(f, revise)
  for (const option of next.options) {
    expect(option.includes).toContain('Take online payments')
    expect(option.notIncluded).toEqual(['customer accounts'])
  }
  await update(c, {
    action: 'submit',
    submission: { ...packet, revision: 1, answers: [] },
  })
  await update(f, { action: 'send' }, 400)
  await approveAll()
  await update(f, { action: 'send' })
  await update(c, { action: 'confirm' })
  const signed = await get(f)
  await update(
    f,
    { ...revise, additions: ['Special offers', 'Newsletter'] },
    409,
  )
  expect(await get(f)).toEqual(signed)
})
it('rejects confirmation of an old unresolved draft even with a fresh project version', async () => {
  const { make, sql } = fixture()
  const { get, c, update } = await make()
  const state = await get(c)
  const legacy = {
    brief: 'Option: To be confirmed',
    checklist: 'Checklist',
    sentAt: new Date().toISOString(),
  }
  sql
    .prepare("UPDATE projects SET body=json_set(body,'$.final',json(?))")
    .run(JSON.stringify(legacy))
  expect((await get(c)).canConfirm).toBe(false)
  await update(c, { action: 'confirm' }, 400)
  expect((await get(c)).version).toBe(state.version)
})

it.each([
  [
    'Accept online payments. Customers should not need to sign up.',
    'Accept online payments',
    'sign up',
  ],
  [
    'Online payments, but buyers should not have to register',
    'Online payments',
    'register',
  ],
  [
    'Customers should not need to sign up. Accept online payments.',
    'Accept online payments',
    'sign up',
  ],
  [
    'Take payments without customer accounts and no order tracking',
    'Take payments',
    'customer accounts, order tracking',
  ],
  [
    'Online payments without customer accounts',
    'Online payments',
    'customer accounts',
  ],
  [
    'Online payments. Customer accounts should not be required.',
    'Online payments',
    'Customer accounts',
  ],
  [
    'Accept cards; shoppers must not be forced to log in.',
    'Accept cards',
    'log in',
  ],
  [
    "Online payments, and customers shouldn't have to create accounts.",
    'Online payments',
    'create accounts',
  ],
  [
    'No logins, but include online payments',
    'include online payments',
    'logins',
  ],
  ['Show our menu, prices and hours.', 'Show our menu, prices and hours', ''],
  [
    'Online payments without requiring customers to create accounts',
    'Online payments',
    'create accounts',
  ],
  [
    'No customer accounts. Online payments required.',
    'Online payments required',
    'customer accounts',
  ],
  ['Customers should not need to sign up.', '', 'sign up'],
  [
    'Online payments, but no customer accounts',
    'Online payments',
    'customer accounts',
  ],
])(
  'keeps whole requirements and exclusions for %s',
  (request, required, excluded) => {
    expect(splitRequest(request)).toEqual({ required, excluded })
  },
)

it('checks both revised options for equivalent wording and permits guest checkout', async () => {
  const { make } = fixture()
  const { get, c, f, update } = await make()
  const p = await get(c)
  await update(c, {
    action: 'submit',
    submission: {
      review: p.facts.map(({ id }) => ({ id, correct: true, comment: '' })),
      answers: [{ id: p.questions[0].id, value: '12 November' }],
      choice: 'neither',
      request: 'Accept online payments. Customers should not need to sign up.',
      extra: '',
    },
  })
  for (const item of (await get(f)).pending)
    await update(f, { action: 'decide', change: item.id, decision: 'approve' })
  const before = await get(f)
  for (const addition of [
    'Require every buyer to register and sign in',
    'Mandatory customer accounts',
    'Member logins',
    'Only registered users may order',
    'Force buyers to log in',
    'Users must create a profile',
    'Card payments are disabled',
    'Cash only',
  ]) {
    await update(
      f,
      { action: 'revise', additions: ['Cake menu', addition] },
      400,
    )
  }
  expect((await get(f)).options).toEqual(before.options)
  const revised = await update(f, {
    action: 'revise',
    additions: ['Cake menu', 'Guest checkout and delivery'],
  })
  for (const o of revised.options) {
    expect(o.includes).toContain('Accept online payments')
    expect(o.notIncluded).toEqual(['sign up'])
  }
})
