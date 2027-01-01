// Public, phone-first capability. Never preload project data into HTML.
import { createFileRoute } from '@tanstack/react-router'
import Project from '../components/Project'
export const Route = createFileRoute('/c/$token')({
  head: () => ({
    meta: [
      { title: 'Your questions · BriefReady' },
      { name: 'robots', content: 'noindex, nofollow' },
    ],
  }),
  component: ClientProject,
})
function ClientProject() {
  const { token } = Route.useParams()
  return <Project key={token} token={token} role="client" />
}
