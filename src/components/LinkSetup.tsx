// The freelancer edits the first round before sharing a capability.
import { useState, useEffect } from 'react'
import type { Created } from '../portal/contracts'
import { call, remember, savedLinks, link, note } from '../portal/browser'
import type { Draft } from '../shared/types'

export function SavedProjects() {
  const [items, setItems] = useState<Created[]>([])
  useEffect(() => {
    savedLinks()
      .then(setItems)
      .catch(() => {})
  }, [])
  if (!items.length) return null
  return (
    <nav className="resume">
      <strong>Your private projects</strong> · Only on this device
      {items.map((p) => (
        <a key={p.freelancer} href={'/f/' + p.freelancer}>
          Open project · {p.freelancer.slice(0, 6)} · expires{' '}
          {new Date(p.expires).toLocaleDateString()}
        </a>
      ))}
    </nav>
  )
}
export function LinkSetup({
  draft: d,
  questions,
  update,
}: {
  draft: Draft
  questions: { pointId: string; text: string }[]
  update: (list: { pointId: string; text: string }[]) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [backup, setBackup] = useState('')
  const reorder = (i: number, delta: number) => {
    const copy = [...questions]
    const [q] = copy.splice(i, 1)
    copy.splice(i + delta, 0, q)
    update(copy)
  }
  async function create() {
    if (busy || backup) return
    setBusy(true)
    setError('')
    try {
      const keys = await call<Created>({
        action: 'create',
        draft: { message: d.message, points: d.points, options: d.options },
        questions,
      })
      try {
        await remember(keys)
      } catch {
        setBackup(link('c', keys.client) + '\n' + link('f', keys.freelancer))
        setError(
          'This browser cannot save links. Copy your client link below and bookmark your private page.',
        )
        return
      }
      try {
        localStorage.removeItem('briefready-v1')
      } catch {
        /* Draft storage can be blocked. */
      }
      window.location.assign(link('f', keys.freelancer))
    } catch (e) {
      setError(note(e))
      setBusy(false)
    }
  }
  return (
    <div className="compose">
      <h2>Questions for your client</h2>
      <p>Ask one thing at a time. Send up to seven, most important first.</p>
      {questions.map((q, i) => (
        <div className="prompt-row" key={i}>
          <label htmlFor={'prompt-' + i}>Question {i + 1}</label>
          <textarea
            id={'prompt-' + i}
            rows={2}
            maxLength={500}
            value={q.text}
            onChange={(e) =>
              update(
                questions.map((v, k) =>
                  k === i ? { ...v, text: e.target.value } : v,
                ),
              )
            }
          />
          <div className="buttons">
            <button
              disabled={!i}
              aria-label={'Move question ' + (i + 1) + ' up'}
              onClick={() => reorder(i, -1)}
            >
              Move up
            </button>
            <button
              disabled={i === questions.length - 1}
              aria-label={'Move question ' + (i + 1) + ' down'}
              onClick={() => reorder(i, 1)}
            >
              Down
            </button>
            <button
              aria-label={'Remove question ' + (i + 1)}
              onClick={() => update(questions.filter((_, k) => k !== i))}
            >
              Remove
            </button>
          </div>
        </div>
      ))}
      {questions.length < 7 && (
        <button
          onClick={() => update([...questions, { pointId: '', text: '' }])}
        >
          Add question
        </button>
      )}
      <h2>Invite the client</h2>
      <p>
        Use made-up data only. Creating a link stores this message, your review,
        questions and options on Cloudflare for 14 days. Keep your own link
        private.
      </p>
      <button
        className="primary"
        disabled={busy || questions.some((q) => !q.text.trim())}
        onClick={create}
      >
        {busy ? 'Creating link…' : 'Create client link'}
      </button>
      {error && <p role="alert">{error}</p>}
      {backup && (
        <>
          <label>
            Client link
            <input readOnly value={backup.split('\n')[0]} />
          </label>
          <a href={backup.split('\n')[1]}>Open private project</a>
        </>
      )}
      <h2>Paste reply manually</h2>
      <p>
        For WhatsApp or email, share the draft below yourself. Then use Add
        reply.
      </p>
    </div>
  )
}
