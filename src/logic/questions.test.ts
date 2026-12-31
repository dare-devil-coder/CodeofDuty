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
