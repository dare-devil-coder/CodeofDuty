// Retire the template demo URL using the app not-found view.
import { createFileRoute, notFound } from '@tanstack/react-router'
export const Route = createFileRoute('/about')({
  beforeLoad: () => {
    throw notFound()
  },
})
