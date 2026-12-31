// A category prioritises a gap. The client's specific subject anchors the wording.
import type { Category, Point } from '../shared/types'
export type Question = {
  id: string
  pointId: string
  category: Category
  text: string
  why: string
  examples: string[]
  suggestion: string
}
const topics: [RegExp, string][] = [
  [/\b(cakes?|bakery|baking|pastry|cupcakes?)\b/i, 'cake orders'],
  [/\b(tutor\w*|lesson\w*|tuition|maths?)\b/i, 'tutoring'],
  [/\b(clinic|doctor|dentist|patient\w*)\b/i, 'the clinic'],
  [/\b(gym|fitness|workout\w*|yoga)\b/i, 'the gym'],
  [/\b(portfolio|photograph\w*|artwork)\b/i, 'your portfolio'],
  [/\b(menu|cafe|restaurant)\b/i, 'the menu'],
  [/\b(shop|store|products?)\b/i, 'the shop'],
]
export function subject(message: string) {
  const match = topics.find(([rule]) => rule.test(message))
  if (match) return match[1]
  const first = message
    .split(/[.?!\n]/)[0]
    .replace(/^(?:please|we want|i want|i need|we need|build|make)\s+/i, '')
    .trim()
  return (
    '“' +
    (first.split(/\s+/).slice(0, 6).join(' ') || message.slice(0, 38)) +
    '”'
  )
}
// A first round fits on a phone. Remaining gaps stay available in the project.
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
export function gapQuestion(category: Category, topic: string) {
  const prompts: Record<Category, [string, string, string[]]> = {
    deadline: [
      'What date should the website for ' + topic + ' be ready?',
      'A date helps plan what can be ready first.',
      ['No fixed date', 'Before our next event'],
    ],
    budget: [
      'How much can you spend on the site for ' + topic + '?',
      'A limit helps keep each option affordable.',
      ['I have no fixed limit', 'Please suggest a price'],
    ],
    pages: [
      'Which pages should people see for ' + topic + '?',
      'This decides how many screens to design.',
      ['One page', 'Home, About and Contact'],
    ],
    features: [
      'What should visitors be able to do on the site for ' + topic + '?',
      'This decides what needs to work, beyond reading.',
      ['Send an enquiry', 'Book a time', 'Place an order'],
    ],
    content: [
      'Who will supply the words and photos for ' + topic + '?',
      'We need to know who will prepare the material.',
      ['I will provide both', 'Please prepare them for me'],
    ],
    done: [
      'What must work before you accept the site for ' + topic + '?',
      'We can check this together before you sign off.',
      ['All links work on my phone', 'I can complete a test enquiry'],
    ],
    hosting: [
      'Who will put the website for ' + topic + ' online?',
      'This tells us who will arrange its home on the internet.',
      ['I already have a provider', 'Please set it up for me'],
    ],
    upkeep: [
      'Who will update the site for ' + topic + ' after launch?',
      'This tells us who handles changes later.',
      ['I will update it', 'I want ongoing help'],
    ],
  }
  const [text, why, examples] = prompts[category]
  return {
    text,
    why,
    examples,
    suggestion: 'Suggestion only: ' + examples[0] + '.',
  }
}
export function draftQuestions(
  message: string,
  points: Point[],
  limit = 7,
): Question[] {
  const topic = subject(message).replace(
    /\b(?:scope|label|unclear)\b/gi,
    'details',
  )
  const result: Question[] = []
  const seen = new Set<string>()
  for (const category of priority) {
    const open = points.filter(
      (p) => p.category === category && p.label !== 'confirmed',
    )
    const point = open.find((p) => p.label === 'unclear') ?? open[0]
    if (!point) continue
    const q = gapQuestion(category, topic)
    // A model paraphrase is never attributed to the client without direct evidence.
    if (
      point.label === 'unclear' &&
      point.quote &&
      !/\b(?:scope|label|unclear)\b/i.test(point.quote)
    ) {
      const phrase = point.quote
      const context =
        'For ' +
        topic +
        ', you mentioned “' +
        phrase.replace(/[?]/g, '').slice(0, 110) +
        '”. '
      const request: Record<Category, string> = {
        deadline: 'What exact date do you have in mind?',
        budget: 'What is the highest amount you can spend?',
        pages: 'Which pages do you mean?',
        features: 'What should someone be able to do here?',
        content: 'Who will provide this material?',
        done: 'What would count as finished?',
        hosting: 'Who will put the site online?',
        upkeep: 'Who will make these updates?',
      }
      q.text = context + request[category]
    }
    if (seen.has(q.text)) continue
    seen.add(q.text)
    result.push({ ...q, category, id: 'q' + result.length, pointId: point.id })
  }
  return result.slice(0, Math.min(8, limit))
}
export const unsure = "I'm not sure"
export function clarify(category: Category, value: string) {
  if (
    value === unsure ||
    !/\b(soon|quickly|asap|not too (?:expensive|much)|maybe|around|possibly|cheap|reasonable|modern|affordable|low cost|later|some time|perhaps|roughly|might|probably|flexible|not sure|tbd|not decided|up to you|whenever)\b|\?/i.test(
      value,
    )
  )
    return null
  const request: Record<Category, string> = {
    deadline: 'Which exact date should we use?',
    budget: 'What is the highest amount you can spend?',
    features: 'Should we include this in the first version, yes or no?',
    pages: 'Which page should we include first?',
    content: 'Will you send the words and photos yourself?',
    done: 'Which single task should we test together?',
    hosting: 'Do you have a place to put the site online already?',
    upkeep: 'Who will update it next month?',
  }
  return request[category]
}
