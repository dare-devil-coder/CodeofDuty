// Token-based D1 endpoint. Only a role-specific lookup can unlock the project.
import { operation, type PrivateState, type Created } from '../portal/contracts'
import {
  createProject,
  Invalid,
  publicView,
  status,
  transition,
} from '../portal/project'
import { preview } from '../logic/brief'
import { maskedInput, Problem, readReply } from './ai'
import { input } from '../shared/api'

const day = 86400000
function hex(bytes: Uint8Array) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}
function token() {
  return hex(crypto.getRandomValues(new Uint8Array(32)))
}
export async function hash(value: string) {
  const raw = new TextEncoder().encode(value)
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', raw)))
}
const headers = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
}
function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers })
}
function fail(error: string, status: number) {
  return json({ error }, status)
}
const stale = () =>
  fail(
    'A newer reply is available. Refresh and review the latest version before approving.',
    409,
  )

async function rate(
  db: D1Database,
  ip: string,
  kind: string,
  now: number,
  maximum: number,
) {
  const bucket = await hash(ip + ':' + kind + ':' + Math.floor(now / 60000))
  const row = await db
    .prepare(
      'INSERT INTO limits(bucket,expires,hits) VALUES(?,?,1) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits',
    )
    .bind(bucket, now + 60000)
    .first<{ hits: number }>()
  if (!row || row.hits > maximum)
    throw new Invalid(
      'Too many requests. Give it a minute, then try again.',
      429,
    )
}
async function createKeys(
  db: D1Database,
  project: PrivateState,
): Promise<Created> {
  const freelancer = token(),
    client = token()
  await db
    .prepare(
      'INSERT INTO projects(freelancer,client,expires,body) VALUES(?,?,?,?)',
    )
    .bind(
      await hash(freelancer),
      await hash(client),
      project.expires,
      JSON.stringify(project),
    )
    .run()
  return { freelancer, client, expires: project.expires }
}
const clientActions = new Set(['submit', 'ask', 'wrong', 'confirm'])
type Row = {
  freelancer: string
  body: string
  revision: number
  expires: number
  disabled: number
}
export async function portal(request: Request, db: D1Database) {
  try {
    if (!request.headers.get('content-type')?.startsWith('application/json'))
      return fail('Use JSON.', 415)
    const origin = request.headers.get('origin')
    if (origin && origin !== new URL(request.url).origin)
      return fail('Open the link directly.', 403)
    const now = Date.now()
    const ip = request.headers.get('cf-connecting-ip') || 'local'
    const limit = 64000
    if (Number(request.headers.get('content-length')) > limit)
      return fail('This draft is too large. Shorten your answers.', 413)
    // Content-Length can be absent on a streamed upload. Stop reading at the same byte limit.
    const reader = request.body?.getReader()
    if (!reader) return fail('Send a project or reply.', 400)
    const buffer = new Uint8Array(limit)
    let length = 0
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      if (length + value.byteLength > limit) {
        await reader.cancel()
        return fail('This draft is too large. Shorten your answers.', 413)
      }
      buffer.set(value, length)
      length += value.byteLength
    }
    const data = operation.parse(
      JSON.parse(new TextDecoder().decode(buffer.subarray(0, length))),
    )
    if (data.action === 'create') {
      await rate(db, ip, 'create', now, 10)
      await db.prepare('DELETE FROM projects WHERE expires<=?').bind(now).run()
      await db.prepare('DELETE FROM limits WHERE expires<=?').bind(now).run()
      return json(
        await createKeys(db, createProject(data, now + 14 * day)),
        201,
      )
    }
    const client = data.role === 'client'
    const key = await hash(data.key)
    // Separate indexed columns prevent a client credential from opening the private view.
    const row = await db
      .prepare(
        client
          ? 'SELECT * FROM projects WHERE client=?'
          : 'SELECT * FROM projects WHERE freelancer=?',
      )
      .bind(key)
      .first<Row>()
    if (!row) {
      await rate(db, ip, 'invalid', now, 12)
      return fail('This link is not available. Ask for a fresh link.', 404)
    }
    if (row.expires <= now || (client && row.disabled))
      return fail(
        'This link has expired or was turned off. Ask for a fresh link.',
        410,
      )
    if (data.action !== 'get' && clientActions.has(data.action) !== client)
      return fail('This link cannot do that.', 403)
    const p: PrivateState = JSON.parse(row.body)
    p.version = row.revision
    let changed = false
    if (data.action === 'get') {
      await rate(db, ip, 'view', now, 160)
      if (client && !p.opened) {
        p.opened = true
        changed = true
      }
    } else {
      await rate(db, ip, 'edit', now, 60)
      if (data.version !== row.revision) return stale()
      if (data.action === 'delete' || data.action === 'disable') {
        const sql =
          data.action === 'delete'
            ? 'DELETE FROM projects WHERE freelancer=? AND revision=?'
            : 'UPDATE projects SET disabled=1,revision=revision+1 WHERE freelancer=? AND revision=?'
        const result = await db.prepare(sql).bind(key, row.revision).run()
        return result.meta.changes === 1 ? json({ removed: true }) : stale()
      }
      if (row.disabled)
        return fail(
          'The client link is disabled. You can still delete the project.',
          410,
        )
      const date = new Date(now).toISOString()
      if (data.action === 'manual') {
        await rate(db, ip, 'manual', now, 8)
        const payload = input.parse({
          action: 'readReply',
          message: p.message,
          reply: data.reply,
          points: p.points,
          options: p.options,
        })
        if (payload.action !== 'readReply')
          throw new Invalid('Check the pasted reply.')
        const simple = /^(option\s+)?[ab][.!]?$/i.test(data.reply.trim())
        const changes = simple
          ? preview(
              {
                ...p,
                reply: data.reply,
                changes: [],
                conflicts: [],
                unused: [],
              },
              null,
              [],
            )
          : (await readReply(maskedInput(payload) as typeof payload)).changes
        transition(p, data, date, changes)
      } else transition(p, data, date)
      changed = true
    }
    if (changed) {
      if (p.history.length > 160 || p.pending.length > 100)
        throw new Invalid('This project has reached the change limit.', 413)
      p.version = row.revision + 1
      const body = JSON.stringify(p)
      if (body.length > 450000)
        throw new Invalid('Project too large. Please shorten the answers.', 413)
      const written = await db
        .prepare(
          'UPDATE projects SET body=?, revision=revision+1 WHERE freelancer=? AND revision=? AND disabled=0 AND expires>?',
        )
        .bind(body, row.freelancer, row.revision, Date.now())
        .run()
      if (!written.meta.changes) return stale()
    }
    const project = client
      ? publicView(p)
      : { ...p, status: row.disabled ? 'Disabled' : status(p) }
    return json({ project, version: p.version })
  } catch (e) {
    if (e instanceof Invalid || e instanceof Problem)
      return fail(e.message, e.status)
    if (
      e instanceof SyntaxError ||
      (e instanceof Error && e.name === 'ZodError')
    )
      return fail('Check the fields and reply length, then try again.', 400)
    return fail('Could not reach the project. Refresh in a moment.', 503)
  }
}
