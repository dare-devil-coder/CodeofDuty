// Requirements must be traceable to client data.
import { expect, it } from 'vitest'
import {
  checked,
  mask,
  found,
  empty,
  complete,
  ranked,
  unused,
  approve,
  preview,
  summary,
  conflicts,
  categories,
} from './brief'
import { sample, options, sampleReply, response } from './sample'
import type { Point } from '../shared/types'
const point: Point = {
  id: 'x',
  category: 'pages',
  text: 'one page',
  quote: 'one page',
  label: 'confirmed',
  editedByUser: false,
}
it('masks contacts without masking money or dates', () => {
  expect(
    mask(
      'Call +91 98765 43210 or test+demo@example.com, Rs 25,000, 20/01/2027',
    ),
  ).toBe('Call [phone] or [email], Rs 25,000, 20/01/2027')
  expect(mask('Call (987) 654-3210')).not.toContain('654')
  expect(mask('Rs 1500000000')).toBe('Rs 1500000000')
})
it('compares case, spacing and curly quotes, rejects blank and fake evidence', () => {
  expect(found('CLIENT’S   Menu', "client's menu")).toBe(true)
  expect(found('abc', ' ')).toBe(false)
  expect(checked(point, 'two pages')).toMatchObject({
    label: 'unclear',
    quote: null,
  })
  expect(checked({ ...point, quote: null }, 'one page').label).toBe('unclear')
  expect(checked({ ...point, label: 'missing' }, 'one page').quote).toBe(null)
  expect(
    checked({ ...point, editedByUser: true, quote: null }, ''),
  ).toMatchObject({ label: 'confirmed', quote: null })
})
it.each([
  'one gallery page',
  'one page 2',
  'one page 20/01/2027',
  'one page Rs 25,000',
])('requires all numbers and key words for %s', (text) => {
  expect(checked({ ...point, text }, 'one page').label).toBe('unclear')
})
it.each([
  'maybe',
  'around',
  'don’t',
  'modern',
  'quickly',
  'roughly',
  'possibly',
])('scopes %s to one item', (term) => {
  const quote = 'Show the menu and ' + term + ' add a gallery'
  expect(checked({ ...point, text: 'Show the menu', quote }, quote).label).toBe(
    'confirmed',
  )
  expect(checked({ ...point, text: 'add a gallery', quote }, quote).label).toBe(
    'unclear',
  )
})
it('fills eight gaps, ranks only open points and identifies unused sentences', () => {
  const points = complete([point])
  expect(new Set(points.map((p) => p.category))).toEqual(new Set(categories))
  expect(ranked(points)).toHaveLength(3)
  expect(ranked(points)[0]).toMatch(/when/i)
  expect(ranked([point])).toEqual([])
  expect(ranked([{ ...point, label: 'unclear' }])[0]).toContain('one page')
  expect(unused('One page. Hello!', points)).toEqual(['Hello!'])
})
it('flags mutually exclusive layouts and keeps the conflict unresolved', () => {
  const points = [point, { ...point, id: 'y', text: 'a separate gallery page' }]
  expect(conflicts(points)[0].pointIds).toEqual(['x', 'y'])
  expect(conflicts([point])).toEqual([])
  expect(summary({ ...empty, points, conflicts: conflicts(points) })).toContain(
    'To be confirmed',
  )
})
it.each(['B', 'option B', response])(
  'previews %s before a dated approval',
  (reply) => {
    const d = { ...empty, ...sample(), options, reply }
    const changes = sampleReply(d)
    expect(changes[0]).toMatchObject({
      oldValue: 'To be confirmed',
      newValue: 'B',
    })
    expect(d.chosen).toBeNull()
    const after = approve({ ...d, changes }, '2027-01-01')
    expect(after.chosen).toBe('B')
    expect(after.approvedOn).toBe('2027-01-01')
    expect(summary(after)).toContain(options[1].name)
    expect(summary(after)).toContain('Checklist')
    if (reply === response) {
      expect(changes[1].oldValue).toBe('quickly')
      expect(summary(after)).toContain('20 January')
    }
  },
)
it('rejects invalid reply evidence and unknown points', () => {
  const d = { ...empty, options, points: [point], reply: 'hello' }
  const c = { pointId: 'x', oldValue: 'x', newValue: 'A', quote: 'option A' }
  expect(preview(d, c, [c, { ...c, pointId: 'bad', quote: 'hello' }])).toEqual(
    [],
  )
})
it('looks outside a short quote for uncertainty without blaming adjacent clauses', () => {
  expect(checked(point, 'Maybe one page').label).toBe('unclear')
  expect(checked(point, 'Maybe a forum but one page').label).toBe('confirmed')
  expect(checked(point, 'One page and maybe live chat').label).toBe('confirmed')
})
it('rejects an answer with invented values even if the quote exists', () => {
  const draft = { ...empty, reply: 'Rs 12,000', points: [point] }
  expect(
    preview(draft, null, [
      { pointId: 'x', quote: 'Rs 12,000', oldValue: '', newValue: 'Rs 25,000' },
    ]),
  ).toEqual([])
})
it('refuses invented changes to an existing point', () => {
  const draft = { ...empty, reply: 'Rs 12,000', points: [point] }
  expect(
    preview(draft, null, [
      {
        pointId: point.id,
        quote: 'Rs 12,000',
        oldValue: '',
        newValue: 'Rs 25,000',
      },
    ]),
  ).toEqual([])
})

