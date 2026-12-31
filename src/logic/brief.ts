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
  if (!quote?.trim()) return false
  const text = normalize(source)
  const part = normalize(quote)
  const start = text.indexOf(part)
  if (start < 0) return false
  // A fragment like “1” is not evidence for a count inside “10”.
  return (
    !(/\d$/.test(part) && /\d/.test(text[start + part.length] ?? '')) &&
    !(/^\d/.test(part) && /\d/.test(text[start - 1] ?? ''))
  )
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
// Keep the negation with its object. A modifier after "with" starts a new item.
const itemBoundary =
  /\b(?:and|or|but|also|while|though|however|plus|with|yet)\b|(?=\b(?:without|except)\b)|[;!,.](?!\d)/g
const refusal =
  /\b(?:no|never|without|except|exclude[ds]?|omit(?:ted)?|skip|avoid|reject(?:ed)?|remove|leave out|do not|not|cannot|can'?t|won'?t|don'?t|doesn'?t|shouldn'?t|isn'?t|aren'?t|wouldn'?t|couldn'?t|didn'?t)\b/i

// Walk the original sentence, not just the model excerpt. Keep a preceding
// negative for "no X and Y" unless the next part starts an independent action.
function evidenceItems(source: string, quote: string) {
  const text = normalize(source)
  const start = text.indexOf(normalize(quote))
  const end = start + normalize(quote).length
  const parts: { text: string; negative: boolean }[] = []
  let offset = 0
  let carry = false
  function visit(stop: number, separator: string) {
    const part = text.slice(offset, stop).trim()
    const action =
      /^(?:add|include|show|allow|use|display|keep|enable|we|i|please)\b/.test(
        part,
      )
    const negative = refusal.test(part) || (carry && !action)
    if (stop > start && offset < end && part)
      parts.push({ text: part, negative })
    carry = negative && /^(?:and|or)$/.test(separator)
    offset = stop + separator.length
  }
  for (const boundary of text.matchAll(itemBoundary)) {
    visit(boundary.index, boundary[0])
    if (offset >= end) break
  }
  if (offset < end) visit(text.length, '')
  return parts
}
function uncertainItem(part: string) {
  // Exclusion can be definite. Keep other uncertainty markers even in an exclusion.
  return vague.test(part.replace(/\b(?:not|don'?t)\b/g, ''))
}
export function checked(point: Point, source: string): Point {
  if (point.editedByUser) return point
  if (point.label === 'missing') return { ...point, quote: null }
  const quote = found(source, point.quote) ? point.quote : null
  if (!quote) return { ...point, label: 'unclear', quote }
  const keys = words(point.text)
  const evidence = words(quote)
  const supported =
    keys.length > 0 && keys.every((key) => evidence.includes(key))
  const excluded = refusal.test(normalize(point.text))
  const relevant = evidenceItems(source, quote).filter((part) =>
    words(part.text).some((word) => keys.includes(word)),
  )
  // A literal exclusion can include context ("a site without video").
  const literalExclusion =
    excluded && normalize(point.text) === normalize(quote)
  const matchesIntent =
    relevant.length > 0 &&
    relevant.every(
      (part) =>
        !uncertainItem(part.text) &&
        (literalExclusion || part.negative === excluded),
    )
  // Require the exclusion to appear in the quote as well as in the point.
  const supportedExclusion = !excluded || refusal.test(normalize(quote))
  return {
    ...point,
    quote,
    label:
      supported &&
      matchesIntent &&
      supportedExclusion &&
      !uncertainItem(normalize(point.text))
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
// Resolve options from complete client clauses. Never treat an isolated model
// quote as consent. If the client presents alternatives, request clarification.
const uncertainChoice =
  /\b(?:maybe|perhaps|might|possibly|unsure|uncertain|undecided|either|or|if|considering|probably|not sure|not certain|not decided|could|whether)\b|\?/
const preference =
  /(?:^|\s)(?:choose|select|prefer|pick|take|accept|approve|want|go with|going with|opt for|settle on|decided on|like|agree to|proceed with|stick with)\s+(?:the\s+)?$/
const unaffordable =
  /\b(?:too (?:much|expensive|costly|high|pricey)|(?:cannot|can'?t) afford|(?:over|outside|beyond) (?:my |our |the )?budget|unaffordable|no thanks|changed my mind|actually no)\b/
const negativeChoice =
  /\b(?:too|expensive|unaffordable|over budget|out of budget|over my budget|pass on|decline|out of scope|ruled out|against|instead of|rather than)\b/
const endorsement =
  /^(?:(?:is|looks|sounds|seems)\s+)?(?:works|please|thanks|yes|fine|great|good|perfect|approved|accepted|for me|it is|my choice|my pick|fits)\b/

// Treat the rejected alternative as its own clause, retaining its negative cue.
const choiceBoundary =
  /[,;]|\b(?:but|however|while|so)\b|(?=\b(?:instead of|rather than|not (?:option )?[ab]\b)\b)/
function optionChoice(reply: string, hint: Change | null): Change | null {
  const accepted = new Map<string, string>()
  const rejected = new Set<string>()
  for (const sentence of reply.split(/(?<=[.!?;])\s+|\n+/)) {
    const text = normalize(sentence)
    // Reject a trailing objection to the only option, even after a period.
    if (
      accepted.size &&
      unaffordable.test(text) &&
      !/\b(?:option\s+[ab]|b)\b/.test(text)
    )
      return null
    if (
      !/\b(?:option\s+[ab]|b)\b/i.test(text) &&
      !/\bA\b/.test(sentence) &&
      !/^a[.!?]?$/.test(text)
    )
      continue
    if (unaffordable.test(text) && !/\b(?:option\s+a|a)\b/.test(text))
      return null
    // "B. What is the deadline?" has a separate question, not a tentative choice.
    if (uncertainChoice.test(text)) return null
    const clauses = text.split(choiceBoundary)
    for (const clause of clauses) {
      if (unaffordable.test(clause) && !/\b[ab]\b/.test(clause)) return null
      const clean = clause
        .trim()
        .replace(/[.!]+$/, '')
        .trim()
      for (const match of clean.matchAll(/\b(?:option\s+)?([ab])\b/g)) {
        const id = match[1].toUpperCase()
        const before = clean.slice(0, match.index).trimStart()
        const after = clean.slice(match.index + match[0].length).trim()
        // Do not interpret the article in "a gallery" as an option.
        if (
          match[0] === 'a' &&
          after &&
          !endorsement.test(after) &&
          !/^(?:is|was|seems|looks|sounds)\b/.test(after)
        )
          continue
        if (refusal.test(clean) || negativeChoice.test(clean)) {
          rejected.add(id)
          continue
        }
        const direct = !before || before === 'please' || before === 'yes'
        if (
          (direct && (!after || endorsement.test(after))) ||
          preference.test(before)
        ) {
          accepted.set(id, sentence.trim())
        }
      }
    }
  }
  if (accepted.size !== 1) return null
  const [id, sentence] = [...accepted][0]
  if (rejected.has(id)) return null
  // Keep the original context visible even if the model supplied a short quote.
  const quote =
    hint?.newValue === id &&
    hint.quote.trim() &&
    normalize(hint.quote) === normalize(sentence)
      ? hint.quote
      : sentence
  return { pointId: 'chosen', oldValue: '', newValue: id, quote }
}

export function preview(d: Draft, choice: Change | null, answers: Change[]) {
  const reply = mask(d.reply)
  const selected = optionChoice(reply, choice)
  const changes: Change[] = []
  if (selected && d.options.some((o) => o.id === selected.newValue)) {
    changes.push({ ...selected, oldValue: d.chosen ?? 'To be confirmed' })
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
  const proposed = d.changes.find((c) => c.pointId === 'chosen')
  const chosen =
    proposed &&
    optionChoice(mask(d.reply), proposed)?.newValue === proposed.newValue &&
    d.options.some((o) => o.id === proposed.newValue)
      ? proposed.newValue
      : null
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
