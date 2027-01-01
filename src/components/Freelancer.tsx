// The private desk keeps raw client statements apart from approved decisions.
import { useEffect, useState, type ReactNode } from 'react'
import { link, savedLinks } from '../portal/browser'
import { conflicts, questions } from '../logic/brief'

import { splitRequest } from '../portal/contracts'
import { currentChoice, requested } from '../portal/project'
import type { PrivateState, Proposal } from '../portal/contracts'
import { type Act, Conversation, stamp } from './Project'

function CopyText({ value, children }: { value: string; children: ReactNode }) {
  const [feedback, show] = useState('')
  return (
    <>
      <button
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            show('Copied')
          } catch {
            show('Select the text above and copy it.')
          }
        }}
      >
        {children}
      </button>
      <span role="status">{feedback}</span>
    </>
  )
}
function ClientLinks({
  token,
  confirmed,
}: {
  token: string
  confirmed: boolean
}) {
  const [url, setUrl] = useState('')
  const [qr, setQr] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    savedLinks()
      .then((keys) => {
        const record = keys.find((x) => x.freelancer === token)
        if (!record) throw Error()
        const address = link('c', record.client)
        setUrl(address)
        import('qrcode')
          .then((mod) =>
            mod.default.toDataURL(address, {
              margin: 3,
              width: 180,
              color: { dark: '#272720', light: '#fffefa' },
            }),
          )
          .then(setQr)
          .catch(() => setError('QR unavailable. Copy the link instead.'))
      })
      .catch(() =>
        setError(
          'The client address is saved in the browser where you made this project.',
        ),
      )
  }, [token])
  const message =
    'Please ' +
    (confirmed
      ? 'read the agreed brief'
      : 'review the website details and reply here') +
    ': ' +
    url
  return (
    <section className="paper links">
      <h2>Client link</h2>
      {url && (
        <>
          <label>
            Share this link with your client
            <input readOnly value={url} onFocus={(e) => e.target.select()} />
          </label>
          <div className="buttons">
            <CopyText value={url}>Copy client link</CopyText>
            <a
              href={'https://wa.me/?text=' + encodeURIComponent(message)}
              target="_blank"
              rel="noreferrer"
            >
              WhatsApp
            </a>
            <a
              href={
                'mailto:?subject=Your%20website&body=' +
                encodeURIComponent(message)
              }
            >
              Email
            </a>
          </div>
          {qr && (
            <details>
              <summary>Show QR code</summary>
              <img
                alt="Scan to open the client link"
                width="180"
                height="180"
                src={qr}
              />
            </details>
          )}
        </>
      )}
      {error && <p role="status">{error}</p>}
      <div className="private-link">
        <strong>Private · Never share your own link</strong>
        <p>
          It can approve changes and delete the project. Keep a copy on a
          trusted device.
        </p>
        <CopyText value={link('f', token)}>Copy my private link</CopyText>
      </div>
    </section>
  )
}
function ReviewChange({
  item,
  act,
  p,
}: {
  item: Proposal
  act: Act
  p: PrivateState
}) {
  const [query, setQuery] = useState(item.suggested || '')
  const [back, show] = useState(false)
  const [send, setSend] = useState(false)
  const target = p.points.find((t) => t.id === item.target)
  const title =
    item.target === 'chosen'
      ? 'Option'
      : (target?.category ??
        p.questions.find(
          (q) => q.pointId === item.target.replace(/^detail-/, ''),
        )?.category ??
        'Extra request')
  const original = p.questions.find(
    (q) =>
      q.pointId === item.target.replace(/^detail-/, '') &&
      !p.sent?.review.some((r) => r.id === item.target && !r.correct),
  )?.text

  return (
    <article className="decision">
      <div className="between">
        <strong className="capitalize">{title}</strong>
        <small>
          {item.source} · {stamp(item.at)}
        </small>
      </div>
      {original && <p>{original}</p>}
      <div className="diff">
        <p>
          <small>Old value</small>
          {item.oldValue}
        </p>
        <p>
          <small>New value</small>
          {item.newValue}
        </p>
      </div>
      <blockquote>
        <mark>“{item.quote}”</mark>
      </blockquote>
      {item.unanswered && (
        <p>Stays To be confirmed. The client hasn’t decided.</p>
      )}
      {item.suggested && (
        <div className="inset">
          <strong>Unclear · Suggested follow-up</strong>
          <p>{item.suggested}</p>
          <label className="tick">
            <input
              type="checkbox"
              checked={send}
              onChange={(e) => setSend(e.target.checked)}
            />
            Ask on approval
          </label>
        </div>
      )}
      {(back || send) && (
        <label>
          Follow-up question
          <textarea
            rows={2}
            maxLength={500}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      )}
      <div className="buttons">
        {!back && (
          <button
            className="primary"
            disabled={send && !query.trim()}
            onClick={() =>
              act({
                action: 'decide',
                decision: 'approve',
                change: item.id,
                question: send ? query : undefined,
              })
            }
          >
            {send ? 'Approve and ask' : 'Approve'}
          </button>
        )}
        <button
          onClick={() =>
            act({ action: 'decide', decision: 'reject', change: item.id })
          }
        >
          Reject
        </button>
        {!back ? (
          <button onClick={() => show(true)}>Send back</button>
        ) : (
          <>
            <button
              disabled={!query.trim()}
              onClick={() =>
                act({
                  action: 'decide',
                  decision: 'return',
                  change: item.id,
                  question: query,
                })
              }
            >
              Send follow-up
            </button>
            <button onClick={() => show(false)}>Cancel</button>
          </>
        )}
      </div>
    </article>
  )
}
function Follow({ p, act }: { p: PrivateState; act: Act }) {
  const [question, write] = useState('')
  const [target, setTarget] = useState(p.later[0]?.pointId ?? 'chosen')
  return (
    <section className="paper">
      <h2>Ask a follow-up</h2>
      <p>
        Choose what the reply should update. The client will see the question on
        the same link.
      </p>
      {p.later.length > 0 && (
        <div className="picks">
          {p.later.map((q) => (
            <button
              key={q.pointId}
              onClick={() => {
                setTarget(q.pointId)
                write(q.text)
              }}
            >
              Use suggested question · {q.category}
            </button>
          ))}
        </div>
      )}
      <label>
        About
        <select value={target} onChange={(e) => setTarget(e.target.value)}>
          <option value="chosen">Option choice</option>
          {p.points.map((pt) => (
            <option key={pt.id} value={pt.id}>
              {pt.category} · {pt.text}
            </option>
          ))}
        </select>
      </label>
      <label>
        Question for the client
        <textarea
          rows={2}
          maxLength={500}
          value={question}
          onChange={(e) => write(e.target.value)}
        />
      </label>
      <button
        disabled={!question.trim()}
        onClick={async () => {
          if (await act({ action: 'follow', target, text: question })) write('')
        }}
      >
        Ask follow-up
      </button>
    </section>
  )
}
function Manual({ act }: { act: Act }) {
  const [text, write] = useState('')
  return (
    <details className="paper">
      <summary>Paste reply manually</summary>
      <p>
        Paste only the client’s own WhatsApp or email reply. This goes into
        review first.
      </p>
      <label>
        Original client reply
        <textarea
          rows={3}
          value={text}
          maxLength={4000}
          onChange={(e) => write(e.target.value)}
        />
      </label>
      <button
        disabled={!text.trim()}
        onClick={async () => {
          if (await act({ action: 'manual', reply: text })) write('')
        }}
      >
        Preview pasted reply
      </button>
    </details>
  )
}
function Revision({
  p,
  act,
  request,
}: {
  p: PrivateState
  act: Act
  request: string
}) {
  const initial = splitRequest(request)
  const [a, b] = p.options
  const [first, setFirst] = useState(
    p.revisedFor ? (a.includes.at(-1) ?? '') : '',
  )
  const [second, setSecond] = useState(
    p.revisedFor ? (b.includes.at(-1) ?? '') : '',
  )
  return (
    <section className="paper">
      <h2>
        {p.revisedFor ? 'Revise options' : 'Neither A nor B: changes requested'}
      </h2>
      <blockquote>{request}</blockquote>
      <p>
        Both options include the approved changes. Add any earlier items you
        want to keep.
      </p>
      {initial.required && <p>Required: {initial.required}</p>}
      {initial.excluded && <p>Excluded: {initial.excluded}</p>}
      <label>
        Option A adds
        <textarea
          maxLength={500}
          value={first}
          onChange={(e) => setFirst(e.target.value)}
        />
      </label>
      <label>
        Option B adds
        <textarea
          maxLength={500}
          value={second}
          onChange={(e) => setSecond(e.target.value)}
        />
      </label>
      <p>
        Review both before sending. The client must choose again on the same
        link.
      </p>
      <button
        disabled={!first.trim() || !second.trim()}
        onClick={() => act({ action: 'revise', additions: [first, second] })}
      >
        Send revised options
      </button>
    </section>
  )
}
export default function Freelancer({
  p,
  act,
  token,
}: {
  p: PrivateState
  act: Act
  token: string
}) {
  const open = p.threads.some((t) => !t.answer)
  const request = requested(p)
  const ready =
    currentChoice(p) &&
    p.submittedAt &&
    !open &&
    !p.pending.length &&
    (!p.questions.length || p.sent || p.manual)
  return (
    <>
      <h1>Project review</h1>
      <div className="desk-grid">
        <div>
          <section className="paper">
            <p className="eyebrow">Original message</p>
            <blockquote>{p.message}</blockquote>
            <details>
              <summary>Shared questions and options</summary>
              {p.questions.map((q) => (
                <p key={q.id}>{q.text}</p>
              ))}
              {request && !p.revisedFor ? (
                <p>Both earlier options were declined.</p>
              ) : (
                p.options.map((o) => (
                  <article key={o.id}>
                    <strong>
                      {o.id} · {o.name}
                    </strong>
                    <p>Includes: {o.includes.join(', ')}</p>
                    <p>Not included: {o.notIncluded.join(', ')}</p>
                  </article>
                ))
              )}
            </details>
          </section>
          {p.status !== 'Disabled' && (
            <ClientLinks token={token} confirmed={!!p.final} />
          )}
          <section className="paper">
            <h2>Link settings</h2>
            <p>
              Disabling stops client access. Deleting permanently removes the
              project for both people.
            </p>
            <div className="buttons">
              {p.status !== 'Disabled' && (
                <button
                  onClick={() => {
                    if (confirm('Disable the client link permanently?'))
                      void act({ action: 'disable' })
                  }}
                >
                  Disable link
                </button>
              )}
              <button
                onClick={() => {
                  if (confirm('Delete the project and both links permanently?'))
                    void act({ action: 'delete' })
                }}
              >
                Delete project
              </button>
              <a href="/">All projects</a>
            </div>
          </section>
        </div>
        <div>
          <Conversation p={p} owner act={act} />
          {p.status !== 'Disabled' &&
            p.final &&
            !p.final.confirmedAt &&
            request &&
            !currentChoice(p) && <Revision p={p} act={act} request={request} />}
          {p.status !== 'Disabled' && !p.final && (
            <>
              <section className="paper">
                <p className="eyebrow">Your approval required</p>
                <h2>Proposed changes ({p.pending.length})</h2>
                <p>
                  {p.pending.length
                    ? 'Check the words and date before applying each change.'
                    : 'No changes waiting for review.'}
                </p>
                {p.pending.map((item) => (
                  <ReviewChange key={item.id} item={item} p={p} act={act} />
                ))}
              </section>
              {p.sent && (
                <details className="paper">
                  <summary>Client answers · {stamp(p.submittedAt!)}</summary>
                  {p.sent.review.map((r) => (
                    <p key={r.id}>
                      {p.facts.find((f) => f.id === r.id)?.text} ·{' '}
                      {r.correct ? 'Correct' : r.comment}
                    </p>
                  ))}
                  {p.sent.answers.map((a) => (
                    <article key={a.id}>
                      <strong>
                        {p.questions.find((q) => q.id === a.id)?.text}
                      </strong>
                      <p>{a.value}</p>
                    </article>
                  ))}
                  <p>
                    Option: {p.sent.choice} {p.sent.request}
                  </p>
                  <p>{p.sent.extra}</p>
                </details>
              )}
              {p.manual && (
                <details className="paper">
                  <summary>Pasted client reply</summary>
                  <p>{p.manual}</p>
                </details>
              )}
              {request &&
                !p.pending.some((item) => item.target === 'chosen') && (
                  <Revision
                    p={p}
                    act={act}
                    request={request}
                    key={request + (p.revision ?? 0)}
                  />
                )}
              {request && (
                <p>
                  For a new choice, use the client link. A pasted letter could
                  refer to older options.
                </p>
              )}
              <Manual act={act} />
              <Follow p={p} act={act} />
              <section className="paper">
                <h2>Ready for the client?</h2>
                {conflicts(p.points).map((c, i) => (
                  <p role="alert" key={i}>
                    {c.reason}
                  </p>
                ))}
                <p>
                  {currentChoice(p)
                    ? 'Approved option: ' + p.chosen
                    : request
                      ? 'Waiting for a new choice'
                      : 'Approved option: To be confirmed'}
                </p>
                <details>
                  <summary>Approved details and gaps</summary>
                  {p.points.map((point) => (
                    <article key={point.id}>
                      <strong>
                        {point.category} · {point.label}
                      </strong>
                      <p>
                        {point.label === 'missing'
                          ? questions[point.category]
                          : point.text}
                      </p>
                    </article>
                  ))}
                </details>
                <p>
                  {!ready
                    ? 'Finish the review and wait for open replies.'
                    : 'Your client will see the brief on the same link. Unanswered details stay “To be confirmed”.'}
                </p>
                <button
                  className="primary"
                  disabled={!ready}
                  onClick={() => act({ action: 'send' })}
                >
                  Send for final confirmation
                </button>
              </section>
            </>
          )}
          {p.final && (p.final.confirmedAt || !request || currentChoice(p)) && (
            <section className="paper">
              <h2>
                {p.final.confirmedAt
                  ? 'Confirmed on ' + stamp(p.final.confirmedAt)
                  : 'Waiting for final confirmation'}
              </h2>
              <pre>{p.final.brief}</pre>
              <pre>{p.final.checklist}</pre>
              {p.final.confirmedAt && (
                <div className="buttons">
                  <CopyText value={p.final.brief}>Copy brief</CopyText>
                  <CopyText value={p.final.checklist}>Copy checklist</CopyText>
                </div>
              )}
            </section>
          )}
          <section className="paper">
            <h2>Decision history</h2>
            {!p.history.length && (
              <p>
                Approvals, rejections and returned answers will appear here.
              </p>
            )}
            {[...p.history].reverse().map((h) => (
              <article key={h.id}>
                <strong>
                  {h.decision === 'approve'
                    ? 'Approved'
                    : h.decision === 'reject'
                      ? 'Rejected'
                      : 'Sent back'}
                </strong>
                <p>
                  {h.oldValue} → {h.newValue}
                </p>
                <small>
                  {h.source} · received {stamp(h.at)} · reviewed {stamp(h.date)}
                </small>
              </article>
            ))}
          </section>
        </div>
      </div>
    </>
  )
}
