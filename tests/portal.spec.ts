// Two independent capabilities must work against a real Worker and its migration.
import { test, expect, type Page } from '@playwright/test'
import { sample, example, options } from '../src/logic/sample'

test('Worker enforces read separation and invalidation', async ({
  request,
}) => {
  const { points } = sample()
  const send = (data: unknown) => request.post('/portal', { data })
  const result = await send({
    action: 'create',
    draft: { message: example, points, options },
    questions: ['What day should the shop open?'],
  })
  expect(result.status()).toBe(201)
  const { freelancer, client } = await result.json()
  const owner = { role: 'freelancer', key: freelancer }
  const guest = { role: 'client', key: client }
  try {
    expect(
      (await send({ ...guest, role: 'freelancer', action: 'get' })).status(),
    ).toBe(404)
    const open = await send({ ...guest, action: 'get' })
    expect(open.status()).toBe(200)
    const { project, version } = await open.json()
    expect(project).not.toHaveProperty('history')
    expect(project).not.toHaveProperty('pending')
    expect(JSON.stringify(project).includes(freelancer)).toBe(false)
    expect((await send({ ...guest, action: 'send', version })).status()).toBe(
      403,
    )
    expect(
      (await send({ ...owner, version, action: 'disable' })).status(),
    ).toBe(200)
    expect((await send({ ...guest, action: 'get' })).status()).toBe(410)
  } finally {
    const res = await send({ ...owner, action: 'get' })
    const { version } = await res.json()
    expect((await send({ ...owner, action: 'delete', version })).status()).toBe(
      200,
    )
    expect((await send({ ...owner, action: 'get' })).status()).toBe(404)
  }
})

const click = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true }).click({ timeout: 14000 })
const heading = (page: Page, text: string) =>
  expect(page.getByRole('heading', { name: text, exact: true })).toBeVisible({
    timeout: 45000,
  })
