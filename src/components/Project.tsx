// Both workspaces share only transport, refresh and thread rendering.
import { useEffect, useRef, useState } from 'react'
import type {
  PrivateState,
  PublicState,
  Role,
  Snapshot,
  Edit,
} from '../portal/contracts'
import { call, forget, note, LinkClosed } from '../portal/browser'
import Client from './Client'
import Freelancer from './Freelancer'
import '../portal.css'

type Payload<T> = T extends Edit ? Omit<T, 'version' | 'key' | 'role'> : never
export type Act = (command: Payload<Edit>) => Promise<boolean>
export function stamp(value: string | number) {
  return new Date(value).toLocaleString('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}
export function Conversation({
  p,
  owner = false,
  act,
}: {
  p: PublicState
  owner?: boolean
  act: Act
}) {
  const [replies, setReplies] = useState<Record<string, string>>({})
  if (!p.threads.length) return null
  return (
    <section className="dialogue">
      <h2>Questions and replies</h2>
      {p.threads.map((t) => (
        <article key={t.id}>
          <small>
            {t.about} · {stamp(t.askedAt)}
          </small>
          <p>
            <strong>{owner ? 'Client' : 'You'}</strong> · {t.question}
          </p>
          {t.answer ? (
            <p className="inset">
              <strong>{owner ? 'You' : 'Freelancer'}</strong> · {t.answer}{' '}
              <small>{stamp(t.answeredAt!)}</small>
            </p>
          ) : owner ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                await act({
                  action: 'answer',
                  thread: t.id,
                  text: replies[t.id] || '',
                })
              }}
            >
              <label>
                Your reply
                <textarea
                  rows={2}
                  maxLength={800}
                  required
                  value={replies[t.id] || ''}
                  onChange={(e) =>
                    setReplies({ ...replies, [t.id]: e.target.value })
                  }
                />
              </label>
              <button>Send reply</button>
            </form>
          ) : (
            <small>Waiting for a reply</small>
          )}
        </article>
      ))}
    </section>
  )
}
export default function Project({
  token,
  role,
}: {
  token: string
  role: Role
}) {
  const [state, setState] = useState<Snapshot>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [removed, setRemoved] = useState(false)
  const lock = useRef(false)
  const latest = useRef(-1)
  const owner = role === 'freelancer'
  async function sync(command?: Payload<Edit>, quiet = false) {
    if (lock.current) {
      if (!quiet)
        setError(
          'Another update is still loading. Wait for it to finish, then try again.',
        )
      return false
    }
    lock.current = true
    if (!quiet) {
      setBusy(true)
      setError('')
    }
    try {
      const result = await call<Snapshot | { removed: true }>(
        command
          ? { ...command, key: token, role, version: state!.version }
          : { action: 'get', key: token, role },
      )
      if ('removed' in result) {
        if (command?.action === 'delete') await forget(token).catch(() => {})
        setRemoved(true)
        return true
      }
      if (quiet)
        setError((old) =>
          old.startsWith('Could not reach') || old.startsWith('Network error')
            ? ''
            : old,
        )
      if (result.version > latest.current) {
        latest.current = result.version
        setState(result)
      }
      return true
    } catch (e) {
      if (e instanceof LinkClosed) {
        setState(undefined)
        latest.current = -1
      }
      setError(note(e))
      return false
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  useEffect(() => {
    void sync()
    const timer = window.setInterval(() => {
      if (!removed) void sync(undefined, true)
    }, 15000)
    return () => window.clearInterval(timer)
  }, [token, role, removed])
  const project = state?.project
  if (removed)
    return (
      <main className="workspace">
        <h1>Client link closed</h1>
        <p>People with this link can no longer open the project.</p>
        <a href="/">Back to projects</a>
      </main>
    )
  return (
    <div className={owner ? 'desk' : 'phone'}>
      <header>
        <div className="bar flex items-center justify-between">
          <span className="brand flex items-center gap-2">
            <img alt="" src="/mark.svg" width="32" height="32" />
            BriefReady
          </span>
          <button disabled={busy} onClick={() => sync()}>
            {busy ? 'Loading…' : 'Refresh'}
          </button>
        </div>
      </header>
      <main className="workspace" aria-busy={busy}>
        {error && (
          <p role="alert" className="sticky-alert">
            {error}
          </p>
        )}
        {!project && !error && <p role="status">Opening the message…</p>}
        {project && (
          <>
            <div className="project-top">
              <span role="status">
                {owner ? project.status : 'Your project'}
              </span>
              <small>
                Expires {stamp(project.expires).split(',')[0]} · Checks every 15
                seconds
              </small>
            </div>
            <fieldset disabled={busy} className="work-area">
              {owner ? (
                <Freelancer
                  token={token}
                  p={project as PrivateState}
                  act={sync}
                />
              ) : (
                <Client token={token} p={project} act={sync} />
              )}
            </fieldset>
          </>
        )}
        <p className="smallprint">
          Use made-up data only. Our server stores this project. Links expire
          after 14 days. Anyone with this link can open this page. Masked text
          may go to Google Gemini.
        </p>
      </main>
    </div>
  )
}
