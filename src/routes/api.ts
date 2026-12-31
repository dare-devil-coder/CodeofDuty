// POST endpoint for all three actions.
import { createFileRoute } from '@tanstack/react-router'
import { handle } from '../server/handler'
export const Route = createFileRoute('/api')({
  server: { handlers: { POST: ({ request }) => handle(request) } },
})
