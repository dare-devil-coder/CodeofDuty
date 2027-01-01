// Project transitions run on a private copy loaded from D1. Only an explicit decision edits a point.
import { splitRequest } from './contracts'
import { conflicts, questions, summary, unused } from '../logic/brief'
import {
  clarify,
  draftQuestions,
  gapQuestion,
  subject,
  unsure,
  type Question,
} from '../logic/questions'
import type { Change, Point } from '../shared/types'
import type {
  Create,
  Edit,
  PrivateState,
  Proposal,
  PublicState,
  Submission,
} from './contracts'

export class Invalid extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message)
  }
}
function requireThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Invalid(message)
}
function identifier() {
  return crypto.randomUUID()
}
export function createProject(data: Create, expires: number): PrivateState {
  const { message, points, options } = data.draft
  const all = draftQuestions(message, points, 8)
  const prompts = data.questions.map((entry, i) => {
    const text = typeof entry === 'string' ? entry : entry.text
    const match =
      typeof entry === 'string'
        ? all.find((q) => q.text === text)
        : all.find((q) => q.pointId === entry.pointId)
    const category = /\b(when|date|deadline|how soon)\b/i.test(text)
      ? 'deadline'
      : 'features'
    const base = match ?? {
      category,
      pointId: 'custom' + i,
      ...gapQuestion(category, subject(message)),
    }
    return { ...base, id: 'q' + i, text }
  })
  requireThat(
    new Set(prompts.map((q) => q.text.toLowerCase())).size === prompts.length,
    'Please remove duplicate questions.',
  )
  requireThat(
    new Set(prompts.map((q) => q.pointId)).size === prompts.length,
    'Choose a different detail for each question.',
  )
  const later = all.filter((q) => !prompts.some((t) => t.pointId === q.pointId))
  return {
    message,
    points,
    options,
    version: 0,
    expires,
    opened: false,
    status: 'Not opened',
    threads: [],
    questions: prompts,
    later,
    facts: points
      .filter((p) => p.label !== 'missing')
      .map((p) => ({ id: p.id, text: p.text })),
    sent: null,
    round: 0,
    final: null,
    chosen: null,
    pending: [],
    history: [],
  }
}
export function status(p: PrivateState) {
  if (p.final?.confirmedAt) return 'Confirmed'
  if (p.threads.some((t) => !t.answer)) return 'Needs your answer'
  if (p.final && validFinal(p)) return 'Waiting for final confirmation'
  if (p.pending.length || p.sent) return 'Client replied'
  if (p.manual) return 'Client replied'
  return p.opened ? 'Waiting for client' : 'Not opened'
}
// Explicit allowlist. Never serialise the private record into a client response.
export function publicView(p: PrivateState): PublicState {
  const {
    version,
    expires,
    message,
    options,
    facts,
    threads,
    questions,
    sent,
    round,
    final,
    previous,
  } = p
  return {
    version,
    expires,
    status: status(p),
    canConfirm: !!final && validFinal(p),
    revision: p.revision,
    approvedRequest: p.approvedRequest,
    message,
    options,
    facts,
    threads,
    questions: questions.map(({ id, text, why, examples, suggestion }) => ({
      id,
      text,
      why,
      examples,
      suggestion,
    })),
    sent,
    round,
    final,
    previous,
  }
}
function pointOf(p: PrivateState, id: string) {
  return p.points.find((t) => t.id === id)
}
function previous(p: PrivateState, id: string) {
  if (id === 'chosen') return p.chosen ?? 'To be confirmed'
  const t = pointOf(p, id)
  return !t || t.label === 'missing' ? 'To be confirmed' : t.text
}
function categoryFor(p: PrivateState, id: string) {
  const field = id.replace(/^detail-/, '')
  return (
    pointOf(p, id)?.category ??
    pointOf(p, field)?.category ??
    p.questions.find((q) => q.pointId === field)?.category ??
    'features'
  )
}
function addChange(
  p: PrivateState,
  target: string,
  value: string,
  quote: string,
  at: string,
  manual = false,
) {
  // A revised answer supersedes even a proposal withdrawn in favour of the original.
  p.pending = p.pending.filter((c) => c.target !== target)
  const oldValue = previous(p, target)
  if (oldValue === value && pointOf(p, target)?.label === 'confirmed') return
  const category = categoryFor(p, target)
  const proposal: Proposal = {
    id: identifier(),
    target,
    oldValue,
    newValue: value,
    quote,
    at,
    source: manual ? 'Client via pasted reply' : 'Client',
    unanswered: value === unsure,
    suggested: target === 'chosen' ? null : clarify(category, value),
  }
  p.pending.push(proposal)
}
function sameIds(expected: { id: string }[], received: { id: string }[]) {
  return (
    expected.length === received.length &&
    expected.every((t) => received.some((r) => t.id === r.id))
  )
}
function submit(p: PrivateState, s: Submission, at: string) {
  requireThat(!p.final, 'Please read the latest brief first.')
  requireThat(
    sameIds(p.facts, s.review) && sameIds(p.questions, s.answers),
    'Check every answer and try again.',
  )
  requireThat(
    (s.revision ?? 0) === (p.revision ?? 0),
    'Read the revised options and choose again.',
  )
  // Use only actual client edits. Revisiting a sent answer must not revive a rejected change.
  const prev =
    p.sent ?? (p.previous && { ...p.previous, answers: [], extra: '' })
  for (const review of s.review) {
    const prior = prev?.review.find((r) => r.id === review.id)
    if (
      prior &&
      prior.correct === review.correct &&
      prior.comment === review.comment
    )
      continue
    const fact = p.facts.find((f) => f.id === review.id)!
    if (
      review.correct &&
      pointOf(p, review.id)?.label === 'confirmed' &&
      !prior
    )
      continue
    const value = review.correct ? fact.text : review.comment
    addChange(
      p,
      review.id,
      value,
      review.correct ? 'Correct: ' + fact.text : value,
      at,
    )
  }
  for (const answer of s.answers) {
    const q = p.questions.find((q) => q.id === answer.id)!
    if (prev?.answers.some((a) => a.id === q.id && a.value === answer.value))
      continue
    // The client can correct our phrasing and answer a related question in
    // the same round. Never silently replace one of those two decisions.
    const correction = s.review.find((r) => r.id === q.pointId && !r.correct)
    const target =
      correction && correction.comment !== answer.value
        ? 'detail-' + q.pointId
        : q.pointId
    // Free text about an option is not a selection. Only the choice control selects A or B.
    addChange(
      p,
      target === 'chosen' ? 'detail-chosen' : target,
      answer.value,
      answer.value,
      at,
    )
  }
  if (
    s.choice !== prev?.choice ||
    s.request !== prev?.request ||
    (!p.chosen &&
      !p.pending.some((x) => x.target === 'chosen') &&
      s.choice !== 'neither')
  ) {
    requireThat(
      s.choice === 'neither' || !requested(p) || p.revisedFor,
      'Wait for revised options.',
    )
    p.chosen = null
    p.acceptedRevision = undefined
    addChange(
      p,
      'chosen',
      s.choice === 'neither' ? 'Neither: ' + s.request : s.choice,
      s.request || s.choice,
      at,
    )
  }
  if (s.extra !== prev?.extra) {
    const key = 'extra' + p.round
    if (s.extra) addChange(p, key, s.extra, s.extra, at)
    else if (prev?.extra) {
      p.pending = p.pending.filter((c) => c.target !== key)
      if (pointOf(p, key))
        addChange(p, key, 'No additional request', 'Withdrawn by client', at)
    }
  }
  p.submittedAt = at
  p.sent = s
}
function follow(p: PrivateState, target: string, text: string) {
  requireThat(
    !p.final && p.questions.length < 24,
    'This round cannot accept more questions.',
  )
  const sameField = p.questions.some((q) => q.pointId === target)
  requireThat(
    p.sent || p.manual || p.round > 0 || p.questions.length < 7 || sameField,
    'The first round can have at most seven questions. Wait for a reply.',
  )
  const existing = pointOf(p, target)
  requireThat(
    target === 'chosen' ||
      existing ||
      p.questions.some((q) => q.pointId === target) ||
      p.pending.some((c) => c.target === target),
    'Select an existing item.',
  )
  const category = categoryFor(p, target)
  const info = gapQuestion(category, subject(p.message))
  const q: Question = {
    ...info,
    text,
    pointId: target,
    category,
    id: identifier(),
  }
  // The first batch stays readable. Only new questions are open on the next visit.
  if (p.manual && !p.sent && p.round === 0) {
    p.questions = []
    p.round++
  }
  p.manual = undefined
  if (p.sent) {
    p.previous = {
      review: p.sent.review,
      choice: p.sent.choice,
      request: p.sent.request,
    }
    p.questions = []
    p.sent = null
    p.round++
  }
  p.questions = p.questions.filter((item) => item.pointId !== target)
  p.questions.push(q)
  p.later = p.later.filter((o) => o.pointId !== target)
}
function decide(
  p: PrivateState,
  cmd: Extract<Edit, { action: 'decide' }>,
  now: string,
) {
  const item = p.pending.find((x) => x.id === cmd.change)
  requireThat(
    item && previous(p, item.target) === item.oldValue,
    'This answer has changed. Refresh before reviewing it.',
  )
  if (cmd.decision === 'return') {
    requireThat(cmd.question, 'Write the question to send back.')
    follow(p, item.target, cmd.question)
  }
  if (cmd.decision === 'approve') {
    if (item.target === 'chosen') {
      p.chosen =
        item.newValue === 'A' || item.newValue === 'B' ? item.newValue : null
      p.acceptedRevision = p.chosen ? (p.revision ?? 0) : undefined
      if (!p.chosen) {
        p.approvedRequest = item.quote
        p.revisedFor = undefined
      }
    } else {
      const point = pointOf(p, item.target)
      const category = categoryFor(p, item.target)
      const next: Point = {
        id: item.target,
        category,
        text: item.unanswered ? questions[category] : item.newValue,
        quote: item.unanswered ? null : item.quote,
        editedByUser: false,
        label: item.unanswered
          ? 'missing'
          : item.suggested
            ? 'unclear'
            : 'confirmed',
      }
      if (point) Object.assign(point, next)
      else p.points.push(next)

      if (item.suggested && cmd.question) follow(p, item.target, cmd.question)
    }
  }
  p.history.push({ ...item, decision: cmd.decision, date: now })
  p.pending = p.pending.filter((c) => c.id !== item.id)
}
// Older open projects have the request only in their approval history.
export function requested(p: PrivateState) {
  if (p.approvedRequest) return p.approvedRequest
  const last = [...p.history]
    .reverse()
    .find((h) => h.target === 'chosen' && h.decision === 'approve')
  return last?.newValue.startsWith('Neither: ') ? last.quote : ''
}
export function currentChoice(p: PrivateState) {
  const request = requested(p)
  return (
    !!p.chosen &&
    (p.acceptedRevision ?? 0) === (p.revision ?? 0) &&
    (!request || request === p.revisedFor)
  )
}
function validFinal(p: PrivateState) {
  return currentChoice(p) && (p.final?.revision ?? 0) === (p.revision ?? 0)
}
const commonWords = new Set([
  'with',
  'the',
  'and',
  'for',
  'from',
  'want',
  'need',
  'please',
  'online',
  'customer',
  'user',
  'buyer',
  'shopper',
  'client',
  'visitor',
  'people',
  'should',
  'must',
  'every',
  'require',
  'required',
  'create',
  'allow',
  'include',
  'have',
  'make',
  'use',
])
function scopeTerms(value: string) {
  const text = value.normalize('NFKC').toLowerCase().replace(/[-_]+/g, ' ')
  const words = (text.match(/[a-z0-9]+/g) ?? [])
    .map((word) => word.replace(/s$/, ''))
    .filter((word) => word.length > 2 && !commonWords.has(word))
  if (
    /\b(?:accounts?|profiles?|memberships?|members? only|register(?:s|ed|ing)?|registrations?|(?:sign|log)\s*(?:in|up)s?|signing (?:in|up)|logging in|credentials?|authenticated users?)\b/.test(
      text,
    )
  )
    words.push('account')
  if (
    /\b(?:payments?|pay(?:ing)? online|online checkout|card processing|payment gateways?)\b/.test(
      text,
    )
  )
    words.push('payment')
  return words
}

