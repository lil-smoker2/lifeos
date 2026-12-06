import { useState, type FormEvent } from 'react'
import { GraduationCap, Minus, Plus, Trash2 } from 'lucide-react'
import { DonutRing } from '../components/DonutRing'
import { PageHeader } from '../components/PageHeader'
import { useCourses } from '../features/learning/useCourses'
import { useStudyTimetable } from '../features/learning/useStudyTimetable'
import { learningPercent } from '../lib/seed'

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const TODAY_INDEX = (new Date().getDay() + 6) % 7

export function LearningPage() {
  const { courses, update, create, remove } = useCourses()
  const {
    entries,
    error: timetableError,
    create: createSession,
    markStudied,
    remove: removeSession,
  } = useStudyTimetable()
  const [name, setName] = useState('')
  const [total, setTotal] = useState('10')
  const [day, setDay] = useState(TODAY_INDEX)
  const [time, setTime] = useState('09:00')
  const [subject, setSubject] = useState('')
  const [courseId, setCourseId] = useState('')
  const overall = learningPercent(courses)

  const orderedSessions = [...entries].sort(
    (a, b) => a.day_of_week - b.day_of_week || a.time.localeCompare(b.time),
  )
  const studiedCount = entries.filter(entry => entry.studied).length

  function addSession(event: FormEvent) {
    event.preventDefault()
    const clean = subject.trim()
    if (!clean || !time) return
    createSession.mutate({
      day_of_week: day,
      time,
      subject: clean,
      course_id: courseId || undefined,
    })
    setSubject('')
  }

  function addSubject(event: FormEvent) {
    event.preventDefault()
    const clean = name.trim()
    const t = Number(total)
    if (!clean || !Number.isFinite(t) || t <= 0) return
    create.mutate({ name: clean, total: t })
    setName('')
    setTotal('10')
  }
  const totalDone = courses.reduce((sum, course) => sum + course.done, 0)
  const totalLessons = courses.reduce((sum, course) => sum + course.total, 0)

  function adjust(course: { id: string; done: number; total: number }, delta: number) {
    update.mutate({ id: course.id, done: Math.min(course.total, Math.max(0, course.done + delta)) })
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow="Study & learning"
        title="Keep the streak alive"
        description="Track lessons per course. Progress updates the dashboard donut instantly."
      >
        <div className="kpi-row">
          <span className="kpi"><strong>{overall}%</strong> overall</span>
          <span className="kpi"><strong>{totalDone}/{totalLessons}</strong> lessons</span>
          <span className="kpi"><strong>{entries.length}</strong> sessions</span>
        </div>
      </PageHeader>

      <form onSubmit={addSubject} style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
        <input value={name} onChange={e => setName(e.target.value)} placeholder="New subject" />
        <input value={total} onChange={e => setTotal(e.target.value)} type="number" min="1" style={{ width: '80px' }} />
        <button className="btn btn-primary" type="submit">Add subject</button>
      </form>

      <section className="card split-card">
        <DonutRing percent={overall} color="var(--green)" label={`${courses.length} active courses`} size={148} />
        <div className="course-list">
          {courses.map(course => {
            const percent = Math.round((course.done / course.total) * 100)
            return (
              <div className="course-row" key={course.id}>
                <div className="course-copy">
                  <strong>{course.name}</strong>
                  <span>{course.done} of {course.total} lessons · {percent}%</span>
                </div>
                <div className={`track ${course.tone}`}><i style={{ width: `${percent}%` }} /></div>
                <div className="stepper">
                  <button type="button" aria-label={`Remove a ${course.name} lesson`} onClick={() => adjust(course, -1)}><Minus size={14} /></button>
                  <button type="button" aria-label={`Complete a ${course.name} lesson`} onClick={() => adjust(course, 1)}><Plus size={14} /></button>
                </div>
                <button type="button" aria-label={`Delete ${course.name}`} onClick={() => remove.mutate(course.id)} style={{ padding: '2px', width: '24px', height: '24px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}><Trash2 size={12} /></button>
              </div>
            )
          })}
        </div>
      </section>

      <section className="info-grid">
        <article className="card mini">
          <span className="mini-icon grad-blue"><GraduationCap size={18} /></span>
          <div><strong>Focus suggestion</strong><p>Finish the next COSC lesson before the 14:00 project meeting.</p></div>
        </article>
        <article className="card mini">
          <span className="mini-icon grad-orange"><GraduationCap size={18} /></span>
          <div><strong>Weekly goal</strong><p>18h 20m studied. 1h 40m left to hit this week's target.</p></div>
        </article>
      </section>

      <section className="card" style={{ marginTop: '16px' }}>
        <header className="card-head">
          <div>
            <h2>Study timetable</h2>
            <p>{entries.length} sessions · {studiedCount} studied</p>
          </div>
        </header>

        <form className="inline-form" onSubmit={addSession}>
          <select value={day} onChange={event => setDay(Number(event.target.value))} aria-label="Day">
            {DAYS.map((label, index) => (
              <option key={label} value={index}>{label}</option>
            ))}
          </select>
          <input
            type="time"
            value={time}
            onChange={event => setTime(event.target.value)}
            aria-label="Start time"
            required
          />
          <input
            value={subject}
            onChange={event => setSubject(event.target.value)}
            placeholder="Subject"
            aria-label="Session subject"
            style={{ flex: 1, minWidth: '180px' }}
            required
          />
          <select value={courseId} onChange={event => setCourseId(event.target.value)} aria-label="Course">
            <option value="">No course</option>
            {courses.map(course => (
              <option key={course.id} value={course.id}>{course.name}</option>
            ))}
          </select>
          <button className="btn btn-primary" type="submit" disabled={createSession.isPending}>
            <Plus size={16} /> Add session
          </button>
        </form>

        {timetableError ? (
          <p className="empty">Could not load the study timetable.</p>
        ) : orderedSessions.length === 0 ? (
          <p className="empty">No sessions yet. Add a day, time and subject above.</p>
        ) : (
          <div className="notion-wrap">
            <table className="notion-table">
              <thead>
                <tr>
                  <th scope="col">Day</th>
                  <th scope="col">Time</th>
                  <th scope="col">Subject</th>
                  <th scope="col">Course</th>
                  <th scope="col" aria-label="Status" />
                </tr>
              </thead>
              <tbody>
                {orderedSessions.map(entry => {
                  const course = courses.find(item => item.id === entry.course_id)
                  return (
                    <tr key={entry.id}>
                      <td>{entry.day}</td>
                      <td>{entry.time}</td>
                      <td>{entry.subject}</td>
                      <td>{course?.name ?? '—'}</td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px' }}>
                          <button
                            className={`check ${entry.studied ? 'checked' : ''}`}
                            type="button"
                            aria-label={entry.studied ? `${entry.subject} studied` : `Mark ${entry.subject} studied`}
                            aria-pressed={entry.studied}
                            disabled={entry.studied}
                            onClick={() => markStudied.mutate(entry.id)}
                          />
                          <button
                            className="icon-ghost"
                            type="button"
                            aria-label={`Remove ${entry.subject}`}
                            onClick={() => removeSession.mutate(entry.id)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
