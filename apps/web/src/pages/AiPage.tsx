import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useLocation } from 'react-router-dom'
import {
  Bot, Send, Sparkles, Check, ChefHat,
  TrendingUp, CheckSquare, GraduationCap, Target, Zap, Cpu,
} from 'lucide-react'
import { uid } from '../lib/useLocalStore'
import { api, type ApiFoodTimetableOut, type ApiSummary } from '../services/api'
import { formatCurrency, DEFAULT_CURRENCY } from '../lib/currencies'

type Message = {
  id: string
  role: 'user' | 'assistant'
  text: string
  ts: Date
}

const SUGGESTIONS = [
  { label: 'What is due today?',       icon: CheckSquare },
  { label: 'How is my study progress?', icon: GraduationCap },
  { label: 'Summarise my finances',    icon: TrendingUp },
  { label: 'Change my Friday supper',  icon: ChefHat },
  { label: 'Am I on track with goals?', icon: Target },
]

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const MEAL_TYPES = ['breakfast', 'lunch', 'supper'] as const

function fmt(ts: Date) {
  return ts.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** Render newlines in assistant text as paragraph breaks */
function BubbleText({ text }: { text: string }) {
  const lines = text.split('\n')
  return (
    <>
      {lines.map((line, i) => (
        line.trim() === '' ? null : (
          <span key={i} className="bubble-line">
            {line}
          </span>
        )
      ))}
    </>
  )
}

export function AiPage() {
  const location = useLocation()
  const initialPrompt = (location.state as { prompt?: string } | null)?.prompt

  const [messages, setMessages]       = useState<Message[]>([])
  const [draft, setDraft]             = useState('')
  const [sending, setSending]         = useState(false)
  const [historyLoading, setHistoryLoading] = useState(true)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [timetable, setTimetable]     = useState<ApiFoodTimetableOut[]>([])
  const [summary, setSummary]         = useState<ApiSummary | null>(null)
  const [currencyCode, setCurrencyCode] = useState(DEFAULT_CURRENCY)
  const [mode, setMode]               = useState<'normal' | 'agentic'>('agentic')

  const started      = useRef(false)
  const controllerRef = useRef<AbortController | null>(null)
  const logRef       = useRef<HTMLDivElement>(null)
  const inputRef     = useRef<HTMLInputElement>(null)

  /* ── data fetch ── */
  useEffect(() => {
    let active = true
    api.assistant.history().then(({ messages: history }) => {
      if (active) {
        setMessages(history.map(message => ({
          id: String(message.id),
          role: message.role,
          text: message.text,
          ts: new Date(message.created_at),
        })))
      }
    }).catch(err => {
      if (active) {
        setHistoryError(err instanceof Error ? err.message : 'Could not load assistant memory.')
      }
    }).finally(() => {
      if (active) setHistoryLoading(false)
    })
    return () => { active = false }
  }, [])

  // The assistant writes meals and transactions server-side, so pull fresh
  // data after every reply instead of showing a stale context panel.
  const refreshData = useCallback(() => {
    api.budget.get().then(data => {
      setTimetable(data.timetable ?? [])
      setCurrencyCode(data.currency ?? DEFAULT_CURRENCY)
    }).catch(() => {})
    api.summary().then(setSummary).catch(() => {})
  }, [])

  useEffect(() => {
    refreshData()
  }, [refreshData])

  /* ── auto-scroll ── */
  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight
    }
  }, [messages])

  /* ── send ── */
  const send = useCallback(async (question: string) => {
    const clean = question.trim()
    if (!clean || sending || historyLoading) return

    setMessages(cur => [...cur, { id: uid(), role: 'user', text: clean, ts: new Date() }])
    setDraft('')
    setSending(true)

    controllerRef.current?.abort()
    const ctrl = new AbortController()
    controllerRef.current = ctrl

    const assistantId = uid()
    setMessages(cur => [...cur, { id: assistantId, role: 'assistant', text: '', ts: new Date() }])

    try {
      const { created_at } = await api.assistant.stream(
        clean,
        currencyCode,
        ctrl.signal,
        delta => setMessages(cur => cur.map(m => (
          m.id === assistantId ? { ...m, text: m.text + delta } : m
        ))),
        mode,
      )
      if (!ctrl.signal.aborted) {
        setMessages(cur => cur.map(m => (
          m.id === assistantId ? { ...m, ts: new Date(created_at) } : m
        )))
        refreshData()
      }
    } catch (err) {
      if (ctrl.signal.aborted) return
      const text = err instanceof Error ? err.message : 'The assistant is unavailable right now.'
      setMessages(cur => cur.map(m => (
        m.id === assistantId
          ? { ...m, text: m.text ? `${m.text}\n\n${text}` : text }
          : m
      )))
    } finally {
      if (controllerRef.current === ctrl) {
        setSending(false)
        controllerRef.current = null
        inputRef.current?.focus()
      }
    }
  }, [sending, historyLoading, currencyCode, refreshData, mode])

  /* ── initial prompt from router state ── */
  useEffect(() => {
    if (!historyLoading && initialPrompt && !started.current) {
      started.current = true
      send(initialPrompt)
    }
  }, [historyLoading, initialPrompt, send])

  useEffect(() => () => {
    controllerRef.current?.abort()
  }, [])

  function submit(e: FormEvent) {
    e.preventDefault()
    send(draft)
  }

  /* ── timetable helpers ── */
  function eatMeal(id: string) {
    api.budget.eatTimetableEntry(id).then(updated => {
      setTimetable(cur => cur.map(e => e.id === updated.id ? updated : e))
    }).catch(() => {})
  }

  const eatenCount = timetable.filter(e => e.eaten).length
  const totalCost  = timetable.reduce((s, e) => s + e.cost, 0)

  /* ── summary chips ── */
  const finance  = summary?.finance.by_currency[currencyCode]
  const learning = summary?.learning
  const goals    = summary?.goals

  /* ── render ── */
  return (
    <div className="page ai-page">

      {/* ── header ── */}
      <header className="ai-header">
        <div className="ai-header-brand">
          <span className="ai-brand-orb">
            <Bot size={20} />
          </span>
          <div>
            <p className="eyebrow">AI assistant</p>
            <h1>Ask LifeOS</h1>
          </div>
        </div>
        <div className="ai-header-actions">
          <button
            type="button"
            className={`ai-mode-toggle${mode === 'agentic' ? ' agentic' : ''}`}
            onClick={() => setMode(m => m === 'agentic' ? 'normal' : 'agentic')}
            aria-label={mode === 'agentic' ? 'Switch to normal chat (no tools)' : 'Switch to agentic mode (with tools)'}
            title={mode === 'agentic' ? 'Agentic mode — AI can use tools' : 'Normal mode — chat only'}
          >
            {mode === 'agentic' ? <Cpu size={16} /> : <Bot size={16} />}
            <span>{mode === 'agentic' ? 'Agentic' : 'Normal'}</span>
          </button>
        </div>
        <p className="ai-header-sub">
          Answers use your LifeOS data and configured assistant service. Chat messages are automatically deleted after 30 days.
        </p>
      </header>

      {/* ── two-column body ── */}
      <div className="ai-body">

        {/* ── left: chat ── */}
        <section className="ai-chat-col" aria-label="Chat">

          {/* message log */}
          <div className="ai-log" ref={logRef} aria-live="polite" aria-label="Conversation">
            {historyError && (
              <p className="ai-empty-hint" role="alert">{historyError}</p>
            )}
            {historyLoading ? (
              <p className="ai-empty-hint">Loading your conversation…</p>
            ) : messages.length === 0 ? (
              <div className="ai-empty">
                <div className="ai-empty-orb">
                  <Sparkles size={28} />
                </div>
                <h2>How can I help today?</h2>
                <p>Try one of these or type your own question below.</p>
                <div className="ai-suggestions">
                  {SUGGESTIONS.map(({ label, icon: Icon }) => (
                    <button key={label} type="button" className="ai-suggestion" onClick={() => send(label)}>
                      <Icon size={13} />
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg, idx) => {
                const isLast   = idx === messages.length - 1
                const isStream = sending && msg.role === 'assistant' && isLast
                return (
                  <div key={msg.id} className={`ai-bubble-row ${msg.role}`}>
                    {msg.role === 'assistant' && (
                      <span className="ai-bubble-avatar" aria-hidden="true">
                        <Bot size={13} />
                      </span>
                    )}
                    <div className="ai-bubble-wrap">
                      <div className={`ai-bubble ${msg.role}${isStream && msg.text === '' ? ' is-loading' : ''}`}>
                        {isStream && msg.text === '' ? (
                          <span className="ai-typing" aria-label="Typing">
                            <span /><span /><span />
                          </span>
                        ) : (
                          <BubbleText text={msg.text} />
                        )}
                        {isStream && msg.text !== '' && (
                          <span className="ai-cursor" aria-hidden="true">▋</span>
                        )}
                      </div>
                      <span className="ai-bubble-ts">{fmt(msg.ts)}</span>
                    </div>
                  </div>
                )
              })
            )}
          </div>

           {/* input bar */}
           <form className="ai-input-bar" onSubmit={submit}>
             <div className="ai-input-wrap">
               <input
                 ref={inputRef}
                 value={draft}
                 onChange={e => setDraft(e.target.value)}
                 placeholder={historyLoading ? 'Loading conversation…' : 'Ask about tasks, money, meals, goals…'}
                 aria-label="Message the assistant"
                 disabled={sending || historyLoading}
                 maxLength={500}
               />
               {draft.length > 400 && (
                 <span className="ai-char-count">{500 - draft.length}</span>
               )}
             </div>
             <button
               type="submit"
               className={`ai-send-btn${sending ? ' loading' : ''}`}
               disabled={sending || historyLoading || !draft.trim()}
               aria-label={sending ? 'AI is responding' : 'Send message'}
             >
               {sending ? (
                 <>
                   <span className="ai-send-spinner" aria-hidden="true" />
                   <span className="ai-send-text">AI is responding…</span>
                 </>
               ) : (
                 <>
                   <Send size={16} aria-hidden="true" />
                   <span className="ai-send-text">Send</span>
                 </>
               )}
             </button>
           </form>
        </section>

        {/* ── right: context panel ── */}
        <aside className="ai-context-col" aria-label="Your data at a glance">

          {/* live stats */}
          <div className="ai-context-card">
            <h3 className="ai-context-title">
              <Zap size={13} /> Snapshot
            </h3>
            <div className="ai-stat-grid">
              <div className="ai-stat">
                <span className="ai-stat-label">Balance</span>
                <strong className="ai-stat-value">
                  {finance ? formatCurrency(finance.balance, currencyCode) : '—'}
                </strong>
              </div>
              <div className="ai-stat">
                <span className="ai-stat-label">Learning</span>
                <strong className="ai-stat-value">
                  {learning ? `${learning.percent}%` : '—'}
                </strong>
              </div>
              <div className="ai-stat">
                <span className="ai-stat-label">Goals avg</span>
                <strong className="ai-stat-value">
                  {goals ? `${goals.average_percent}%` : '—'}
                </strong>
              </div>
              <div className="ai-stat">
                <span className="ai-stat-label">Steps today</span>
                <strong className="ai-stat-value">
                  {summary ? summary.health.steps.toLocaleString() : '—'}
                </strong>
              </div>
            </div>
          </div>

          {/* food timetable */}
          <div className="ai-context-card ai-context-card--grow">
            <h3 className="ai-context-title">
              <ChefHat size={13} /> Weekly meals
              <span className="ai-timetable-badge">
                {eatenCount}/{timetable.length} eaten · {formatCurrency(totalCost, currencyCode)}
              </span>
            </h3>

            {timetable.length === 0 ? (
              <p className="ai-empty-hint">
                No meals planned. Ask me to add one, for example “set Tuesday supper to ugali”.
              </p>
            ) : (
              <ul className="ai-meal-list" aria-label="Weekly food timetable">
                {DAYS.map((day, dayIndex) => {
                  const dayMeals = timetable.filter(entry => entry.day_of_week === dayIndex)
                  return (
                    <li key={day} className="ai-meal-daygroup">
                      <span className="ai-meal-day">{day}</span>
                      <div className="ai-meal-slots">
                        {MEAL_TYPES.map(slot => {
                          const entry = dayMeals.find(meal => meal.meal_type === slot)
                          const eaten = entry?.eaten ?? false
                          return (
                            <div key={slot} className={`ai-meal-row ${eaten ? 'eaten' : ''}`}>
                              <span className="ai-meal-slot">{slot}</span>
                              <span className="ai-meal-name">{entry?.meal ?? '—'}</span>
                              <span className="ai-meal-cost">
                                {entry ? formatCurrency(entry.cost, currencyCode) : ''}
                              </span>
                              <button
                                type="button"
                                className="ai-meal-btn"
                                disabled={eaten || !entry?.id}
                                aria-label={
                                  eaten
                                    ? `${day} ${slot} eaten`
                                    : `Mark ${day} ${slot} as eaten`
                                }
                                onClick={() => entry?.id && eatMeal(entry.id)}
                              >
                                <Check size={11} />
                              </button>
                            </div>
                          )
                        })}
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

        </aside>
      </div>
    </div>
  )
}
