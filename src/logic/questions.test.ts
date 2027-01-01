// Questions must sound like a continuation of this client's message.
import { describe, it, expect } from 'vitest'
import { complete } from './brief'
import { draftQuestions, clarify } from './questions'
import type { Point } from '../shared/types'
const examples = [
  ['Our cake shop needs a menu and cake orders.', /cake|bakery/i],
  ['I am a tutor teaching maths lessons online.', /tutor|lesson/i],
  ['Make a clinic website so patients can book.', /clinic|patient/i],
  ['Our gym has fitness classes and membership plans.', /gym|fitness/i],
  ['I want a portfolio of my photography projects.', /portfolio|photography/i],
] as const

describe('First questions', () => {
  it.each(examples)('uses context from %s', (message, anchor) => {
    const initial = draftQuestions(message, complete([]))
    expect(initial.length).toBeGreaterThan(2)
    expect(initial.length).toBeLessThanOrEqual(7)
    expect(initial[0].category).toBe('deadline')
    expect(new Set(initial.map((q) => q.text)).size).toBe(initial.length)
    for (const q of initial) {
      expect(q.text).toMatch(anchor)
      expect(q.text.match(/\?/g)).toHaveLength(1)
      expect(q.text).not.toMatch(/scope|unclear|label|CMS|SEO/i)
      expect(q.examples.length).toBeGreaterThan(1)
      expect(q.why).toBeTruthy()
    }
  })
  it('skips confirmed gaps and uses the client wording for unclear ones', () => {
    const points = complete([
      {
        category: 'budget',
        text: '$500',
        label: 'confirmed',
        id: 'b',
        quote: '$500',
        editedByUser: false,
      },
      {
        category: 'deadline',
        text: 'very soon',
        label: 'unclear',
        id: 'd',
        quote: 'very soon',
        editedByUser: false,
      },
    ])
    const q = draftQuestions('I repair violins. $500, very soon.', points)
    expect(q.some((a) => a.category === 'budget')).toBe(false)
    expect(q[0].text).toMatch(/very soon/)
    expect(q[0].text).toMatch(/violin/)
    expect(
      draftQuestions(
        'A site',
        points.map((p) => ({ ...p, label: 'confirmed' }) as Point),
      ),
    ).toEqual([])
  })
  it('prepares one concrete suggestion for a weak reply', () => {
    expect(clarify('deadline', 'soon')).toMatch(/date/i)
    expect(clarify('budget', 'not too expensive')).toMatch(/amount|spend/i)
    expect(clarify('features', 'maybe')).toMatch(/yes|include/i)
    expect(clarify('deadline', '20 January')).toBeNull()
    expect(clarify('deadline', "I'm not sure")).toBeNull()
  })
})
it('does not attribute invented jargon to a client when evidence is absent', () => {
  const message = 'Maths tutor here. Book lessons online.'
  const points = complete([
    {
      category: 'pages',
      text: 'project scope',
      label: 'unclear',
      id: 'p0',
      quote: null,
      editedByUser: false,
    },
  ])
  const question = draftQuestions(message, points).find(
    (q) => q.category === 'pages',
  )!
  expect(question.text).not.toMatch(/scope|you mentioned/)
  expect(question.text).toMatch(/tutoring/)
})

it.each([
  ['Cake shop, customers order cakes', 'flavour', 'cake'],
  ['Tutor for online lessons', 'lesson', 'subject'],
  ['Clinic for children', 'visit', 'patient'],
  ['Gym and fitness classes', 'class', 'trainer'],
  ['Photographer portfolio', 'project', 'collection'],
])('makes next actions specific to %s', (message, example, detail) => {
  const list = draftQuestions(message, complete([]))
  const features = list.find((q) => q.category === 'features')!
  expect(features.examples.join(' ').toLowerCase()).toContain(example)
  expect(
    list
      .find((q) => q.category === 'pages')!
      .examples.join(' ')
      .toLowerCase(),
  ).toContain(detail)
  expect(new Set(list.map((q) => q.category)).size).toBe(list.length)
})
it('makes a narrow clarification for a mentioned optional feature', () => {
  const points = complete([
    {
      id: 'p0',
      text: 'maybe a gallery',
      category: 'features',
      quote: 'maybe a gallery',
      label: 'unclear',
      editedByUser: false,
    },
  ])
  const q = draftQuestions('A cake shop with maybe a gallery.', points).find(
    (t) => t.category === 'features',
  )!
  expect(q.text).toMatch(/maybe a gallery/)
  expect(q.examples[0]).toMatch(/include/i)
  expect(q.examples[1]).toMatch(/leave out/i)
})
it('keeps a deadline suggestion separate from client evidence', () => {
  const gap = draftQuestions('A site for our clinic.', complete([]))[0]
  expect(gap.suggestion).toMatch(/^Suggestion/)
  expect(gap.examples).not.toContain(gap.suggestion)
  expect(clarify('deadline', 'in a bit')).toMatch(/date/i)
  expect(clarify('budget', 'as little as possible')).toMatch(/spend/i)
})
