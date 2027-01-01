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
// Examples belong to a single business and never become answers unless tapped.
const contexts: Record<
  string,
  { pages: string; actions: string[]; material: string; check: string }
> = {
  'cake orders': {
    pages: 'Cake menu and prices',
    actions: ['Choose a flavour', 'Request a custom cake', 'Send an order'],
    material: 'cake photos and prices',
    check: 'A customer can request a cake',
  },
  tutoring: {
    pages: 'Subjects and fees',
    actions: ['Book a trial lesson', 'Ask about fees', 'See available times'],
    material: 'lesson notes and photos',
    check: 'A parent can book one lesson',
  },
  'the clinic': {
    pages: 'Patient information',
    actions: ['Request a visit', 'Find opening hours', 'Call reception'],
    material: 'doctor profiles and photos',
    check: 'A patient can request a visit',
  },
  'the gym': {
    pages: 'Trainers and classes',
    actions: ['Join a class', 'Book a trial', 'Compare memberships'],
    material: 'trainer details and photos',
    check: 'A member can see the right class time',
  },
  'your portfolio': {
    pages: 'Collections and contact',
    actions: ['View a project', 'Request a quote', 'Enquire about a shoot'],
    material: 'project captions and images',
    check: 'My photos open clearly on a phone',
  },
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
export function gapQuestion(category: Category, topic: string, message = '') {
  const specific = contexts[topic]
  const task = message.match(
    /\b(?:book|order|register|pay|download|send|view|show|compare|display|upload)\b[^.;!?\n]{2,54}/i,
  )?.[0]
  const exampleTest = task
    ? 'I can test this on my phone: “' + task.trim() + '”'
    : specific?.check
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
  const [text, why, defaults] = prompts[category]
  let examples = defaults
  if (category === 'pages' && specific) examples = [specific.pages, ...defaults]
  if (category === 'features' && specific) examples = specific.actions
  if (category === 'done' && exampleTest)
    examples = [exampleTest, 'I can use the whole site on a phone']
  const reason =
    category === 'content' && specific
      ? 'We need someone to prepare the ' + specific.material + '.'
      : why
  return {
    text,
    why: reason,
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
    const q = gapQuestion(
      category,
      topic,
      message.replace(/\b(?:scope|label|unclear)\b/gi, 'details'),
    )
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
      if (
        category === 'features' &&
        /\b(maybe|might|possibly|perhaps|optional|could|not sure)\b/i.test(
          phrase,
        )
      ) {
        q.text = context + 'Should we include that in the first version?'
        q.examples = ['Yes, include this', 'No, leave out this item']
      }
      if (
        category === 'pages' &&
        /\b(modern|clean|professional|simple|stylish)\b/i.test(phrase)
      ) {
        q.text = context + 'Which look do you prefer?'
        q.examples = [
          'Large photos and a little text',
          'Mostly words with small photos',
        ]
      }
      q.suggestion = 'Suggestion only: ' + q.examples[0] + '.'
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
    !/\b(soon|quickly|asap|not too (?:expensive|much)|maybe|in a bit|as little as possible|no idea|as soon as possible|some day|sometime|around|possibly|cheap|reasonable|modern|affordable|low cost|later|some time|perhaps|roughly|might|probably|flexible|not sure|tbd|not decided|up to you|whenever)\b|\?/i.test(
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
