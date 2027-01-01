// Five synthetic first rounds. Run against the v2 Worker with real Gemini.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { draftQuestions } from '../src/logic/questions.ts'

const examples = [
  [
    'bakery',
    'Our cake shop needs online ordering and a cake menu. The budget is Rs 25,000. We can supply photos.',
    /cake/i,
  ],
  [
    'tutor',
    'Maths tutor here. I want to accept bookings for online lessons. I have a budget of Rs 18,000.',
    /tutor/i,
  ],
  [
    'clinic',
    'A clinic for children. Patients should book a visit. We have our own hosting. We need this soon.',
    /clinic/i,
  ],
  [
    'gym',
    'Our gym needs a class timetable and a membership form. We have our own domain and hosting.',
    /gym/i,
  ],
  [
    'portfolio',
    'I am a photographer. I need my portfolio quickly with a gallery. I have a budget of Rs 40,000.',
    /portfolio/i,
  ],
]
const site = process.env.LIVE_URL
const folder = 'evaluation/results/v2/questions'
await mkdir(folder, { recursive: true })
const wording = new Set()
for (const [key, message, anchor] of examples) {
  const file = folder + '/' + key + '.json'
  let result
  try {
    result = JSON.parse(await readFile(file, 'utf8'))
  } catch (e) {
    if (e.code !== 'ENOENT' || !site) throw e
    await wait(13000)
    const r = await fetch(site + '/api', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'analyse', message }),
    })
    if (!r.ok) {
      console.log('Stopped', key, r.status)
      process.exitCode = 1
      break
    }
    result = { message, ...(await r.json()) }
    await writeFile(file, JSON.stringify(result, null, 2))
  }
  assert.equal(result.message, message)
  const list = draftQuestions(message, result.points)
  assert(list.length > 0 && list.length <= 7)
  for (const q of list) {
    assert.match(q.text, anchor)
    assert.equal(q.text.split('?').length, 2)
    assert(!wording.has(q.text))
    wording.add(q.text)
    assert.equal(
      result.points.filter((p) => p.id === q.pointId && p.label === 'confirmed')
        .length,
      0,
    )
    assert.doesNotMatch(q.text, /\b(?:scope|unclear|label|CMS|SEO|SSL)\b/i)
  }
  console.log(key, list.length, list[0].text)
}
console.log('Distinct prompts', wording.size)