// A provider may return just the option letter. The surrounding reply is authoritative.
it.each([
  "Don't choose B",
  'not B',
  'B is too much',
  'B is too expensive.',
  'Please avoid option B.',
  'I reject B.',
  'I can’t afford B.',
  'I do not want option B.',
  'B is out of scope.',
  'No to B.',
  'A or B?',
  'Maybe B.',
  'I am not sure about B.',
  'Should we pick B?',
  'B or A would work.',
  'I choose B. Actually, not B.',
  'B. I changed my mind, please reject B.',
  'I choose A. I choose B.',
])('does not let short AI evidence override "%s"', (reply) => {
  const draft = { ...empty, ...sample(), options, reply }
  const choice = { pointId: 'chosen', oldValue: '', newValue: 'B', quote: 'B' }
  for (const quote of ['B', reply]) {
    const changes = preview(draft, { ...choice, quote }, [])
    expect(changes.filter((c) => c.pointId === 'chosen')).toEqual([])
    const final = approve({ ...draft, changes })
    expect(final.chosen).toBeNull()
    expect(summary(final)).toContain('Option: To be confirmed')
  }
})

it.each([
  ['Not A, I choose B', 'B'],
  ['I prefer A, not B.', 'A'],
  ['No to option B. Let’s go with A.', 'A'],
  ['Please pick B instead of A.', 'B'],
  ['Option A is too much, so I’ll take B.', 'B'],
  ['I want option A.', 'A'],
  ['B. Need it by 20 January.', 'B'],
  ['I choose B. What is the budget?', 'B'],
])(
  'uses only a positive choice in %s, from preview through the checklist',
  (reply, id) => {
    const d = { ...empty, ...sample(), options, reply }
    const changes = preview(d, null, [])
    expect(d.chosen).toBeNull()
    expect(summary(d)).toContain('Option: To be confirmed')
    expect(changes.find((c) => c.pointId === 'chosen')?.newValue).toBe(id)
    const result = approve({ ...d, changes }, '2027-01-01')
    expect(result.chosen).toBe(id)
    expect(summary(result)).toContain(options.find((o) => o.id === id)!.name)
  },
)

