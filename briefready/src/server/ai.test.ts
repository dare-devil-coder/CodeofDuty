// Isolate the provider so retries never spend quota.
import { expect, it, vi } from 'vitest'
import { ask, maskedInput } from './ai'
import { analysis, input, suggestions, reading } from '../shared/api'
import { limited, handle } from './handler'
it('rejects bad output after exactly two tries', async () => {
  const call = vi
    .fn()
    .mockResolvedValueOnce('not JSON')
    .mockResolvedValue('{"points":[]}')
  await expect(ask('analyse', {}, analysis, call)).rejects.toThrow(/try again/i)
  expect(call).toHaveBeenCalledTimes(2)
})
it('recovers on retry', async () => {
  const call = vi
    .fn()
    .mockResolvedValueOnce('')
    .mockResolvedValue('{"chosen":null,"quote":null,"answers":[]}')
  expect(await ask('readReply', {}, reading, call)).toMatchObject({
    chosen: null,
  })
  expect(call).toHaveBeenCalledTimes(2)
})
it('validates options, choice and input length', () => {
  expect(suggestions.safeParse({ options: [] }).success).toBe(false)
  expect(reading.safeParse({ chosen: 'C', answers: [] }).success).toBe(false)
  for (const message of [' ', 'a'.repeat(4001)])
    expect(input.safeParse({ action: 'analyse', message }).success).toBe(false)
  expect(maskedInput({ action: 'analyse', message: 'a@b.com' }).message).toBe(
    '[email]',
  )
})
it('handles provider quota without leaking provider details', async () => {
  const call = vi.fn().mockRejectedValue({ status: 429 })
  await expect(ask('analyse', {}, analysis, call)).rejects.toMatchObject({
    status: 429,
  })
  expect(call).toHaveBeenCalledTimes(1)
})
it('expires the rate window and rejects malformed data', async () => {
  for (let i = 0; i < 12; i++) expect(limited('ip', 1)).toBe(false)
  expect(limited('ip', 2)).toBe(true)
  expect(limited('ip', 60002)).toBe(false)
  const res = await handle(
    new Request('http://localhost/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }),
  )
  expect(res.status).toBe(400)
})
it('uses the specified fallback when the primary model is unavailable', async () => {
  const call = vi
    .fn()
    .mockRejectedValueOnce({ status: 404 })
    .mockResolvedValue('{"chosen":null,"quote":null,"answers":[]}')
  await ask('readReply', {}, reading, call)
  expect(call.mock.calls[1][3]).toBe('gemini-3.5-flash-lite')
})
