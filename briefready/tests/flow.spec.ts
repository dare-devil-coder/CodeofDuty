// Exercise the public interface without actually messaging a client.
import { test, expect, type Page } from '@playwright/test'
import {
  sample,
  options,
  sampleReply,
  response,
  example,
} from '../src/logic/sample'
import { empty, conflicts, complete } from '../src/logic/brief'
const real = !!process.env.REAL_AI
const named = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true })
const click = (page: Page, name: string) => named(page, name).click()
async function screen(page: Page, step: number) {
  await expect(page.locator('.sheet .eyebrow')).toContainText('Step 0' + step)
  await expect(page.locator('.original')).toContainText(example)
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true)
  if (real)
    await page.screenshot({
      path:
        'artifacts/screens/' + page.viewportSize()?.width + '-' + step + '.png',
      fullPage: true,
    })
}
for (const width of [1280, 360]) {
  test('all seven steps at ' + width, async ({ page, context }) => {
    const errors: string[] = []
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 100))
    })
    page.on('pageerror', (e) => errors.push(e.name))
    const calls: string[] = []
    if (!real)
      await page.route('**/api', async (route) => {
        const data = route.request().postDataJSON()
        calls.push(data.action)
        const result = {
          analyse: sample(),
          suggestOptions: { options },
          readReply: {
            changes: sampleReply({
              ...empty,
              ...sample(),
              options,
              reply: response,
            }),
          },
        }
        await route.fulfill({
          json: result[data.action as keyof typeof result],
        })
      })
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/')
    await expect(named(page, 'Sample result')).toBeEnabled()
    await expect(page).toHaveTitle(/BriefReady/)
    await expect(page.locator('meta[name=description]')).toHaveAttribute(
      'content',
      /.+/,
    )
    await expect(page.locator('link[rel=icon]')).toHaveAttribute(
      'href',
      '/mark.svg',
    )
    if (real)
      await page.screenshot({
        path: 'artifacts/screens/' + width + '-1.png',
        fullPage: true,
      })
    await page.locator('#message').fill(example)
    await click(page, 'Analyse message')
    await expect(page.getByText('What the client said')).toBeVisible({
      timeout: 45000,
    })
    await screen(page, 2)
    await expect(page.locator('blockquote').first()).toBeVisible()
    await click(page, 'Check details')
    await screen(page, 3)
    const first = page.locator('select').first()
    const original = await first.inputValue()
    await first.selectOption(original === 'confirmed' ? 'unclear' : 'confirmed')
    await expect(page.getByText('Edited by you').first()).toBeVisible()
    await first.selectOption(original)
    await click(page, 'Review options')
    await expect(page.locator('fieldset')).toHaveCount(2, { timeout: 45000 })
    await screen(page, 4)
    const name = page.locator('input').last()
    await name.fill('Fuller bakery')
    await click(page, '← Back')
    await click(page, 'Review options')
    await expect(name).toHaveValue('Fuller bakery')
    await click(page, 'Prepare message')
    await screen(page, 5)
    const outgoing = await page.locator('pre').innerText()
    expect(outgoing).toContain('Fuller bakery')
    expect(outgoing).toContain('?')
    for (const prefix of ['https://wa.me/?text=', 'mailto:?body=']) {
      const link = page.locator('a[href^="' + prefix + '"]')
      expect(
        decodeURIComponent(
          (await link.getAttribute('href'))!.slice(prefix.length),
        ),
      ).toBe(outgoing)
      await link.evaluate((el) =>
        el.addEventListener('click', (event) => event.preventDefault(), {
          once: true,
        }),
      )
      await link.click()
    }
    await click(page, 'Copy')
    await expect(page.getByText('Copied', { exact: true })).toBeVisible()
    await click(page, 'Add reply')
    await screen(page, 6)
    await click(page, 'Preview changes')
    await expect(page.getByRole('alert')).toContainText('paste')
    await page.locator('textarea').fill(response)
    await click(page, 'Preview changes')
    await expect(page.getByText('Proposed changes')).toBeVisible({
      timeout: 45000,
    })
    await expect(page.getByText('New: B', { exact: true })).toBeVisible()
    await expect(page.locator('article').last()).toContainText('20 January')
    expect(
      await page.evaluate(
        () => JSON.parse(localStorage.getItem('briefready-v1')!).draft.chosen,
      ),
    ).toBeNull()
    await page.reload()
    if (real)
      await page.screenshot({
        path: 'artifacts/screens/' + width + '-preview.png',
        fullPage: true,
      })
    await click(page, 'Approve changes')
    await screen(page, 7)
    await expect(page.locator('pre')).toContainText('Fuller bakery')
    await expect(page.locator('pre')).toContainText('20 January')
    await expect(page.locator('pre')).toContainText('To be confirmed')
    await click(page, 'Copy brief and checklist')
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
      'Checklist',
    )
    await click(page, '← Back')
    await click(page, 'View brief')
    page.once('dialog', (dialog) => dialog.dismiss())
    await click(page, 'Clear')
    await screen(page, 7)
    page.once('dialog', (dialog) => dialog.accept())
    await click(page, 'Clear')
    await expect(page.locator('#message')).toHaveValue('')
    expect(errors).toEqual([])
    if (!real) expect(calls).toEqual(['analyse', 'suggestOptions', 'readReply'])
    await context.clearPermissions()
  })
}
test('empty, busy, failure and retry preserve input', async ({ page }) => {
  await page.goto('/')
  await expect(named(page, 'Sample result')).toBeEnabled()
  await click(page, 'Analyse message')
  await expect(page.getByRole('alert')).toContainText('paste')
  let count = 0
  await page.route('**/api', async (route) => {
    count++
    await expect(named(page, 'Working…')).toBeDisabled()
    await route.fulfill({
      status: count === 1 ? 429 : 503,
      json: { error: count === 1 ? 'Rate limit' : 'Outage' },
    })
  })
  await page.locator('#message').fill('My shop')
  await click(page, 'Analyse message')
  await expect(page.getByRole('alert')).toHaveText('Rate limit')
  await click(page, 'Analyse message')
  await expect(page.getByRole('alert')).toHaveText('Outage')
  await expect(page.locator('#message')).toHaveValue('My shop')
  expect(count).toBe(2)
})
test('sample needs no network or storage', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'localStorage', {
      get: () => {
        throw Error('Private')
      },
    }),
  )
  let count = 0
  await page.route('**/api', (r) => {
    count++
    return r.abort()
  })
  await page.goto('/')
  await expect(named(page, 'Sample result')).toBeEnabled()
  await named(page, 'Sample result').press('Enter')
  for (const action of [
    'Check details',
    'Review options',
    'Prepare message',
    'Add reply',
  ])
    await click(page, action)
  await page.locator('textarea').fill('B')
  await click(page, 'Preview changes')
  await click(page, 'Approve changes')
  await expect(page.locator('pre')).toContainText('Fuller')
  expect(count).toBe(0)
})
test('missing address offers a way home', async ({ page }) => {
  const res = await page.goto('/does-not-exist')
  expect(res?.status()).toBe(404)
  await page.getByRole('link', { name: 'Return to BriefReady' }).click()
  await expect(page.locator('#message')).toBeVisible()
})
test('restores a draft and keeps the sample when returning to step one', async ({
  page,
}) => {
  await page.goto('/')
  await expect(named(page, 'Sample result')).toBeEnabled()
  await click(page, 'Sample result')
  await click(page, '← Back')
  await expect(page.locator('#message')).toHaveValue(example)
  await page.reload()
  await click(page, 'Resume analysis')
  await screen(page, 2)
  await click(page, 'Check details')
  const item = page.locator('select').last()
  await item.selectOption('confirmed')
  await expect(page.locator('article').last()).toContainText('Edited by you')
  await expect(
    page.locator('article').last().locator('blockquote'),
  ).toHaveCount(0)
  await page.reload()
  await expect(item).toHaveValue('confirmed')
})

