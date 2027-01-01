// Offline bakery example follows the same review and approval path.
import { complete, conflicts, preview, ranked } from './brief'
import type { Draft, Point, Option } from '../shared/types'

export const example =
  'We need a modern website quickly. Show our menu and let people order cakes.'
export const response = 'B. Need it by 20 January.'
export function sample() {
  const items: [Point['category'], string, Point['label']][] = [
    ['features', 'Show our menu', 'confirmed'],
    ['features', 'let people order cakes', 'confirmed'],
    ['pages', 'modern website', 'unclear'],
    ['deadline', 'quickly', 'unclear'],
  ]
  const points = complete(
    items.map(([category, text, label]) => ({
      id: '',
      category,
      text,
      label,
      quote: text,
      editedByUser: false,
    })),
  )
  return { points, unused: [], conflicts: conflicts(points) }
}
export const options: Option[] = [
  {
    id: 'A',
    name: 'Basic',
    includes: ['Menu page', 'Cake order request form'],
    notIncluded: ['Online payment', 'Order tracking'],
  },
  {
    id: 'B',
    name: 'Fuller',
    includes: ['Menu page', 'Cake order form', 'Online payment'],
    notIncluded: ['Delivery tracking'],
  },
]
export function sampleReply(d: Draft) {
  const deadline = d.points.find((p) => p.category === 'deadline')!
  const date = d.reply.match(/20 January/i)?.[0]
  return preview(
    d,
    null,
    date
      ? [
          {
            pointId: deadline.id,
            oldValue: deadline.text,
            newValue: date,
            quote: date,
          },
        ]
      : [],
  )
}
export function share(d: Draft, prompts = ranked(d.points)) {
  return [
    'Which option would you prefer?',
    ...d.options.map((o) =>
      [
        o.id + ' · ' + o.name,
        'Includes: ' + o.includes.join(', '),
        'Not included: ' + o.notIncluded.join(', '),
      ].join('\n'),
    ),
    'Please reply with A or B and answer these questions:',
    ...prompts,
    ...d.conflicts.map((c) => c.reason),
  ].join('\n\n')
}
