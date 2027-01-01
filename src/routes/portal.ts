// Only the Worker has a database binding.
import { createFileRoute } from '@tanstack/react-router'
import { env } from 'cloudflare:workers'
import { portal } from '../server/portal'
export const Route = createFileRoute('/portal')({
  server: { handlers: { POST: ({ request }) => portal(request, env.DB) } },
})
