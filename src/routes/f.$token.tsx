// The private URL is a capability. The server checks the role on every request.
import { createFileRoute } from '@tanstack/react-router'
import Project from '../components/Project'
export const Route = createFileRoute('/f/$token')({
  head: () => ({
    meta: [
      { title: 'Project decisions · BriefReady' },
      { name: 'robots', content: 'noindex, nofollow' },
    ],
  }),
  component: PrivateProject,
})
function PrivateProject() {
  const { token } = Route.useParams()
  return <Project key={token} token={token} role="freelancer" />
}