const snap = async (page: Page, stage: string) => {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true)
  await page.screenshot({
    path: 'artifacts/portal/' + stage + '.png',
    fullPage: true,
  })
}
test('freelancer and client sign off using separate browsers', async ({
  browser,
  baseURL,
}) => {
  const workflowStart = Date.now()
  const record = process.env.BACKUP_DEMO === '1'
  const pause = async (ms = 2500) => {
    if (record) await new Promise((resolve) => setTimeout(resolve, ms))
  }
  test.setTimeout(record ? 330000 : 210000)
  const a = await browser.newContext({
    baseURL,
    viewport: { width: 1366, height: 880 },
    recordVideo: record
      ? { dir: 'artifacts/video-desk', size: { width: 1366, height: 880 } }
      : undefined,
    permissions: ['clipboard-write', 'clipboard-read'],
  })
  const b = await browser.newContext({
    baseURL,
    viewport: { width: 360, height: 800 },
    recordVideo: record
      ? { dir: 'artifacts/video-phone', size: { width: 360, height: 800 } }
      : undefined,
  })
  const f = await a.newPage(),
    c = await b.newPage()
  const errors: string[] = []
  const live = !!process.env.REAL_AI
  const actions: string[] = []
  for (const page of [f, c]) {
    page.on('console', (e) => {
      if (e.type() === 'error') errors.push('console error')
    })
    page.on('pageerror', (e) => errors.push(e.name))
    page.on('response', (r) => {
      if (r.url().endsWith('/api') && r.ok())
        actions.push(r.request().postDataJSON().action)
    })
  }
  try {
    await f.goto('/')
    await expect(f.getByRole('button', { name: 'Sample result' })).toBeEnabled()
    if (record)
      await f.evaluate(() => (document.documentElement.dataset.demo = 'true'))
    await pause(2500)
    if (live) {
      await f
        .locator('#message')
        .fill('We run a cake shop. Show our menu and let people order cakes.')
      await click(f, 'Analyse message')
      await heading(f, 'What the client said')
    } else await click(f, 'Sample result')
    await pause(4200)
    await click(f, 'Check details')
    await pause(2500)
    await click(f, 'Review options')
    await expect(f.locator('fieldset')).toHaveCount(2, { timeout: 45000 })
    await pause(4500)
    await click(f, 'Prepare message')
    await expect(f.getByLabel('Question 1', { exact: true })).toHaveValue(
      /date|when/i,
    )
    const total = await f.locator('.prompt-row').count()
    expect(total).toBeGreaterThan(0)
    expect(total).toBeLessThanOrEqual(7)
    await snap(f, 'questions')
    if (record) await f.locator('.prompt-row').last().scrollIntoViewIfNeeded()
    await pause(3500)
    await pause(4000)
    await click(f, 'Create client link')
    await heading(f, 'Project review')
    await expect(f.getByText('Not opened', { exact: true })).toBeVisible()
    const clientURL = await f.locator('.links input').inputValue()
    expect(new URL(clientURL).pathname.startsWith('/c/')).toBe(true)
    await click(f, 'Copy my private link')
    expect(
      (await f.evaluate(() => navigator.clipboard.readText())) === f.url(),
    ).toBe(true)
    await f.getByText('Show QR code').click()
    await expect(f.locator('details img')).toHaveAttribute(
      'src',
      /^data:image\/png/,
    )
    if (record) {
      // Hide only the temporary capability in the public backup video.
      await f.addStyleTag({
        content:
          '.links input, .links img {visibility:hidden!important} .links:before {content:"Demo · client address and QR hidden in recording";color:#89350c}',
      })
    }
    await snap(f, 'invite')
    await pause(3000)
    await c.goto(clientURL)
    await heading(c, 'Here is what we understood')
    await expect(c.locator('body')).not.toContainText(
      /\b(scope|label|unclear)\b/i,
    )
    expect(
      await c.evaluate(() => indexedDB.databases().then((d) => d.length)),
    ).toBe(0)
    await pause(4000)
    await snap(c, 'review')
    const statements = c.getByRole('button', { name: 'Correct', exact: true })
    if (await statements.count()) {
      await click(c, 'Continue')
      await expect(c.getByRole('alert')).toContainText('each line')
    }
    const countFacts = await statements.count()
    for (const item of await statements.all()) await item.click()
    await expect(
      c.getByRole('button', { name: 'Correct', pressed: true }),
    ).toHaveCount(countFacts)
    await click(c, 'Continue')
    await pause(1600)
    await click(c, 'Explain this to me')
    await pause(2000)
    await click(c, 'Ask a question')
    await c.locator('.ask textarea').fill('Can we launch in two weeks?')
    await pause(2400)
    await click(c, 'Send question')
    await expect(c.getByText(/Can we launch/)).toBeVisible()
    await expect(
      c.locator('.dialogue p').filter({ hasText: /Can we launch/ }),
    ).toBeVisible()
    await click(f, 'Refresh')
    await expect(
      f.getByText('Needs your answer', { exact: true }),
    ).toBeVisible()
    await f
      .locator('.dialogue textarea')
      .fill('Yes, if I have your photos on Monday.')
    await pause(2900)
    await click(f, 'Send reply')
    await expect(
      f.locator('.dialogue p').filter({ hasText: /photos on Monday/ }),
    ).toBeVisible()
    await click(c, 'Refresh')
    await expect(c.getByText(/photos on Monday/)).toBeVisible()
    await pause(2500)
    await click(c, 'Other')
    await c.getByLabel('Your answer').fill('soon')
    await snap(c, 'date')
    await pause(2900)
    await c.reload()
    await expect(c.getByLabel('Your answer')).toHaveValue('soon')
    await pause(1800)
    for (let i = 0; i < total; i++) {
      await pause(1800)
      if (i === 1) await click(c, "I'm not sure")
      else if (i > 1) await c.locator('.picks button').first().click()
      await pause(2000)
      await click(c, i === total - 1 ? 'See options' : 'Continue')
    }
    await pause(4800)
    await click(c, 'Choose B')
    await snap(c, 'options')
    await click(c, 'Review my answers')
    await c.getByRole('heading', { name: 'Check your answers' }).waitFor()
    await snap(c, 'before-send')
    if (record) await c.locator('article').last().scrollIntoViewIfNeeded()
    await pause(5400)
    await click(c, 'Send answers')
    await heading(c, 'Your answers are in.')
    await click(f, 'Refresh')
    await expect(f.getByText('Client replied', { exact: true })).toBeVisible()
    const vague = f.locator('.decision').filter({ hasText: 'soon' }).first()
    await expect(vague).toContainText('Unclear')
    await expect(vague).toContainText(/date/i)
    await snap(f, 'changes')
    if (record) await vague.scrollIntoViewIfNeeded()
    await pause(5200)
    await vague.getByLabel('Ask on approval').check()
    const pendingBefore = await f.locator('.decision').count()
    await pause(3100)
    await vague.getByRole('button', { name: 'Approve and ask' }).click()
    await expect(f.locator('.decision')).toHaveCount(pendingBefore - 1)
    const proposal = f.locator('.decision')
    const uncertain = proposal.filter({ hasText: "I'm not sure" }).first()
    await uncertain.getByRole('button', { name: 'Reject', exact: true }).click()
    await expect(proposal).toHaveCount(pendingBefore - 2)
    while (await proposal.count()) {
      await pause(2100)
      const count = await proposal.count()
      await proposal
        .first()
        .getByRole('button', { name: 'Approve', exact: true })
        .click()
      await expect(proposal).toHaveCount(count - 1)
    }
    await click(c, 'Refresh')
    await heading(c, 'Here is what we understood')
    for (const item of await statements.all()) await item.click()
    await click(c, 'Continue')
    await click(c, 'Other')
    await c.getByLabel('Your answer').fill('20 January')
    await pause(3300)
    await click(c, 'See options')
    await click(c, 'Choose B')
    await click(c, 'Review my answers')
    await click(c, 'Send answers')
    await heading(c, 'Your answers are in.')
    await click(f, 'Refresh')
    await expect(proposal.filter({ hasText: '20 January' })).toHaveCount(1)
    while (await proposal.count()) {
      const count = await proposal.count()
      await proposal
        .first()
        .getByRole('button', { name: 'Approve', exact: true })
        .click()
      await expect(proposal).toHaveCount(count - 1)
    }
    await pause(3900)
    await click(f, 'Send for final confirmation')
    await click(c, 'Refresh')
    await heading(c, 'Does this look right?')
    await expect(c.locator('pre').first()).toContainText('20 January')
    await expect(c.locator('pre').first()).toContainText('To be confirmed')
    await snap(c, 'confirm')
    await pause(5000)
    await click(c, 'Yes, this is right')
    await heading(c, 'Thank you for confirming')
    await click(f, 'Refresh')
    await expect(
      f.getByText('Confirmed', { exact: true }).first(),
    ).toBeVisible()
    await pause(2400)
    await click(f, 'Copy brief')
    expect(await f.evaluate(() => navigator.clipboard.readText())).toContain(
      '20 January',
    )
    await click(f, 'Copy checklist')
    expect(await f.evaluate(() => navigator.clipboard.readText())).toContain(
      'Checklist',
    )
    await pause(3600)
    await snap(f, 'finished')
    if (record) await f.locator('pre').first().scrollIntoViewIfNeeded()
    await pause(5500)
    if (record)
      console.log(
        'Measured link-to-confirmation seconds:',
        Math.round((Date.now() - workflowStart) / 1000),
      )
    if (live) expect(actions).toEqual(['analyse', 'suggestOptions'])
    expect(errors).toEqual([])
  } finally {
    // Only remove this run's own made-up test project.
    if (new URL(f.url()).pathname.startsWith('/f/')) {
      const remove = f.getByRole('button', {
        name: 'Delete project',
        exact: true,
      })
      if (await remove.isVisible()) {
        f.once('dialog', (d) => d.accept())
        await remove.click({ timeout: 4000 }).catch(() => {})
        await f
          .getByText('Client link closed')
          .waitFor({ timeout: 5000 })
          .catch(() => {})
      }
    }
    await a.close()
    await b.close()
  }
})

