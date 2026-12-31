// AI-drafted, needs my review. Each expected phrase is one requirement.
import { analyse } from '../src/server/ai.ts'
import { mask, found, checked } from '../src/logic/brief.ts'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'
const cases = [
  [
    'We need a modern website quickly. Show our menu and let people order cakes.',
    ['modern', 'quickly', 'menu', 'order cakes'],
  ],
  [
    'Build one page with a contact form. Budget Rs 25,000.',
    ['one page', 'contact form', '25,000'],
  ],
  [
    'Include a separate gallery page. I will send photos.',
    ['gallery', 'photos'],
  ],
  ['Add online booking by 20/01/2027.', ['booking', '20/01/2027']],
  [
    'Maybe add reviews. I need directions and a map.',
    ['reviews', 'directions', 'map'],
  ],
  ['Please host the site and update prices monthly.', ['host', 'prices']],
  ['I need a blog. Around Rs 12,000 is fine.', ['blog', '12,000']],
  [
    'We want three pages and a newsletter signup.',
    ['three pages', 'newsletter'],
  ],
  [
    'Done means checkout works on mobile. Include a cart.',
    ['checkout', 'cart'],
  ],
  ['I have hosting. Add a team page and an FAQ.', ['hosting', 'team', 'FAQ']],
  [
    'Launch on 15 March. Please add a donation button.',
    ['15 March', 'donation'],
  ],
  ['Use a green background. Our writer supplies copy.', ['green', 'writer']],
  [
    'A portfolio with video and a contact page please.',
    ['portfolio', 'video', 'contact'],
  ],
  [
    'I need one page but a separate gallery page too.',
    ['one page', 'separate gallery'],
  ],
  [
    'Maybe a chatbot. Add search and filters.',
    ['chatbot', 'search', 'filters'],
  ],
  [
    'Show class timings and support registration. Budget Rs 9,000.',
    ['timings', 'registration', '9,000'],
  ],
  [
    'We need a shop with delivery tracking. We handle upkeep.',
    ['shop', 'tracking', 'upkeep'],
  ],
  ['Use our logo. Include a map. Call +91 98765 43210.', ['logo', 'map']],
  [
    'Let customers download invoices and pay online.',
    ['invoices', 'pay online'],
  ],
  [
    'Make a pricing page and add live chat. Finish by 1 May.',
    ['pricing', 'live chat', '1 May'],
  ],
]
const dir = process.env.BRIEFREADY_EVAL === 'v2' ? 'evaluation/results/v2' : 'evaluation/results'
await mkdir(dir, { recursive: true })
let total = 0,
  hits = 0,
  bad = 0,
  count = 0,
  confirmed = 0
for (const [index, [message, expected]] of cases.entries()) {
  const path = dir + '/' + (index + 1) + '.json'
  let result
  try {
    result = JSON.parse(await readFile(path, 'utf8'))
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
    await wait(12500)
    try {
      result = { message, expected, ...(await analyse(message)) }
      await writeFile(path, JSON.stringify(result, null, 2))
    } catch (e) {
      console.log('Stopped at', index + 1, e.status)
      process.exitCode = 1
      break
    }
  }
  if (result.message !== message)
    throw Error('Input changed. Use a fresh results directory.')
  count++
  const source = mask(message)
  for (const p of result.points.filter((p) => p.label === 'confirmed')) {
    confirmed++
    if (!found(source, p.quote) || checked(p, source).label !== 'confirmed')
      bad++
  }
  const missing = expected.filter(
    (s) =>
      !result.points.some(
        (p) =>
          p.label !== 'missing' &&
          found(source, p.quote) &&
          p.text.toLowerCase().includes(s.toLowerCase()),
      ),
  )
  if (missing.length) console.log(index + 1, 'missed', missing)
  hits += expected.length - missing.length
  total += expected.length
}
console.log({
  count,
  hits,
  total,
  confirmed,
  bad,
  percent: (100 * hits) / total,
})
