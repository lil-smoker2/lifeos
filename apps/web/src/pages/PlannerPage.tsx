import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, Plus, Trash2 } from 'lucide-react'
import { PageHeader } from '../components/PageHeader'
import { useEvents } from '../features/events/useEvents'
import { clockTime, dayOf, localDateTime } from '../lib/dates'

const WEEKDAYS   = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]
const TONES: Array<'blue' | 'violet' | 'orange' | 'green'> = ['blue', 'violet', 'orange', 'green']

const EMOJI_PICKS = [
  '🎄', '🎅', '🎁', '🎆', '🎇', '🥳', '🎂', '🎉',
  '🏖️', '✈️', '🎓', '💼', '🏥', '⚽', '🎵', '🙏',
  '❤️', '🌙', '☀️', '🌧️', '📚', '💪', '🍽️', '🤝',
]

/** Stagger each day's hue-rotation cycle so they're never in sync */
function dayDelay(day: number): string {
  return `-${(((day - 1) / 31) * 6).toFixed(2)}s`
}

// ── public holidays ──────────────────────────────────────────────────────────

type Holiday = { emoji: string; name: string }

/** Anonymous Gregorian Easter (Meeus/Jones/Butcher algorithm) */
function easterDate(year: number): { month: number; day: number } {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31) - 1 // 0-based
  const day   = ((h + l - 7 * m + 114) % 31) + 1
  return { month, day }
}

/** Build a map of "M-D" → Holiday for a given year */
function buildHolidays(year: number): Map<string, Holiday> {
  const map = new Map<string, Holiday>()
  const set = (month: number, day: number, emoji: string, name: string) =>
    map.set(`${month}-${day}`, { emoji, name })

  // ── fixed global ──
  set(0,  1,  '🎆', "New Year's Day")
  set(0,  6,  '👑', "Epiphany")
  set(1,  2,  '🕯️', "Groundhog Day")
  set(1,  14, '❤️',  "Valentine's Day")
  set(2,  17, '🍀', "St Patrick's Day")
  set(3,  1,  '🤡', "April Fools' Day")
  set(3,  22, '🌍', "Earth Day")
  set(4,  1,  '💪', "Labour Day")
  set(4,  4,  '⭐', "Star Wars Day")
  set(5,  1,  '👶', "International Children's Day")
  set(5,  5,  '🌍', "World Environment Day")
  set(5,  21, '🌞', "World Music Day")
  set(6,  4,  '🗽', "US Independence Day")
  set(7,  12, '👶', "International Youth Day")
  set(9,  31, '🎃', "Halloween")
  set(10, 11, '🕊️', "Remembrance Day")
  set(11, 24, '🎄', "Christmas Eve")
  set(11, 25, '🎄', "Christmas Day")
  set(11, 26, '🎁', "Boxing Day")
  set(11, 31, '🥂', "New Year's Eve")

  // ── Kenyan public holidays ──
  set(0,  1,  '🇰🇪', "New Year (Kenya)")
  set(1,  11, '🇰🇪', "Madaraka Eve")
  set(4,  1,  '🇰🇪', "Labour Day (Kenya)")
  set(5,  1,  '🇰🇪', "Madaraka Day")
  set(9,  10, '🇰🇪', "Moi Day / Huduma Day")
  set(9,  20, '🇰🇪', "Mashujaa Day")
  set(11, 12, '🇰🇪', "Jamhuri Day")

  // ── computed: Easter + related ──
  const { month: em, day: ed } = easterDate(year)
  const easterMs  = new Date(year, em, ed).getTime()
  const dayMs     = 86_400_000
  const addDay    = (ms: number) => { const d = new Date(ms); return { m: d.getMonth(), d: d.getDate() } }

  const ash       = addDay(easterMs - 46 * dayMs)
  const palmSun   = addDay(easterMs - 7  * dayMs)
  const goodFri   = addDay(easterMs - 2  * dayMs)
  const holySat   = addDay(easterMs - 1  * dayMs)
  const ascension = addDay(easterMs + 39 * dayMs)
  const pentecost = addDay(easterMs + 49 * dayMs)

  set(ash.m,       ash.d,       '✝️',  "Ash Wednesday")
  set(palmSun.m,   palmSun.d,   '🌿', "Palm Sunday")
  set(goodFri.m,   goodFri.d,   '✝️',  "Good Friday")
  set(holySat.m,   holySat.d,   '🕯️', "Holy Saturday")
  set(em,          ed,          '🐣', "Easter Sunday")
  set(ascension.m, ascension.d, '☁️', "Ascension Day")
  set(pentecost.m, pentecost.d, '🔥', "Pentecost")

  return map
}

const NOW = new Date()

