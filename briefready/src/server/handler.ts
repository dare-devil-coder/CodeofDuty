// HTTP checks and per-Worker request budget.
import { input } from '../shared/api'
import { analyse, maskedInput, Problem, readReply, suggestOptions } from './ai'
const visits = new Map<string, { count: number; end: number }>()
export function limited(ip: string, now = Date.now()) {
  const current = visits.get(ip)
  if (current && current.end > now) return ++current.count > 12
  if (visits.size >= 2000) visits.clear()
  visits.set(ip, { count: 1, end: now + 60000 })
  return false
}
export async function handle(request: Request) {
  const error = (message: string, status: number) =>
    Response.json({ error: message }, { status })
  if (!request.headers.get('content-type')?.startsWith('application/json'))
    return error('Send JSON only.', 415)
  if (limited(request.headers.get('cf-connecting-ip') || 'local'))
    return error('Too many requests. Wait one minute and try again.', 429)
  if (Number(request.headers.get('content-length')) > 64000)
    return error('Please shorten your text.', 413)
  const body = await request.text()
  if (body.length > 64000) return error('Please shorten your text.', 413)
  try {
    const data = maskedInput(input.parse(JSON.parse(body)))
    switch (data.action) {
      case 'analyse':
        return Response.json(await analyse(data.message))
      case 'suggestOptions':
        return Response.json(await suggestOptions(data.message, data.points))
      case 'readReply':
        return Response.json(await readReply(data))
    }
  } catch (e) {
    if (e instanceof Problem) return error(e.message, e.status)
    if (
      e instanceof SyntaxError ||
      (e instanceof Error && e.name === 'ZodError')
    )
      return error(
        'Check the inputs. Messages and replies need 1 to 4,000 characters.',
        400,
      )
    return error('Service unavailable. Please try again later.', 503)
  }
}