test('handles damaged saved data, a layout conflict', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('briefready-v1', '{'))
  await page.goto('/')
  await expect(named(page, 'Sample result')).toBeEnabled()
  await expect(page.getByRole('status')).toContainText('saved', {
    ignoreCase: true,
  })
  const message = 'One page and a separate gallery page.'
  const points = complete(
    ['One page', 'a separate gallery page'].map((text) => ({
      category: 'pages',
      label: 'confirmed',
      id: '',
      editedByUser: false,
      text,
      quote: text,
    })),
  )
  const warnings = conflicts(points)
  expect(warnings).toHaveLength(1)
  await page.route('**/api', (r) =>
    r.fulfill({ json: { points, unused: [], conflicts: warnings } }),
  )
  await page.locator('#message').fill(message)
  await click(page, 'Analyse message')
  await expect(page.getByRole('alert')).toHaveText(warnings[0].reason)
  await expect(page.locator('.original')).toContainText(message)
})

// Verify that an ambiguous choice cannot reach the saved brief.
test('asks for clarification before accepting a client choice', async ({
  page,
}) => {
  test.setTimeout(240000)
  await page.goto('/')
  if (real) {
    await expect(named(page, 'Sample result')).toBeEnabled()
    await page.locator('#message').fill(example)
    await click(page, 'Analyse message')
    await expect(page.locator('blockquote').first()).toBeVisible({
      timeout: 45000,
    })
  } else {
    await click(page, 'Sample result')
  }
  await click(page, 'Check details')
  await click(page, 'Review options')
  await expect(page.locator('fieldset')).toHaveCount(2, { timeout: 45000 })
  await page.locator('input').last().fill('Approved bakery scope')
  await click(page, 'Prepare message')
  await click(page, 'Add reply')
  const input = page.locator('textarea')
  for (const reply of [
    'A or B?',
    'B is too much',
    "Don't choose B",
    'not B',
    'B is too expensive.',
  ]) {
    await input.fill(reply)
    await click(page, 'Preview changes')
    await expect(page.getByRole('alert')).toContainText(/confirm.*client/i, {
      timeout: 45000,
    })
    await expect(named(page, 'Approve changes')).toHaveCount(0)
    await expect(input).toHaveValue(reply)
  }
  await input.fill('Not A, I choose B')
  await click(page, 'Preview changes')
  await expect(page.getByText('New: B', { exact: true })).toBeVisible({
    timeout: 45000,
  })
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('briefready-v1')!).draft.chosen,
    ),
  ).toBeNull()
  await click(page, 'Approve changes')
  await expect(page.locator('pre')).toContainText(
    'Option B · Approved bakery scope',
  )
})

