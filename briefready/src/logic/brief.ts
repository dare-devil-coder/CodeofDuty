// Evidence and review rules, shared between the server and browser.
import type {
  Category,
  Change,
  Conflict,
  Draft,
  Label,
  Point,
} from '../shared/types'

export const questions = {
  pages: 'Which pages do you need?',
  features: 'What should visitors be able to do?',
  content: 'Who will provide the text and images?',
  deadline: 'When must it be ready?',
  budget: 'What is your budget?',
  done: 'How will you decide the work is complete?',
  hosting: 'Who will host the site?',
  upkeep: 'Who will maintain it after launch?',
}
export const categories = Object.keys(questions) as Category[]
export const labels: Label[] = ['confirmed', 'unclear', 'missing']
export const empty: Draft = {
  message: '',
  points: [],
  unused: [],
  options: [],
  chosen: null,
  reply: '',
  changes: [],
  conflicts: [],
}

export function mask(text: string) {
  return text
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, '[email]')
    .replace(
      /(?<![\d/])\+?\d(?:[ ().-]*\d){9,14}(?![\d/])/g,
      (number, index) => {
        if (/(?:rs\.?|inr|usd|[$₹])\s*$/i.test(text.slice(0, index)))
          return number
        return '[phone]'
      },
    )
}
const normalize = (s: string) =>
  s.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim()
