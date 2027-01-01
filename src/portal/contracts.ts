// The browser sends actions, never an entire replacement project.
import { z } from 'zod'
import { suggestions, storedDraft } from '../shared/api'
import type { Draft, Point } from '../shared/types'
import type { Question } from '../logic/questions'

const line = z.string().trim().min(1).max(500)
const note = z.string().trim().max(800)
const id = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/)
const token = z.string().regex(/^[0-9a-f]{64}$/)
const version = z.number().int().nonnegative()
const option = z.enum(['A', 'B', 'neither'])
const feedback = z
  .object({ id, correct: z.boolean(), comment: note })
  .strict()
  .refine((r) => (r.correct ? !r.comment : !!r.comment))
export const submission = z
  .object({
    review: z.array(feedback).max(48),
    answers: z.array(z.object({ id, value: note.min(1) }).strict()).max(24),
    choice: option,
    revision: version.optional(),
    request: note,
    extra: note,
  })
  .strict()
  .refine((s) => (s.choice === 'neither' ? !!s.request : !s.request))
export type Submission = z.infer<typeof submission>
const initial = storedDraft
  .pick({ message: true, points: true, options: true })
  .extend({
    message: z.string().trim().min(1).max(4000),
    points: storedDraft.shape.points.min(1).max(48),
    options: suggestions.shape.options,
  })
  .strict()
  .refine(
    (d) =>
      d.options[0].id === 'A' &&
      d.options[1].id === 'B' &&
      new Set(d.points.map((p) => p.id)).size === d.points.length &&
      d.points.every((p) => /^p\d+$/.test(p.id)),
  )
export const createInput = z
  .object({
    action: z.literal('create'),
    draft: initial,
    questions: z
      .array(
        z.union([
          line,
          z.object({ text: line, pointId: z.string().max(80) }).strict(),
        ]),
      )
      .max(7),
  })
  .strict()
export type Create = z.infer<typeof createInput>

const read = { key: token, role: z.enum(['client', 'freelancer']) }
const edit = { ...read, version }
export const operation = z.discriminatedUnion('action', [
  createInput,
  z.object({ ...read, action: z.literal('get') }).strict(),
  z.object({ ...edit, action: z.literal('submit'), submission }).strict(),
  z
    .object({ ...edit, action: z.literal('ask'), about: id, text: note.min(1) })
    .strict(),
  z
    .object({
      ...edit,
      action: z.literal('answer'),
      thread: id,
      text: note.min(1),
    })
    .strict(),
  z
    .object({ ...edit, action: z.literal('follow'), target: id, text: line })
    .strict(),
  z
    .object({
      ...edit,
      action: z.literal('decide'),
      change: id,
      decision: z.enum(['approve', 'reject', 'return']),
      question: line.optional(),
    })
    .strict(),
  z
    .object({
      ...edit,
      action: z.literal('manual'),
      reply: z.string().trim().min(1).max(4000),
    })
    .strict(),
  z
    .object({
      ...edit,
      action: z.literal('revise'),
      additions: z.tuple([line, line]),
    })
    .strict(),
  z.object({ ...edit, action: z.literal('send') }).strict(),
  z.object({ ...edit, action: z.literal('confirm') }).strict(),
  z.object({ ...edit, action: z.literal('wrong'), text: note.min(1) }).strict(),
  z.object({ ...edit, action: z.literal('disable') }).strict(),
  z.object({ ...edit, action: z.literal('delete') }).strict(),
])
export type Operation = z.infer<typeof operation>
export type Role = 'client' | 'freelancer'
export type Edit = Exclude<Operation, Create | { action: 'get' }>
export type Thread = {
  id: string
  about: string
  question: string
  askedAt: string
  answer?: string
  answeredAt?: string
}
export type Proposal = {
  id: string
  target: string
  oldValue: string
  newValue: string
  quote: string
  at: string
  source: 'Client' | 'Client via pasted reply'
  suggested: string | null
  unanswered: boolean
}
export type Decision = Proposal & {
  decision: 'approve' | 'reject' | 'return'
  date: string
}
export type Final = {
  brief: string
  checklist: string
  revision?: number
  sentAt: string
  confirmedAt?: string
}
export type PublicState = {
  version: number
  expires: number
  status: string
  message: string
  facts: { id: string; text: string }[]
  questions: Omit<Question, 'pointId' | 'category'>[]
  revision?: number
  approvedRequest?: string
  options: Draft['options']
  threads: Thread[]
  sent: Submission | null
  final: Final | null
  canConfirm?: boolean
  round: number
  previous?: Pick<Submission, 'review'> &
    Partial<Pick<Submission, 'choice' | 'request'>>
}
export type PrivateState = Omit<PublicState, 'questions'> & {
  questions: Question[]
  points: Point[]
  revisedFor?: string
  acceptedRevision?: number
  chosen: Draft['chosen']
  pending: Proposal[]
  history: Decision[]
  opened: boolean
  later: Question[]
  submittedAt?: string
  manual?: string
}
export type Snapshot = { version: number; project: PrivateState | PublicState }
export type Created = { freelancer: string; client: string; expires: number }

// Separate complete clauses before reading negatives. A new sentence can
// introduce a requirement again, even after a sentence about exclusions.
export function splitRequest(text: string) {
  const required: string[] = []
  const excluded: string[] = []
  // Consume the subject and modal together so "Customers should" never
  // becomes a separate deliverable in the brief.
  const subject =
    /(?:(?:i|we|users?|customers?|clients?|buyers?|shoppers?|visitors?|people|they)\s+)?/
  const negation =
    /(?:(?:should|must|do|does|will|would)\s+not|(?:should|must|do|does|would)n['’]t|won['’]t)\s+/
  const verb =
    /(?:need to|have to|be (?:required|forced) to|include|want|need|require)/
  const marker = /(?:^|,\s*|\s+)(?:(?:but|and)\s+)?/
  const negative = new RegExp(
    marker.source +
      '(?:without|no|excluding|not including|not|' +
      subject.source +
      negation.source +
      verb.source +
      ')\\s+',
    'i',
  )
  const optional =
    /^(.+?)\s+(?:(?:should|must|will)\s+)?(?:is |are )?not (?:be )?(?:required|necessary|needed|mandatory|included|allowed)$/i
  for (const part of text.split(
    /[.;!?\n]+|,?\s+but\s+|,\s*(?=(?:and\s+)?(?:include|add|enable|accept|allow)\b)/i,
  )) {
    const clause = part.trim().replace(/^(?:and|but)\s+/i, '')
    if (!clause) continue
    const omitted = clause.match(optional)
    if (omitted) {
      excluded.push(omitted[1])
      continue
    }
    const [positive, ...negatives] = clause.split(negative)
    if (positive.trim()) required.push(positive.trim())
    for (const phrase of negatives) {
      const item = phrase
        .trim()
        .replace(
          /^(?:requiring|forcing|making)\s+(?:(?:customers?|buyers?|users?|people|shoppers?|visitors?)\s+(?:to\s+)?)?/i,
          '',
        )
      if (item) excluded.push(item)
    }
  }
  return { required: required.join(', '), excluded: excluded.join(', ') }
}