test('separates definite features, optional extras and exclusions before approval', async ({
  page,
}) => {
  const message = 'Show the menu with maybe a gallery. No online payment.'
  if (!real)
    await page.route('**/api', async (route) => {
      const state = sample()
      const points = state.points.map((p, i) =>
        i < 3
          ? {
              ...p,
              ...[
                {
                  text: 'Show the menu',
                  quote: 'Show the menu',
                  label: 'confirmed',
                },
                { text: 'gallery', quote: 'gallery', label: 'unclear' },
                {
                  text: 'No online payment',
                  quote: 'No online payment',
                  label: 'confirmed',
                },
              ][i],
            }
          : p,
      )
      await route.fulfill({ json: { ...state, points } })
    })
  await page.goto('/')
  await expect(named(page, 'Sample result')).toBeEnabled()
  await page.locator('#message').fill(message)
  await click(page, 'Analyse message')
  await expect(page.getByText('What the client said')).toBeVisible({
    timeout: 45000,
  })
  const row = (word: RegExp) =>
    page
      .locator('article')
      .filter({ has: page.locator('blockquote').filter({ hasText: word }) })
  await expect(row(/menu/i).locator('.confirmed')).toHaveCount(1)
  await expect(row(/gallery/i).locator('.unclear')).toHaveCount(1)
  await expect(row(/payment/i)).toHaveCount(1)
  for (const p of await row(/payment/i)
    .filter({ has: page.locator('.confirmed') })
    .all()) {
    await expect(p.locator('p').first()).toContainText(
      /\b(no|without|excluded?|not|omit|skip)\b/i,
    )
  }
})
