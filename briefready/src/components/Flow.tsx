// Seven-step editor. Save one snapshot so the step and draft always match.
import { useEffect, useRef, useState } from 'react'
import {
  approve,
  conflicts,
  empty,
  labels,
  preview,
  summary,
  unused,
} from '../logic/brief'
import {
  example,
  options,
  response,
  sample,
  sampleReply,
  share,
} from '../logic/sample'
import type { Session, Label } from '../shared/types'
import { input, suggestions, storedDraft } from '../shared/api'

const steps = [
  'Client message',
  'Analysis',
  'Check details',
  'Options',
  'Share',
  'Client reply',
  'Final brief',
]
const titles = [
  'Start with a message',
  'What the client said',
  'Check the details',
  'Shape two options',
  'Ask the client',
  'Review the reply',
  'Your project brief',
]
const storage = 'briefready-v1'
const initial = { step: 0, draft: empty as Session, sampleMode: false }

function Copy({ value, title }: { value: string; title: string }) {
  const [notice, setNotice] = useState('')
  return (
    <>
      <button
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            setNotice('Copied')
          } catch {
            setNotice('Select the text above and copy it manually.')
          }
        }}
      >
        {title}
      </button>
      <span role="status">{notice}</span>
    </>
  )
}
export default function Flow() {
  const [state, setState] = useState(initial)
  const { draft: d, step, sampleMode } = state
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [warning, setWarning] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const lock = useRef(false)
  useEffect(() => {
    try {
      const saved = localStorage.getItem(storage)
      if (saved) {
        const value = JSON.parse(saved)
        if (
          !Number.isInteger(value.step) ||
          !steps[value.step] ||
          typeof value.sampleMode !== 'boolean' ||
          !storedDraft.safeParse(value.draft).success ||
          (value.step === 6 && !value.draft.approvedOn) ||
          (value.step > 0 &&
            !input.options[1].safeParse({
              action: 'suggestOptions',
              ...value.draft,
            }).success) ||
          (value.step >= 3 && !suggestions.safeParse(value.draft).success)
        )
          throw Error()
        setState(value)
      }
    } catch {
      setWarning('Saved work could not be opened. Keep this tab open.')
    }
    setReady(true)
  }, [])
  useEffect(() => {
    if (!ready) return
    try {
      if (!state.draft.message && !step) localStorage.removeItem(storage)
      else localStorage.setItem(storage, JSON.stringify(state))
    } catch {
      setWarning('Cannot save on this device. Keep this tab open.')
    }
  }, [ready, state, step])
  useEffect(() => {
    if (ready) heading.current?.focus()
  }, [step, ready])
  function move(next: number, draft = d, offline = sampleMode) {
    setError('')
    setState({ step: next, draft, sampleMode: offline })
  }
  function edit(patch: Partial<Session>) {
    move(step, { ...d, ...patch })
  }
  async function request(action: 'analyse' | 'suggestOptions' | 'readReply') {
    if (lock.current) return
    if (!d.message.trim() || (action === 'readReply' && !d.reply.trim())) {
      setError(
        'Please paste a ' + (step === 0 ? 'message' : 'reply') + ' first.',
      )
      return
    }
    lock.current = true
    setBusy(true)
    setError('')
    try {
      let result: Partial<Session> & { error?: string }
      if (
        action === 'readReply' &&
        /^(option\s+)?[ab][.!]?$/i.test(d.reply.trim())
      ) {
        result = { changes: preview(d, null, []) }
      } else if (sampleMode) {
        result =
          action === 'suggestOptions'
            ? { options }
            : { changes: sampleReply(d) }
      } else {
        const res = await fetch('/api', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action,
            message: d.message,
            points: d.points,
            options: d.options,
            reply: d.reply,
          }),
          signal: AbortSignal.timeout(40000),
        })
        result = (await res.json()) as Partial<Session> & { error?: string }
        if (!res.ok) {
          setError(result.error || 'Please try again.')
          return
        }
      }
      if (action === 'readReply') {
        if (!result.changes?.length) {
          setError(
            'No clear changes found. Try a choice like “B” or a specific answer.',
          )
          return
        }
        edit({ changes: result.changes })
      } else move(step + 1, { ...d, ...result })
    } catch {
      setError('Connection failed. Your text is safe. Please try again.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  function correct(id: string, label: Label) {
    const points = d.points.map((p) =>
      p.id === id ? { ...p, label, editedByUser: true } : p,
    )
    edit({
      points,
      conflicts: conflicts(points),
      unused: unused(d.message, points),
      // A correction makes previously generated suggestions stale.
      options: [],
      chosen: null,
      changes: [],
      approvedOn: undefined,
    })
  }
  const outgoing = share(d)
  const next = () => {
    if (step === 0 && d.points.length) return move(1)
    if (step === 0) return request('analyse')
    if (step === 2 && !d.options.length) return request('suggestOptions')
    if (step === 5) {
      if (d.approvedOn) return move(6)
      if (!d.changes.length) return request('readReply')
      return move(6, approve(d))
    }
    move(step + 1)
  }
  const actions = [
    d.points.length ? 'Resume analysis' : 'Analyse message',
    'Check details',
    'Review options',
    'Prepare message',
    'Add reply',
    d.approvedOn
      ? 'View brief'
      : d.changes.length
        ? 'Approve changes'
        : 'Preview changes',
  ]
  const invalid =
    step === 3 &&
    d.options.some(
      (o) =>
        !o.name.trim() ||
        [o.includes, o.notIncluded].some(
          (list) =>
            list.length > 10 || list.some((t) => !t.trim() || t.length > 500),
        ),
    )
  return (
    <>
      <header>
        <div className="bar flex items-center justify-between">
          <span className="brand flex items-center gap-2">
            <img width="36" height="36" src="/mark.svg" alt="" />
            BriefReady
          </span>
          <button
            className="clear"
            disabled={busy || !ready}
            onClick={() => {
              if (window.confirm('Clear this message and all saved work?')) {
                move(0, empty, false)
                setWarning('')
              }
            }}
          >
            <span aria-hidden="true">↺</span> Clear
          </button>
        </div>
      </header>
      <main>
        <aside>
          <p className="eyebrow">Project brief</p>
          <ol aria-label="Progress">
            {steps.map((s, i) => (
              <li
                key={s}
                aria-current={step === i ? 'step' : undefined}
                className={step > i ? 'past' : ''}
              >
                <span>{step > i ? '✓' : i + 1}</span>
                {s}
              </li>
            ))}
          </ol>
          <div className="count">
            Step {step + 1} of 7 · {steps[step]}
          </div>
          <progress aria-label="Brief progress" value={step + 1} max="7" />
        </aside>
        <section>
          {step > 0 && (
            <div className="original">
              <strong>Original message</strong>
              <p>{d.message}</p>
            </div>
          )}
          <div className="sheet">
            <p className="eyebrow">
              Step {String(step + 1).padStart(2, '0')} / 07{' '}
              {sampleMode ? ' · Sample result' : ''}
            </p>
            <h1 tabIndex={-1} ref={heading}>
              {titles[step]}
            </h1>
            {step === 0 && (
              <>
                <p>
                  Turn a rough request into a clear brief your client can
                  confirm.
                </p>
                <div className="writing">
                  <label htmlFor="message">Client message</label>
                  <textarea
                    id="message"
                    maxLength={4000}
                    rows={7}
                    disabled={busy}
                    placeholder="Paste your client’s message here…"
                    value={d.message}
                    onChange={(e) =>
                      move(0, { ...empty, message: e.target.value }, false)
                    }
                  />
                  <small>
                    {d.message.length.toLocaleString('en-US')} / 4,000
                  </small>
                </div>
              </>
            )}
            {[1, 2].includes(step) && (
              <>
                <p>
                  {step === 1
                    ? 'Compare each point with the client’s own words.'
                    : 'Correct any label before creating options.'}
                </p>
                {d.points.map((p) => (
                  <article key={p.id}>
                    <div className="row">
                      <strong className="capitalize">{p.category}</strong>
                      {step === 1 ? (
                        <span className={p.label}>
                          {p.label[0].toUpperCase() + p.label.slice(1)}
                        </span>
                      ) : (
                        <select
                          aria-label={'Label for ' + p.text}
                          value={p.label}
                          onChange={(e) =>
                            correct(p.id, e.target.value as Label)
                          }
                        >
                          {labels.map((l) => (
                            <option key={l} value={l}>
                              {l[0].toUpperCase() + l.slice(1)}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <p>{p.text}</p>
                    {p.quote && <blockquote>“{p.quote}”</blockquote>}
                    <small>
                      {p.editedByUser
                        ? 'Edited by you'
                        : p.quote
                          ? 'Quote checked'
                          : 'No supporting quote'}
                    </small>
                  </article>
                ))}
                <h2>Unused sentences</h2>
                {d.unused.length ? (
                  d.unused.map((s, i) => <p key={i}>{s}</p>)
                ) : (
                  <p>None left over.</p>
                )}
              </>
            )}
            {d.conflicts.map((c, i) => (
              <p role="alert" key={i}>
                {c.reason}
              </p>
            ))}
            {step === 3 && (
              <>
                <p>
                  Suggestion, not yet chosen. Edit each list using one item per
                  line.
                </p>
                {d.options.map((o) => (
                  <fieldset key={o.id}>
                    <legend>
                      Option {o.id} · {o.id === 'A' ? 'Basic' : 'Fuller'}
                    </legend>
                    {(['name', 'includes', 'notIncluded'] as const).map((k) => {
                      const update = (value: string) =>
                        edit({
                          options: d.options.map((item) =>
                            item.id === o.id
                              ? {
                                  ...item,
                                  [k]: k === 'name' ? value : value.split('\n'),
                                }
                              : item,
                          ),
                          chosen: null,
                          changes: [],
                          approvedOn: undefined,
                        })
                      return (
                        <label key={k}>
                          {
                            {
                              name: 'Name',
                              includes: 'Includes',
                              notIncluded: 'Not included',
                            }[k]
                          }
                          {k === 'name' ? (
                            <input
                              maxLength={500}
                              value={o.name}
                              onChange={(e) => update(e.target.value)}
                            />
                          ) : (
                            <textarea
                              rows={3}
                              value={o[k].join('\n')}
                              onChange={(e) => update(e.target.value)}
                            />
                          )}
                        </label>
                      )
                    })}
                  </fieldset>
                ))}
                {invalid && (
                  <p role="alert">
                    Use 1–10 nonempty lines per list, up to 500 characters each.
                  </p>
                )}
              </>
            )}
            {step === 4 && (
              <>
                <pre>{outgoing}</pre>
                <div className="buttons">
                  <a
                    href={'https://wa.me/?text=' + encodeURIComponent(outgoing)}
                    rel="noreferrer"
                    target="_blank"
                  >
                    WhatsApp
                  </a>
                  <a href={'mailto:?body=' + encodeURIComponent(outgoing)}>
                    Email
                  </a>
                  <Copy title="Copy" value={outgoing} />
                </div>
              </>
            )}
            {step === 5 && (
              <>
                <label>
                  Client reply
                  <textarea
                    rows={4}
                    maxLength={4000}
                    disabled={busy}
                    value={d.reply}
                    placeholder={
                      sampleMode ? response : 'Paste the client’s answer…'
                    }
                    onChange={(e) =>
                      edit({
                        reply: e.target.value,
                        changes: [],
                        approvedOn: undefined,
                      })
                    }
                  />
                </label>
                {d.changes.length > 0 && (
                  <>
                    <h2>
                      {d.approvedOn
                        ? 'Approved on ' + d.approvedOn
                        : 'Proposed changes'}
                    </h2>
                    {d.changes.map((c) => (
                      <article key={c.pointId}>
                        <strong>
                          {d.points.find((p) => p.id === c.pointId)?.category ||
                            'Option'}
                        </strong>
                        <p>Old: {c.oldValue}</p>
                        <p>New: {c.newValue}</p>
                        <blockquote>“{c.quote}”</blockquote>
                      </article>
                    ))}
                  </>
                )}
              </>
            )}
            {step === 6 && (
              <>
                <p>Approved on {d.approvedOn}</p>
                <pre>{summary(d)}</pre>
                <Copy title="Copy brief and checklist" value={summary(d)} />
              </>
            )}
            {error && <p role="alert">{error}</p>}
            <div className="buttons actions">
              {step > 0 ? (
                <button disabled={busy} onClick={() => move(step - 1)}>
                  ← Back
                </button>
              ) : (
                <button
                  className="sample"
                  disabled={busy || !ready}
                  onClick={() =>
                    move(1, { ...empty, message: example, ...sample() }, true)
                  }
                >
                  <span aria-hidden="true">▷</span> Sample result
                </button>
              )}
              {step < 6 && (
                <button
                  className="primary"
                  disabled={!ready || busy || invalid}
                  onClick={next}
                >
                  {busy ? 'Working…' : actions[step]} <span aria-hidden>→</span>
                </button>
              )}
            </div>
          </div>
          <p className="privacy">
            Use made-up data only. Drafts stay in this browser. AI requests go
            to Google after phone numbers and emails are masked.
          </p>
          {warning && <p role="status">{warning}</p>}
        </section>
      </main>
    </>
  )
}