test('edits the invitation, copies a draft and invalidates a reopened phone link', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(110000)
  const f = await browser.newPage({
    baseURL,
    viewport: { width: 360, height: 800 },
    permissions: ['clipboard-write', 'clipboard-read'],
  })
  const c = await browser.newPage({
    baseURL,
    viewport: { width: 360, height: 800 },
  })
  const noOverflow = async (page: Page) =>
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true)
  const check = async () => {
    for (const item of await c
      .getByRole('button', { name: 'Correct', exact: true })
      .all())
      await item.click()
  }
  try {
    await f.goto('/')
    await expect(f.getByRole('button', { name: 'Sample result' })).toBeEnabled()
    for (const action of [
      'Sample result',
      'Check details',
      'Review options',
      'Prepare message',
    ])
      await click(f, action)
    await noOverflow(f)
    const first = f.getByLabel('Question 1', { exact: true })
    const second = f.getByLabel('Question 2', { exact: true })
    const within = await second.inputValue()
    await first.fill('Which date can you provide the first draft?')
    await click(f, 'Move question 2 up')
    await expect(first).toHaveValue(within)
    const last = await f.locator('.prompt-row').count()
    await click(f, 'Remove question ' + last)
    await click(f, 'Add question')
    await f
      .locator('.prompt-row textarea')
      .last()
      .fill('What is the name of your favourite cake?')
    while ((await f.locator('.prompt-row').count()) > 2)
      await click(f, 'Remove question 3')
    await expect(f.locator('.prompt-row')).toHaveCount(2)
    await expect(f.locator('pre')).toContainText(within)
    await f.reload()
    await expect(first).toHaveValue(within)
    await click(f, 'Create client link')
    await heading(f, 'Project review')
    await noOverflow(f)
    const url = await f.locator('.links input').inputValue()
    const privateURL = f.url()
    await click(f, 'Copy client link')
    expect(
      (await f.evaluate(() => navigator.clipboard.readText())) === url,
    ).toBe(true)
    for (const prefix of ['https://wa.me/?text=', 'mailto:?']) {
      const href = await f
        .locator('.links a[href^="' + prefix + '"]')
        .getAttribute('href')
      const decoded = decodeURIComponent(href!)
      expect(decoded.includes(privateURL)).toBe(false)
      expect(decoded.includes(url)).toBe(true)
    }
    await f.goto('/')
    const saved = f.locator('.resume a').first()
    await expect(saved).toBeVisible()
    expect(
      (await saved.getAttribute('href')) === new URL(privateURL).pathname,
    ).toBe(true)
    await saved.click()
    await heading(f, 'Project review')
    await c.goto(url)
    await heading(c, 'Here is what we understood')
    await check()
    await c.getByRole('button', { name: 'Change this' }).first().click()
    await c
      .locator('article textarea')
      .first()
      .fill('Display the birthday cake menu')
    await click(c, 'Continue')
    await expect(c.locator('h1')).toHaveText(within)
    await click(c, "I'm not sure")
    await expect(c.getByText(/Suggestion only/)).toBeVisible()
    await click(c, 'Continue')
    await click(c, 'Other')
    await c.getByLabel('Your answer').fill('12 December')
    await click(c, 'See options')
    await click(c, 'Neither, I want changes')
    await c.locator('textarea').first().fill('A single contact form')
    await c.locator('textarea').last().fill('A page about food allergies')
    await c.locator('.compare .ask button').first().click()
    await c.locator('.ask textarea').fill('Does this include delivery?')
    await click(c, 'Send question')
    await expect(c.getByText(/Does this include delivery/)).toBeVisible()
    await click(c, 'Review my answers')
    await expect(c.getByText('Display the birthday cake menu')).toBeVisible()
    await expect(c.getByText(/A single contact form/)).toBeVisible()
    await click(c, 'Edit answer 2')
    await c.getByLabel('Your answer').fill('21 December')
    await click(c, 'See options')
    await click(c, 'Review my answers')
    await click(c, 'Send answers')
    await heading(c, 'Your answers are in.')
    await click(f, 'Refresh')
    const proposals = f.locator('.decision')
    await expect(
      proposals.filter({ hasText: 'Display the birthday cake menu' }),
    ).toHaveCount(1)
    await expect(proposals.filter({ hasText: '21 December' })).toHaveCount(1)
    await expect(
      proposals.filter({ hasText: 'A single contact form' }),
    ).toHaveCount(1)
    await expect(
      proposals.filter({ hasText: 'A page about food allergies' }),
    ).toHaveCount(1)
    await noOverflow(f)
    const decline = proposals.filter({ hasText: '21 December' })
    await decline
      .getByRole('button', { name: 'Send back', exact: true })
      .click()
    await decline.locator('textarea').fill('What day in December works best?')
    await decline.getByRole('button', { name: 'Send follow-up' }).click()
    await expect(decline).toHaveCount(0)
    await click(c, 'Refresh')
    await heading(c, 'Here is what we understood')
    await click(c, 'Continue')
    await heading(c, 'What day in December works best?')
    f.once('dialog', (d) => d.accept())
    await click(f, 'Disable link')
    await heading(f, 'Client link closed')
    await click(c, 'Refresh')
    await expect(c.getByRole('alert')).toContainText(/expired|turned off/)
    await expect(c.locator('textarea')).toHaveCount(0)
    await f.goto(privateURL)
    await expect(f.getByText('Disabled', { exact: true })).toBeVisible()
  } finally {
    if (new URL(f.url()).pathname.startsWith('/f/')) {
      f.once('dialog', (d) => d.accept())
      await click(f, 'Delete project').catch(() => {})
      await f
        .getByText('Client link closed')
        .waitFor({ timeout: 5000 })
        .catch(() => {})
    }
    await f.context().close()
    await c.context().close()
  }
})