export function found(source: string, quote: string | null) {
  return !!quote?.trim() && normalize(source).includes(normalize(quote))
}
const filler = new Set(
  'a an the of and for to we i our is need want please it by on be should with'.split(
    ' ',
  ),
)
function words(s: string) {
  return (
    normalize(s)
      .match(/\d+(?:[.,/:-]\d+)*|[\p{L}']+/gu)
      ?.filter((w) => !filler.has(w)) ?? []
  )
}
const vague =
  /\b(maybe|perhaps|around|about|roughly|don'?t|not|unsure|might|possibly|modern|quickly|soon|asap|probably|approximately|tbd)\b|\?/i
export function checked(point: Point, source: string): Point {
  if (point.editedByUser) return point
  const quote = found(source, point.quote) ? point.quote : null
  if (point.label === 'missing') return { ...point, quote: null }
  if (!quote) return { ...point, label: 'unclear', quote }
  const keys = words(point.text)
  // A short quote may omit "maybe" just before it. Check the surrounding clause too.
  const context = normalize(source)
  const start = context.indexOf(normalize(quote))
  const before = context
    .slice(0, start)
    .split(/[.;!?,]|\b(?:and|but|also|however)\b/)
    .at(-1)
  const after = context
    .slice(start + normalize(quote).length)
    .split(/[.;!,]|\b(?:and|but|also|however)\b/)[0]
  const clauses = [before, normalize(quote), after]
    .join(' ')
    .split(/\s+(?:and|but|also|while|though|however)\s+|[,;.!](?!\d)/)
  const evidence = words(quote)
  const supported =
    keys.length > 0 && keys.every((key) => evidence.includes(key))
  const uncertain = clauses.some(
    (part) => vague.test(part) && words(part).some((w) => keys.includes(w)),
  )
  return {
    ...point,
    quote,
    label:
      supported && !uncertain && !vague.test(point.text)
        ? point.label
        : 'unclear',
  }
}
export function complete(points: Point[]) {
  const result = points.map((p, i) => ({ ...p, id: 'p' + i }))
  for (const category of categories) {
    if (!points.some((p) => p.category === category)) {
      result.push({
        id: 'p' + result.length,
        category,
        text: questions[category],
        label: 'missing',
        quote: null,
        editedByUser: false,
      })
    }
  }
  return result
}
export function unused(message: string, points: Point[]) {
  return message
    .split(/(?<=[.!?])\s+|\n+/)
    .filter(
      (s) =>
        s.trim() &&
        !points.some(
          (p) =>
            p.quote && (found(mask(s), p.quote) || found(p.quote, mask(s))),
        ),
    )
}
export function ranked(points: Point[]) {
  const priority: Category[] = [
    'deadline',
    'budget',
    'pages',
    'features',
    'content',
    'done',
    'hosting',
    'upkeep',
  ]
  const open = points.filter((p) => p.label !== 'confirmed')
  return [
    ...new Set(
      open
        .sort(
          (a, b) => priority.indexOf(a.category) - priority.indexOf(b.category),
        )
        .map((p) =>
          p.label === 'unclear'
            ? 'Can you clarify “' + p.text + '”?'
            : questions[p.category],
        ),
    ),
  ].slice(0, 3)
}
export function conflicts(points: Point[]): Conflict[] {
  const active = points.filter((p) => p.label !== 'missing')
  const single = active.find((p) => /\b(one|1|single)[ -]page\b/i.test(p.text))
  const extra = active.find((p) =>
    /\bseparate (?:gallery )?page\b/i.test(p.text),
  )
  return single && extra
    ? [
        {
          pointIds: [...new Set([single.id, extra.id])],
          reason:
            'One page conflicts with a separate page. Ask the client which layout they want.',
        },
      ]
    : []
}
export function preview(d: Draft, choice: Change | null, answers: Change[]) {
  const reply = mask(d.reply)
  const pick = reply.trim().match(/^(?:option\s+)?([ab])(?:[.!]|\s*$)/i)
  const selected = pick
    ? {
        pointId: 'chosen',
        quote: pick[0].trim(),
        newValue: pick[1].toUpperCase(),
        oldValue: '',
      }
    : choice
  const changes: Change[] = []
  if (
    selected &&
    found(reply, selected.quote) &&
    d.options.some((o) => o.id === selected.newValue) &&
    new RegExp('\\b' + selected.newValue + '\\b', 'i').test(selected.quote) &&
    !vague.test(selected.quote)
  ) {
    changes.push({
      ...selected,
      pointId: 'chosen',
      oldValue: d.chosen ?? 'To be confirmed',
    })
  }
  for (const answer of answers) {
    const point = d.points.find((p) => p.id === answer.pointId)
    if (
      point &&
      found(reply, answer.quote) &&
      words(answer.newValue).length > 0 &&
      words(answer.newValue).every((key) =>
        words(answer.quote).includes(key),
      ) &&
      !changes.some((c) => c.pointId === point.id)
    ) {
      changes.push({ ...answer, oldValue: point.text })
    }
  }
  return changes
}
export function approve(
  d: Draft,
  date = new Date().toISOString().slice(0, 10),
) {
  const chosen = d.changes.find((c) => c.pointId === 'chosen')?.newValue
  const points = d.points.map((p) => {
    const change = d.changes.find((c) => c.pointId === p.id)
    if (!change) return p
    return checked(
      {
        ...p,
        text: change.newValue,
        quote: change.quote,
        editedByUser: false,
        label: 'confirmed',
      },
      mask(d.reply),
    )
  })
  return {
    ...d,
    points,
    chosen: chosen === 'A' || chosen === 'B' ? chosen : d.chosen,
    conflicts: conflicts(points),
    approvedOn: date,
  }
}
export function summary(d: Draft) {
  const option = d.options.find((o) => o.id === d.chosen)
  const issues = new Set(d.conflicts.flatMap((c) => c.pointIds))
  return [
    'Project brief',
    option
      ? 'Option ' + option.id + ' · ' + option.name
      : 'Option: To be confirmed',
    ...(option
      ? [
          'Includes: ' + option.includes.join(', '),
          'Not included: ' + option.notIncluded.join(', '),
        ]
      : []),
    ...d.points.map(
      (p) =>
        p.category +
        ': ' +
        (p.label === 'confirmed' && !issues.has(p.id)
          ? p.text
          : 'To be confirmed' + (p.label === 'unclear' ? ' — ' + p.text : '')),
    ),
    ...d.conflicts.map((c) => c.reason),
    '',
    'Checklist',
    ...d.points.map((p) =>
      p.label === 'confirmed' && !issues.has(p.id)
        ? '[x] ' + p.text
        : '[ ] ' + questions[p.category],
    ),
  ].join('\n')
}
