// Request boundaries also used by the offline sample.
import { z } from 'zod'
export const categoriesSchema = z.enum([
  'pages',
  'features',
  'content',
  'deadline',
  'budget',
  'done',
  'hosting',
  'upkeep',
])
const line = z.string().trim().min(1).max(500)
const evidence = z.object({
  category: categoriesSchema,
  text: line,
  label: z.enum(['confirmed', 'unclear', 'missing']),
  quote: z.string().nullable(),
})
const option = z.object({
  id: z.enum(['A', 'B']),
  name: line,
  includes: z.array(line).min(1).max(10),
  notIncluded: z.array(line).min(1).max(10),
})
export const analysis = z.object({ points: z.array(evidence).min(1).max(40) })
export const suggestions = z
  .object({ options: z.array(option).length(2) })
  .refine((r) => r.options[0]?.id === 'A' && r.options[1]?.id === 'B')
export const reading = z.object({
  chosen: z.enum(['A', 'B']).nullable(),
  quote: z.string().nullable(),
  answers: z
    .array(z.object({ pointId: line, newValue: line, quote: line }))
    .max(40),
})
const message = z.string().trim().min(1).max(4000)
const points = z
  .array(evidence.extend({ id: line, editedByUser: z.boolean() }))
  .min(1)
  .max(40)
export const input = z.discriminatedUnion('action', [
  z.object({ action: z.literal('analyse'), message }),
  z.object({ action: z.literal('suggestOptions'), message, points }),
  z.object({
    action: z.literal('readReply'),
    message,
    points,
    options: suggestions.shape.options,
    reply: message,
  }),
])
// Validate arrays before rendering data saved in an older or damaged browser session.
export const storedDraft = z.object({
  message: z.string(),
  reply: z.string(),
  chosen: z.enum(['A', 'B']).nullable(),
  points: z.array(points.element),
  options: z.array(
    z.object({
      id: z.enum(['A', 'B']),
      name: z.string(),
      includes: z.array(z.string()),
      notIncluded: z.array(z.string()),
    }),
  ),
  unused: z.array(z.string()),
  conflicts: z.array(
    z.object({ pointIds: z.array(z.string()), reason: z.string() }),
  ),
  changes: z.array(
    z.object({
      pointId: line,
      oldValue: z.string(),
      newValue: line,
      quote: z.string(),
    }),
  ),
  prompts: z
    .array(
      z.union([
        z.string().max(500),
        z.object({ text: z.string().max(500), pointId: z.string().max(80) }),
      ]),
    )
    .max(7)
    .optional(),
  approvedOn: z.string().optional(),
})
export type Input = z.infer<typeof input>
