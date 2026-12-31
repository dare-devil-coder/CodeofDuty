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