it.each([
  ['No online payment', 'online payment'],
  ['No online payment', 'No online payment'],
  ['We do not need chat', 'chat'],
  ['Skip the newsletter', 'newsletter'],
  ['Leave out the map', 'map'],
  ['A site without video', 'video'],
  ['We won’t need a shopping cart', 'shopping cart'],
  ['Search is not required', 'Search'],
  ['Exclude online payment but include cash', 'online payment'],
])(
  'does not turn a rejected request into a wanted feature: %s',
  (source, quote) => {
    const p = { ...point, text: quote.replace(/^No /, ''), quote }
    expect(checked(p, source).label).toBe('unclear')
    expect(checked({ ...p, quote: source, text: source }, source).label).toBe(
      'confirmed',
    )
  },
)
it.each([
  ['Show the menu with maybe a gallery', 'Show the menu', 'gallery'],
  ['Show opening hours with perhaps a map', 'Show opening hours', 'map'],
  ['Add a booking form plus maybe a newsletter', 'booking form', 'newsletter'],
  ['Maybe a calendar with a fixed price list', 'fixed price list', 'calendar'],
  ['A modern shop with card payments', 'card payments', 'modern shop'],
  ['Show the menu without online payment', 'Show the menu', 'online payment'],
])('checks independent items in %s', (message, clear, open) => {
  for (const quote of [message, clear])
    expect(checked({ ...point, text: clear, quote }, message).label).toBe(
      'confirmed',
    )
  for (const quote of [message, open])
    expect(checked({ ...point, text: open, quote }, message).label).toBe(
      'unclear',
    )
})
it('checks whole numbers, not a single digit in a larger number', () => {
  expect(
    checked({ ...point, text: '1', quote: '1' }, 'I need 10 pages.').label,
  ).toBe('unclear')
})
it('keeps a date when the choice is unclear, with no option approved', () => {
  const d = {
    ...empty,
    ...sample(),
    options,
    reply: 'A or B? Need it by 20 January.',
  }
  const changes = sampleReply(d)
  expect(changes).toHaveLength(1)
  expect(changes[0].newValue).toBe('20 January')
  expect(approve({ ...d, changes }).chosen).toBeNull()
})
it('checks the complete reply again before accepting a saved stale choice', () => {
  const d = {
    ...empty,
    options,
    reply: 'No to B.',
    changes: [{ pointId: 'chosen', oldValue: '', newValue: 'B', quote: 'B' }],
  }
  expect(approve(d).chosen).toBeNull()
})
it('keeps exclusions as exclusions when approving reply evidence', () => {
  const draft = { ...empty, points: [point], reply: 'No online payment' }
  const changes = preview(draft, null, [
    {
      pointId: point.id,
      oldValue: '',
      newValue: 'online payment',
      quote: 'online payment',
    },
  ])
  const result = approve({ ...draft, changes })
  expect(summary(result)).not.toContain('[x] online payment')
})
it.each([
  'B, no thanks.',
  'I choose B, but it costs too much.',
  'I prefer B, although I cannot afford it.',
  'Option B instead of A?',
  'B. Actually no, that is outside our budget.',
])('checks a rejection following a choice in %s', (reply) => {
  expect(preview({ ...empty, options, reply }, null, [])).toEqual([])
})
it.each([
  'No online payment or delivery',
  'Do not add delivery and online payment',
])('negation in a list applies to both items in %s', (source) => {
  expect(
    checked(
      { ...point, quote: 'online payment', text: 'online payment' },
      source,
    ).label,
  ).toBe('unclear')
  expect(
    checked({ ...point, quote: 'delivery', text: 'delivery' }, source).label,
  ).toBe('unclear')
})
it('keeps a clear main requirement when a modifier introduces a separate uncertain part', () => {
  const source = 'Show the menu with maybe a gallery'
  expect(
    checked({ ...point, text: 'Show the menu', quote: 'Show the menu' }, source)
      .label,
  ).toBe('confirmed')
  expect(
    checked({ ...point, text: 'gallery', quote: 'gallery' }, source).label,
  ).toBe('unclear')
})
it('ignores an unrelated question containing the article a', () => {
  expect(
    sampleReply({
      ...empty,
      ...sample(),
      options,
      reply: 'B. Can we add a map?',
    })[0]?.newValue,
  ).toBe('B')
})
it('does not discard unambiguous changes when rejecting an option', () => {
  const reply = "I don't want option B. Need it by 20 January."
  const draft = { ...empty, ...sample(), options, reply }
  const changes = sampleReply(draft)
  const result = approve({ ...draft, changes })
  expect(result.chosen).toBeNull()
  expect(summary(result)).toContain('20 January')
})
