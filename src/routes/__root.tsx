// Shared browser metadata and recovery page.
import { createRootRoute, HeadContent, Scripts } from '@tanstack/react-router'
import styles from '../styles.css?url'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      {
        name: 'description',
        content:
          'Turn a client message into an agreed project brief and checklist.',
      },
      { charSet: 'utf-8' },
      { name: 'referrer', content: 'no-referrer' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'BriefReady · Project brief builder' },
      {
        name: 'description',
        content:
          'Prepare two suggestions, review the answers together and confirm a project brief.',
      },
    ],
    links: [
      { rel: 'stylesheet', href: styles },
      { rel: 'icon', href: '/mark.svg' },
    ],
  }),
  notFoundComponent: () => (
    <main>
      <h1>Page not found</h1>
      <a href="/">Return to BriefReady</a>
    </main>
  ),
  shellComponent: ({ children }) => (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  ),
})