export function PlannerPage() {
  const { events, isLoading, error, create, remove } = useEvents()

  // Calendar navigation state — start on the real current month
  const [viewYear,  setViewYear]  = useState(NOW.getFullYear())
  const [viewMonth, setViewMonth] = useState(NOW.getMonth())   // 0-based

  // Selected day — start on today if we're in the current month
  const [selectedDay, setSelectedDay] = useState(NOW.getDate())

  // Add-event form
  const [title, setTitle] = useState('')
  const [emoji, setEmoji] = useState('')
  const [place, setPlace] = useState('')
  const [start, setStart] = useState('09:00')
  const [tone, setTone]   = useState<'blue' | 'violet' | 'orange' | 'green'>('blue')

  // ── calendar grid ───────────────────────────────────────────
  const firstWeekday  = new Date(viewYear, viewMonth, 1).getDay()
  const daysInMonth   = new Date(viewYear, viewMonth + 1, 0).getDate()
  const cells: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ]
  while (cells.length % 7 !== 0) cells.push(null)

  const isToday = (day: number) =>
    day === NOW.getDate() &&
    viewMonth === NOW.getMonth() &&
    viewYear  === NOW.getFullYear()

  // ── navigation ───────────────────────────────────────────────
  const prevMonth = useCallback(() => {
    if (viewMonth === 0) { setViewYear(y => y - 1); setViewMonth(11) }
    else                 { setViewMonth(m => m - 1) }
    setSelectedDay(1)
  }, [viewMonth])

  const nextMonth = useCallback(() => {
    if (viewMonth === 11) { setViewYear(y => y + 1); setViewMonth(0) }
    else                  { setViewMonth(m => m + 1) }
    setSelectedDay(1)
  }, [viewMonth])

  function goToday() {
    setViewYear(NOW.getFullYear())
    setViewMonth(NOW.getMonth())
    setSelectedDay(NOW.getDate())
  }

  // ── keyboard day navigation ─────────────────────────────────
  const gridRef = useRef<HTMLDivElement>(null)

  /** Move the selection by `delta` days, crossing month boundaries */
  const moveDay = useCallback((delta: number) => {
    const current = new Date(viewYear, viewMonth, selectedDay)
    const next    = new Date(current.getTime() + delta * 86_400_000)
    setViewYear(next.getFullYear())
    setViewMonth(next.getMonth())
    setSelectedDay(next.getDate())
  }, [viewYear, viewMonth, selectedDay])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      // Only fire when focus is inside the calendar grid or nowhere special
      const tag = (e.target as HTMLElement).tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return

      switch (e.key) {
        case 'ArrowRight':                      e.preventDefault(); moveDay(+1);  break
        case 'ArrowLeft':                       e.preventDefault(); moveDay(-1);  break
        case 'ArrowDown':                       e.preventDefault(); moveDay(+7);  break
        case 'ArrowUp':                         e.preventDefault(); moveDay(-7);  break
        case 'PageDown':                        e.preventDefault(); nextMonth();  break
        case 'PageUp':                          e.preventDefault(); prevMonth();  break
        case 'Home':                            e.preventDefault(); setSelectedDay(1); break
        case 'End':                             e.preventDefault(); setSelectedDay(daysInMonth); break
        default: break
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [moveDay, nextMonth, prevMonth, daysInMonth])


  const monthEvents = events.filter(e => {
    const d = new Date(e.starts_at)
    return d.getFullYear() === viewYear && d.getMonth() === viewMonth
  })

  const selectedEvents = monthEvents
    .filter(e => dayOf(e.starts_at) === selectedDay)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))

  // ── add event ────────────────────────────────────────────────
  async function addEvent(e: FormEvent) {
    e.preventDefault()
    const cleanTitle = title.trim()
    if (!cleanTitle) return
    await create.mutateAsync({
      title: cleanTitle,
      emoji,
      place: place.trim() || 'Campus',
      starts_at: localDateTime(viewYear, viewMonth, selectedDay, start),
      tone,
    })
    setTitle('')
    setEmoji('')
    setPlace('')
  }

  const monthLabel     = `${MONTH_NAMES[viewMonth]} ${viewYear}`
  const isCurrentMonth = viewMonth === NOW.getMonth() && viewYear === NOW.getFullYear()
  const holidays       = buildHolidays(viewYear)

  return (
    <div className="page">
      <PageHeader
        eyebrow="Planner"
        title="Calendar & schedule"
        description="Tap a day to review or add events. Stored on your LifeOS account."
      >
        <div className="kpi-row">
          <span className="kpi"><strong>{monthEvents.length}</strong> this month</span>
          <span className="kpi"><strong>{selectedEvents.length}</strong> on {MONTH_NAMES[viewMonth].slice(0, 3)} {selectedDay}</span>
        </div>
      </PageHeader>

      {error ? (
        <p className="form-error" role="alert">
          Could not load events. Is the LifeOS API running on port 8000?
        </p>
      ) : null}

      <div className="planner-grid">
        {/* ── Calendar ── */}
        <section className="card calendar-card">
          {/* Month navigation header */}
          <header className="calendar-nav">
            <button
              type="button"
              className="cal-nav-btn"
              aria-label="Previous month"
              onClick={prevMonth}
            >
              <ChevronLeft size={16} />
            </button>

            <div className="cal-nav-title">
              <CalendarDays size={15} aria-hidden="true" />
              <h2>{monthLabel}</h2>
            </div>

            <button
              type="button"
              className="cal-nav-btn"
              aria-label="Next month"
              onClick={nextMonth}
            >
              <ChevronRight size={16} />
            </button>

            {!isCurrentMonth && (
              <button
                type="button"
                className="cal-today-btn"
                onClick={goToday}
              >
                Today
              </button>
            )}
          </header>

          {/* Weekday labels */}
          <div className="calendar-weekdays" aria-hidden="true">
            {WEEKDAYS.map(d => <span key={d}>{d}</span>)}
          </div>

          {/* Day grid */}
          <div
            className="calendar-grid"
            ref={gridRef}
            role="grid"
            aria-label={`${monthLabel} calendar`}
          >
            {cells.map((day, idx) => {
              if (day === null) return (
                <span key={`e-${idx}`} className="calendar-day empty" aria-hidden="true" />
              )
              const count    = monthEvents.filter(e => dayOf(e.starts_at) === day).length
              const today    = isToday(day)
              const selected = selectedDay === day
              const holiday  = holidays.get(`${viewMonth}-${day}`)
              return (
                <button
                  key={day}
                  type="button"
                  role="gridcell"
                  aria-label={`${MONTH_NAMES[viewMonth]} ${day}${holiday ? ` — ${holiday.name}` : ''}${count ? `, ${count} event${count > 1 ? 's' : ''}` : ''}`}
                  aria-selected={selected}
                  className={[
                    'calendar-day',
                    selected ? 'selected' : '',
                    today    ? 'today'    : '',
                    holiday  ? 'holiday'  : '',
                  ].filter(Boolean).join(' ')}
                  style={{ animationDelay: dayDelay(day) }}
                  onClick={() => setSelectedDay(day)}
                >
                  {holiday
                    ? <span className="cal-holiday-emoji">{holiday.emoji}</span>
                    : <span className="cal-day-num">{day}</span>
                  }
                  {holiday && <span className="cal-day-num cal-day-num--small">{day}</span>}
                  {count ? <i>{count}</i> : null}
                </button>
              )
            })}
          </div>

          <p className="cal-key-hint">
            ← → day &nbsp;·&nbsp; ↑ ↓ week &nbsp;·&nbsp; PgUp PgDn month &nbsp;·&nbsp; Home End
          </p>
        </section>

        {/* ── Day detail ── */}
        <section className="card">
          <header className="card-head">
            <div>
              <h2>{MONTH_NAMES[viewMonth].slice(0, 3)} {selectedDay} timeline</h2>
              <p>{selectedEvents.length} scheduled</p>
            </div>
          </header>

          <div className="timeline">
            {holidays.get(`${viewMonth}-${selectedDay}`) && (
              <div className="holiday-banner">
                <span className="holiday-banner-emoji">
                  {holidays.get(`${viewMonth}-${selectedDay}`)!.emoji}
                </span>
                <div>
                  <strong>{holidays.get(`${viewMonth}-${selectedDay}`)!.name}</strong>
                  <span>Public holiday</span>
                </div>
              </div>
            )}
            {isLoading ? (
              <p className="empty">Loading events…</p>
            ) : selectedEvents.length === 0 ? (
              <p className="empty"><Clock3 size={16} /> No events yet. Add one below.</p>
            ) : (
              selectedEvents.map(event => (
                <div className="timeline-row" key={event.id}>
                  <time>{clockTime(event.starts_at)}</time>
                  <i className={`dot ${event.tone}`} />
                  <div className="timeline-copy">
                    <strong>{event.emoji ? `${event.emoji} ` : ''}{event.title}</strong>
                    <span>{event.place}</span>
                  </div>
                  <button
                    className="icon-ghost"
                    type="button"
                    aria-label={`Delete ${event.title}`}
                    onClick={() => remove.mutate(event.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))
            )}
          </div>

          <form className="stack-form" onSubmit={addEvent}>
            <input
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="Event title"
              aria-label="Event title"
              required
            />
            <input
              value={place}
              onChange={e => setPlace(e.target.value)}
              placeholder="Location"
              aria-label="Location"
            />

            {/* Emoji picker */}
            <div className="emoji-row" role="group" aria-label="Pick an emoji">
              <input
                className="emoji-input"
                value={emoji}
                onChange={e => setEmoji(e.target.value)}
                placeholder="Emoji (optional)"
                aria-label="Emoji"
                maxLength={8}
              />
              <div className="emoji-picks">
                {EMOJI_PICKS.map(e => (
                  <button
                    key={e}
                    type="button"
                    className={`emoji-pick${emoji === e ? ' active' : ''}`}
                    aria-label={e}
                    onClick={() => setEmoji(prev => prev === e ? '' : e)}
                  >
                    {e}
                  </button>
                ))}
              </div>
            </div>
            <div className="form-row">
              <input
                type="time"
                value={start}
                onChange={e => setStart(e.target.value)}
                aria-label="Start time"
              />
              <select
                value={tone}
                onChange={e => setTone(e.target.value as typeof tone)}
                aria-label="Color"
              >
                {TONES.map(opt => <option key={opt}>{opt}</option>)}
              </select>
              <button className="btn btn-primary" type="submit" disabled={create.isPending}>
                <Plus size={16} /> {create.isPending ? 'Adding…' : 'Add event'}
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  )
}