function revise(p: PrivateState, cmd: Extract<Edit, { action: 'revise' }>) {
  const request = requested(p)
  requireThat(
    request && !p.pending.some((x) => x.target === 'chosen'),
    'Review the requested changes first.',
  )
  const { additions } = cmd
  const { required, excluded } = splitRequest(request)
  // Match the activity as well as literal words. For example, requiring
  // registration still creates an account even when neither noun is repeated.
  const excludedTerms = new Set(scopeTerms(excluded))
  const needsPayment = scopeTerms(required).includes('payment')
  const offlineOnly =
    /\b(?:(?:cash(?: on delivery)?|offline|in[ -]store|in person)[ -]only|only (?:accept )?cash)\b/i
  const disablesPayments =
    /\b(?:(?:payment|checkout|card processing)s? (?:is |are )?(?:disabled|unavailable|offline|removed)|(?:disable|remove|skip) (?:online |card )?payments?)\b/i
  const conflictsWithRequest = (value: string) =>
    scopeTerms(value).some((word) => excludedTerms.has(word))
  requireThat(
    (required || excluded) &&
      !conflictsWithRequest(required) &&
      !additions.some(
        (value) =>
          conflictsWithRequest(value) ||
          (needsPayment &&
            (offlineOnly.test(value) || disablesPayments.test(value))) ||
          /\b(no|without|exclude|except|not)\b/i.test(value),
      ) &&
      additions[0].toLowerCase() !== additions[1].toLowerCase(),
    'Give each option different additions and keep excluded items out of both.',
  )
  const options = p.options.map((o, index) => ({
    id: o.id,
    name: 'Revised ' + o.id,
    includes: [required, additions[index]].filter(Boolean),
    notIncluded: excluded ? [excluded] : [],
  }))
  requireThat(
    JSON.stringify(options) !== JSON.stringify(p.options),
    'Edit the options before sending them again.',
  )
  p.options = options
  p.revisedFor = request
  p.approvedRequest = request
  p.revision = (p.revision ?? 0) + 1
  p.chosen = null
  p.acceptedRevision = undefined
  p.manual = undefined
  // A new round also invalidates the phone's saved local selection.
  if (p.sent) {
    p.previous = { review: p.sent.review }
    p.sent = null
    p.questions = []
  } else if (p.previous) p.previous = { review: p.previous.review }
  p.round++
}
export function makeBrief(p: PrivateState) {
  const issues = conflicts(p.points)
  const data = {
    message: p.message,
    points: p.points,
    unused: unused(p.message, p.points),
    conflicts: issues,
    options: p.options,
    chosen: p.chosen,
    reply: '',
    changes: [],
  }
  const [brief, list] = summary(data).split('\nChecklist\n')
  // Keep internal review notes and rejected suggestions off the client link.
  const request = requested(p)
  const scope: string[] = []
  if (request) {
    if (!p.chosen) scope.push('Neither A nor B: changes requested')
    scope.push('Client request: ' + request)
    const { required, excluded } = splitRequest(request)
    if (required) scope.push('Required: ' + required)
    if (excluded) scope.push('Excluded: ' + excluded)
  }
  const [heading, ...details] = brief.split('\n')
  const main = scope.length
    ? [
        heading,
        ...scope,
        ...details.filter((line) => line !== 'Option: To be confirmed'),
      ].join('\n')
    : brief
  const dates = p.history
    .filter((h) => h.decision === 'approve')
    .map(
      (h) =>
        h.date.slice(0, 10) +
        ' · ' +
        h.source +
        ' · ' +
        (h.unanswered || h.suggested ? 'To be confirmed' : h.newValue),
    )
  return {
    brief:
      main +
      (dates.length ? '\n\nApproved decisions\n' + dates.join('\n') : ''),
    checklist: [
      'Checklist',
      ...scope.map((line) => '[x] ' + line),
      list ?? '',
    ].join('\n'),
  }
}
export function transition(
  p: PrivateState,
  cmd: Edit,
  now: string,
  manualChanges: Change[] = [],
) {
  if (p.final?.confirmedAt)
    throw new Invalid('This brief is already confirmed.', 409)
  // An unresolved draft sent by the old workflow can be replaced, never signed.
  if (cmd.action === 'revise' && p.final && !validFinal(p) && requested(p))
    p.final = null
  if (p.final && !['wrong', 'confirm', 'ask', 'answer'].includes(cmd.action))
    throw new Invalid('Wait for the client to review the brief.', 409)
  switch (cmd.action) {
    case 'submit':
      submit(p, cmd.submission, now)
      break
    case 'ask':
    case 'wrong': {
      if (cmd.action === 'wrong') {
        requireThat(p.final, 'There is no final brief yet.')
        p.final = null
      }
      const about =
        cmd.action === 'wrong'
          ? 'Final brief'
          : (p.questions.find((q) => q.id === cmd.about)?.text ??
            p.options.find((o) => o.id === cmd.about)?.name)
      requireThat(
        about && p.threads.length < 50,
        'Check the question or option and try again.',
      )
      p.threads.push({
        id: identifier(),
        about,
        question: cmd.text,
        askedAt: now,
      })
      break
    }
    case 'answer': {
      const thread = p.threads.find((t) => t.id === cmd.thread)
      requireThat(
        thread && !thread.answer,
        'That question is no longer waiting.',
      )
      thread.answer = cmd.text
      thread.answeredAt = now
      break
    }
    case 'follow':
      follow(p, cmd.target, cmd.text)
      break
    case 'revise':
      revise(p, cmd)
      break
    case 'manual':
      if (manualChanges.some((x) => x.pointId === 'chosen')) {
        requireThat(
          !requested(p) &&
            !p.pending.some(
              (x) =>
                x.target === 'chosen' && x.newValue.startsWith('Neither: '),
            ),
          'Ask the client to choose on the revised link.',
        )
        p.chosen = null
        p.acceptedRevision = undefined
      }
      requireThat(
        manualChanges.length,
        'Confirm the option or answer with the client before pasting their reply.',
      )
      for (const change of manualChanges)
        addChange(p, change.pointId, change.newValue, change.quote, now, true)
      p.manual = cmd.reply
      p.submittedAt = now
      p.opened = true
      break
    case 'decide':
      decide(p, cmd, now)
      break
    case 'send':
      requireThat(
        !p.pending.length && !p.threads.some((t) => !t.answer) && p.submittedAt,
        'Handle outstanding changes and questions first.',
      )
      requireThat(
        !p.questions.length || !!p.sent || !!p.manual,
        'Wait for the reply to your questions.',
      )
      requireThat(
        currentChoice(p),
        'Wait for an approved choice from the current options.',
      )
      p.final = { ...makeBrief(p), revision: p.revision, sentAt: now }
      break
    case 'confirm':
      requireThat(
        p.final && validFinal(p) && !p.threads.some((t) => !t.answer),
        'Read the current brief and wait for open questions.',
      )
      p.final.confirmedAt = now
      break
    default:
      throw new Invalid('Unknown action.')
  }
}