test('cake shop revises Neither and confirms a fresh option on a phone', async ({
  browser,
  request,
  baseURL,
}) => {
  const { points } = sample()
  const created = await request.post('/portal', {
    data: {
      action: 'create',
      draft: { message: example, points, options },
      questions: [],
    },
  })
  expect(created.status()).toBe(201)
  const keys = await created.json()
  const f = await browser.newPage({
    baseURL,
    permissions: ['clipboard-read', 'clipboard-write'],
  })
  const c = await browser.newPage({
    baseURL,
    viewport: { width: 360, height: 800 },
  })
  const owner = { role: 'freelancer', key: keys.freelancer }
  const ask = 'Online payments without customer accounts'
  async function approve() {
    await click(f, 'Refresh')
    const changes = f.locator('.decision')
    await expect(changes.first()).toBeVisible()
    while (await changes.count()) {
      const count = await changes.count()
      await changes
        .first()
        .getByRole('button', { name: 'Approve', exact: true })
        .click()
      await expect(changes).toHaveCount(count - 1)
    }
  }
  async function submit() {
    await click(c, 'Review my answers')
    await click(c, 'Send answers')
    await heading(c, 'Your answers are in.')
    await approve()
  }
  try {
    await f.goto('/f/' + keys.freelancer)
    await heading(f, 'Project review')
    await c.goto('/c/' + keys.client)
    await heading(c, 'Here is what we understood')
    for (const button of await c
      .getByRole('button', { name: 'Correct', exact: true })
      .all())
      await button.click()
    await click(c, 'Continue')
    await click(c, 'Neither, I want changes')
    await c.getByLabel('What would work better?').fill(ask)
    await submit()
    await expect(
      f
        .getByText('Neither A nor B: changes requested', { exact: true })
        .first(),
    ).toBeVisible()
    await expect(
      f.getByRole('button', { name: 'Send for final confirmation' }),
    ).toBeDisabled()
    await f.getByLabel('Option A adds').fill('Cake menu')
    await f
      .getByLabel('Option B adds')
      .fill('Require every buyer to register and sign in')
    await click(f, 'Send revised options')
    await expect(f.getByRole('alert')).toContainText(
      'keep excluded items out of both',
    )
    await expect(
      f.getByRole('button', { name: 'Send for final confirmation' }),
    ).toBeDisabled()
    await f.getByLabel('Option B adds').fill('Cake menu and delivery calendar')
    await click(f, 'Send revised options')
    await expect(
      f.getByRole('heading', { name: 'Revise options' }),
    ).toBeVisible()
    await expect(
      f.getByRole('button', { name: 'Send for final confirmation' }),
    ).toBeDisabled()
    await click(c, 'Refresh')
    await heading(c, 'Here is what we understood')
    await click(c, 'Continue')
    await heading(c, 'Which would you like?')
    await expect(c.locator('.compare article')).toHaveCount(2)
    for (const card of await c.locator('.compare article').all()) {
      await expect(card.locator('ul').first()).toContainText('Online payments')
      await expect(card.locator('ul').last()).toContainText('customer accounts')
      await expect(card.locator('ul').last()).not.toContainText(/payment/i)
      await expect(card.locator('ul').first()).not.toContainText(/accounts/i)
      await expect(card.locator('button').first()).toHaveAttribute(
        'aria-pressed',
        'false',
      )
    }
    expect(
      await c.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true)
    await click(c, 'Choose A')
    await submit()
    await click(f, 'Send for final confirmation')
    await click(c, 'Refresh')
    await heading(c, 'Does this look right?')
    await click(c, 'Yes, this is right')
    await heading(c, 'Thank you for confirming')
    await click(f, 'Refresh')
    await expect(
      f.getByText('Confirmed', { exact: true }).first(),
    ).toBeVisible()
    for (const button of ['Copy brief', 'Copy checklist']) {
      await click(f, button)
      const copy = (
        await f.evaluate(() => navigator.clipboard.readText())
      ).split('Approved decisions')[0]
      expect(copy).toContain('Required: Online payments')
      expect(copy).toContain('Excluded: customer accounts')
      if (button === 'Copy brief') expect(copy).toContain('Option A')
    }
    await expect(f.locator('pre').first()).toContainText(ask)
    await expect(
      f.getByText(/→ Neither: Online payments without customer accounts/),
    ).toBeVisible()
  } finally {
    const { version } = await (
      await request.post('/portal', { data: { ...owner, action: 'get' } })
    ).json()
    await request.post('/portal', {
      data: { ...owner, action: 'delete', version },
    })
    await Promise.all([c.close(), f.close()])
  }
})
