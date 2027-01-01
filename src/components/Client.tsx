// One decision per phone screen. Only Send answers publishes the review.
import { useEffect, useState } from 'react'
import { draftName } from '../portal/browser'
import type { PublicState, Submission } from '../portal/contracts'
import { unsure } from '../logic/questions'
import { Conversation, stamp, type Act } from './Project'

type ClientProps = { p: PublicState; act: Act; token: string }
type AnswerSheet = Omit<Submission, 'choice' | 'review'> & {
  choice: Submission['choice'] | ''
  review: { id: string; correct: boolean | null; comment: string }[]
}
function Ask({
  about,
  act,
  description,
}: {
  about: string
  act: Act
  description: string
}) {
  const [show, toggle] = useState(false)
  const [text, write] = useState('')
  return (
    <div className="ask">
      <button
        className="text-btn"
        aria-expanded={show}
        onClick={() => toggle(!show)}
      >
        Ask a question
      </button>
      {show && (
        <label>
          About {description}
          <textarea
            maxLength={800}
            value={text}
            placeholder="Type your question"
            onChange={(e) => write(e.target.value)}
          />
          <button
            disabled={!text.trim()}
            onClick={async () => {
              if (await act({ action: 'ask', about, text })) {
                write('')
                toggle(false)
              }
            }}
          >
            Send question
          </button>
        </label>
      )}
    </div>
  )
}
function FinalReview({ p, act }: { p: PublicState; act: Act }) {
  const [text, setText] = useState('')
  const [fix, setFix] = useState(false)
  if (!p.final) return null
  return (
    <section className="paper">
      <p className="eyebrow">
        {p.final.confirmedAt
          ? 'Confirmed · ' + stamp(p.final.confirmedAt)
          : 'Last check'}
      </p>
      <h1>
        {p.final.confirmedAt
          ? 'Thank you for confirming'
          : 'Does this look right?'}
      </h1>
      <pre>{p.final.brief}</pre>
      <pre>{p.final.checklist}</pre>
      {!p.final.confirmedAt && !p.canConfirm && (
        <p>Please wait for a current option before confirming.</p>
      )}
      {!p.final.confirmedAt && (
        <>
          <button
            className="primary"
            disabled={!p.canConfirm}
            onClick={() => act({ action: 'confirm' })}
          >
            Yes, this is right
          </button>
          <button onClick={() => setFix(true)}>Something is wrong</button>
          {fix && (
            <label>
              What needs fixing?
              <textarea
                value={text}
                maxLength={800}
                onChange={(e) => setText(e.target.value)}
              />
              <button
                disabled={!text.trim()}
                onClick={() => act({ action: 'wrong', text })}
              >
                Send correction
              </button>
            </label>
          )}
        </>
      )}
    </section>
  )
}
function initial(p: PublicState): AnswerSheet {
  return (
    p.sent ?? {
      review:
        p.previous?.review ??
        p.facts.map((f) => ({ id: f.id, correct: null, comment: '' })),
      answers: p.questions.map((q) => ({ id: q.id, value: '' })),
      choice: p.previous?.choice ?? '',
      request: p.previous?.request ?? '',
      extra: '',
    }
  )
}
export default function Client(props: ClientProps) {
  return (
    <ClientRound
      {...props}
      key={props.p.round + '-' + props.p.questions.map((q) => q.id).join()}
    />
  )
}
function ClientRound({ p, act, token }: ClientProps) {
  const [step, go] = useState(0)
  const [editing, edit] = useState(!p.sent)
  const [form, update] = useState<AnswerSheet>(() => initial(p))
  const [cache, setCache] = useState('')
  const [warning, warn] = useState('')
  const [other, setOther] = useState<string[]>([])
  const [explained, explain] = useState<string[]>([])
  const [feedback, setFeedback] = useState('')
  const count = p.questions.length
  const q = p.questions[step - 1]
  const value = form.answers[step - 1]?.value || ''
  const optionsStep = step === count + 1
  const reviewStep = step === count + 2
  useEffect(() => {
    let cancelled = false
    draftName(token)
      .then((name) => {
        if (cancelled) return
        const key = name + '-' + p.round
        for (let i = 0; i < p.round; i++)
          localStorage.removeItem(name + '-' + i)
        const saved = JSON.parse(localStorage.getItem(key) || 'null')
        if (
          saved &&
          saved.round === p.round &&
          saved.questions === p.questions.map((q) => q.id).join() &&
          Array.isArray(saved.form?.answers) &&
          Array.isArray(saved.form?.review) &&
          Number.isInteger(saved.step) &&
          saved.step >= 0 &&
          saved.step <= count + 2 &&
          ['A', 'B', 'neither', ''].includes(saved.form.choice) &&
          typeof saved.form.request === 'string' &&
          typeof saved.form.extra === 'string' &&
          saved.form.answers.every(
            (a: AnswerSheet['answers'][number], i: number) =>
              a?.id === p.questions[i]?.id && typeof a.value === 'string',
          ) &&
          saved.form.review.every(
            (r: AnswerSheet['review'][number], i: number) =>
              r?.id === p.facts[i]?.id &&
              typeof r.comment === 'string' &&
              [true, false, null].includes(r.correct),
          ) &&
          saved.form.answers.length === count &&
          saved.form.review.length === p.facts.length
        ) {
          update(saved.form)
          go(saved.step)
          edit(true)
        }
        setCache(key)
      })
      .catch(() => warn('Keep this tab open. We could not load your draft.'))
    return () => {
      cancelled = true
    }
  }, [token])
  useEffect(() => {
    if (!cache) return
    try {
      if (editing && !p.final)
        localStorage.setItem(
          cache,
          JSON.stringify({
            round: p.round,
            questions: p.questions.map((q) => q.id).join(),
            form,
            step,
          }),
        )
      else localStorage.removeItem(cache)
    } catch {
      warn('Keep this tab open. Draft saving is unavailable.')
    }
  }, [form, step, cache, editing, p.final])
  useEffect(() => {
    window.scrollTo(0, 0)
    document.querySelector<HTMLElement>('.phone h1')?.focus()
  }, [step, editing, !!p.final])
  const next = (index: number) => {
    setFeedback('')
    go(index)
  }
  const answer = (id: string, value: string) =>
    update({
      ...form,
      answers: form.answers.map((a) => (a.id === id ? { id, value } : a)),
    })
  const choice = (id: Submission['choice']) =>
    update({
      ...form,
      choice: id,
      request: id === 'neither' ? form.request : '',
    })
  function advance() {
    if (!step && form.review.some((r) => r.correct === null))
      return setFeedback(
        'Tap Correct or Change this for each line before continuing.',
      )
    if (!step && form.review.some((r) => !r.correct && !r.comment.trim()))
      return setFeedback('Tell us what to change in each item you marked.')
    if (q && !value.trim())
      return setFeedback(
        'Pick an example, enter your own answer or choose “I’m not sure”.',
      )
    if (
      optionsStep &&
      (!form.choice || (form.choice === 'neither' && !form.request.trim()))
    )
      return setFeedback(
        'Choose an option or tell us what you would like changed.',
      )
    next(step + 1)
  }
  async function send() {
    if (!form.choice) return
    if (form.review.some((r) => r.correct === null)) return next(0)
    const review = form.review.map((r) => ({
      ...r,
      correct: r.correct === true,
    }))
    if (
      await act({
        action: 'submit',
        submission: {
          ...form,
          review,
          choice: form.choice,
          revision: p.revision,
        },
      })
    ) {
      edit(false)
      next(0)
      if (cache)
        try {
          localStorage.removeItem(cache)
        } catch {
          warn('Clear the browser draft on a shared phone.')
        }
    }
  }
  if (p.final)
    return (
      <>
        <FinalReview p={p} act={act} />
        <Conversation p={p} act={act} />
      </>
    )
  if (p.sent && !editing)
    return (
      <>
        <section className="paper">
          <p className="eyebrow">Sent for review</p>
          <h1 tabIndex={-1}>Your answers are in.</h1>
          <p>
            Use this link to see replies and read the finished brief. You can
            close this tab.
          </p>
          {p.sent.choice === 'neither' &&
            p.approvedRequest === p.sent.request && (
              <p>
                Neither A nor B: changes requested. Your request is approved.
                Please wait for revised options.
              </p>
            )}
          <button
            onClick={() => {
              update(p.sent!)
              edit(true)
              next(0)
            }}
          >
            Review or change answers
          </button>
        </section>
        <Conversation p={p} act={act} />
      </>
    )
  return (
    <>
      <section className="paper">
        <p className="eyebrow">
          {!step
            ? 'Your message'
            : q
              ? 'Question ' + step + ' of ' + count
              : optionsStep
                ? 'Compare options'
                : 'Review answers'}
        </p>
        <progress aria-label="Your progress" value={step + 1} max={count + 3} />
        {step > 0 && (
          <details>
            <summary>Your first message</summary>
            <blockquote>{p.message}</blockquote>
          </details>
        )}
        {step === 0 && (
          <>
            <h1 tabIndex={-1}>Here is what we understood</h1>
            <blockquote>{p.message}</blockquote>
            <p>
              {p.previous
                ? 'Your earlier answers are saved. Check them or continue to the new questions.'
                : 'Check each line. Tell us if we got something wrong.'}
            </p>
            {!p.facts.length && <p>We need a few answers to get started.</p>}
            {p.facts.map((fact, i) => {
              const r = form.review[i]
              function setReview(correct: boolean, comment: string) {
                update({
                  ...form,
                  review: form.review.map((item, j) =>
                    j === i ? { id: fact.id, correct, comment } : item,
                  ),
                })
              }
              return (
                <article key={fact.id}>
                  <strong>{fact.text}</strong>
                  <div className="choices">
                    <button
                      aria-pressed={r.correct === true}
                      onClick={() => setReview(true, '')}
                    >
                      Correct
                    </button>
                    <button
                      aria-pressed={r.correct === false}
                      onClick={() => setReview(false, r.comment)}
                    >
                      Change this
                    </button>
                  </div>
                  {r.correct === false && (
                    <label>
                      What should it say?
                      <textarea
                        maxLength={800}
                        value={r.comment}
                        onChange={(e) => setReview(false, e.target.value)}
                      />
                    </label>
                  )}
                </article>
              )
            })}
          </>
        )}
        {q && (
          <>
            <h1 tabIndex={-1}>{q.text}</h1>
            <p>{q.why}</p>
            <div className="picks">
              {q.examples.map((example) => (
                <button
                  key={example}
                  aria-pressed={value === example}
                  onClick={() => answer(q.id, example)}
                >
                  {example}
                </button>
              ))}
              <button
                aria-pressed={
                  other.includes(q.id) &&
                  !q.examples.includes(value) &&
                  value !== unsure
                }
                onClick={() => {
                  setOther([...other, q.id])
                  answer(q.id, '')
                }}
              >
                Other
              </button>
              <button
                aria-pressed={value === unsure}
                onClick={() => answer(q.id, unsure)}
              >
                {unsure}
              </button>
            </div>
            {(other.includes(q.id) ||
              (value && !q.examples.includes(value) && value !== unsure)) && (
              <label>
                Your answer
                <textarea
                  rows={2}
                  maxLength={800}
                  value={value}
                  onChange={(e) => answer(q.id, e.target.value)}
                />
              </label>
            )}
            {value === unsure && (
              <p className="inset">{q.suggestion} You can decide later.</p>
            )}
            <button
              className="text-btn"
              aria-expanded={explained.includes(q.id)}
              onClick={() =>
                explain(
                  explained.includes(q.id)
                    ? explained.filter((k) => k !== q.id)
                    : [...explained, q.id],
                )
              }
            >
              Explain this to me
            </button>
            {explained.includes(q.id) && (
              <p className="inset">
                You can say “{q.examples[0]}” or give your own answer. {q.why}{' '}
                If you need more detail, ask below.
              </p>
            )}
            <Ask
              key={q.id}
              about={q.id}
              description={'question ' + step}
              act={act}
            />
          </>
        )}
        {optionsStep && (
          <>
            <h1 tabIndex={-1}>Which would you like?</h1>
            {p.previous?.choice && (
              <p>You can keep your last choice or change it here.</p>
            )}
            {p.approvedRequest && <p>Your request: {p.approvedRequest}</p>}
            <p>Suggestion, not yet chosen</p>
            <div className="compare">
              {p.options.map((o) => (
                <article key={o.id}>
                  <h2>
                    {o.id} · {o.name}
                  </h2>
                  <strong>Included</strong>
                  <ul>
                    {o.includes.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                  <strong>Not included</strong>
                  <ul>
                    {!o.notIncluded.length && <li>Nothing else excluded</li>}
                    {o.notIncluded.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                  <button
                    aria-pressed={form.choice === o.id}
                    onClick={() => choice(o.id)}
                  >
                    Choose {o.id}
                  </button>
                  <Ask about={o.id} description={'option ' + o.id} act={act} />
                </article>
              ))}
            </div>
            <button
              aria-pressed={form.choice === 'neither'}
              onClick={() => choice('neither')}
            >
              Neither, I want changes
            </button>
            {form.choice === 'neither' && (
              <label>
                What would work better?
                <textarea
                  maxLength={800}
                  value={form.request}
                  onChange={(e) => update({ ...form, request: e.target.value })}
                />
              </label>
            )}
            <label>
              Add something else I need
              <textarea
                maxLength={800}
                rows={2}
                value={form.extra}
                onChange={(e) => update({ ...form, extra: e.target.value })}
              />
            </label>
          </>
        )}
        {reviewStep && (
          <>
            <h1 tabIndex={-1}>Check your answers</h1>
            <p>
              Answers stay on this device until you press Send answers. Any
              questions you sent are already in the conversation.
            </p>
            {form.review.map((r, i) => (
              <article key={r.id}>
                <strong>{p.facts[i].text}</strong>
                <p>{r.correct ? 'Correct' : r.comment}</p>
              </article>
            ))}
            {form.answers.map((a, i) => (
              <article key={a.id}>
                <strong>{p.questions[i].text}</strong>
                <p>{a.value}</p>
                <button className="text-btn" onClick={() => next(i + 1)}>
                  Edit answer {i + 1}
                </button>
              </article>
            ))}
            <p>
              <strong>Your choice</strong> ·{' '}
              {form.choice === 'neither'
                ? 'Neither: ' + form.request
                : form.choice +
                  ' · ' +
                  p.options.find((o) => o.id === form.choice)?.name}
            </p>
            {form.extra && <p>Also needed: {form.extra}</p>}
          </>
        )}
        {feedback && <p role="alert">{feedback}</p>}
        <div className="buttons actions">
          {step > 0 && <button onClick={() => next(step - 1)}>Back</button>}
          {reviewStep ? (
            <button className="primary" onClick={send}>
              Send answers
            </button>
          ) : (
            <button className="primary" onClick={advance}>
              {optionsStep
                ? 'Review my answers'
                : q && step === count
                  ? 'See options'
                  : 'Continue'}
            </button>
          )}
        </div>
        {warning && <p role="status">{warning}</p>}
      </section>
      <Conversation p={p} act={act} />
    </>
  )
}
