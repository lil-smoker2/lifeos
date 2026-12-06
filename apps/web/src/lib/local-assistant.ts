import { api, type ApiSearchHit } from '../services/api'
import { formatCurrency, DEFAULT_CURRENCY } from '../lib/currencies'

export type LocalAssistantResponse = {
  text: string
  sources: string[]
}

/**
 * Local search-based assistant that answers questions using the user's
 * LifeOS project data — no external AI provider calls, so no free quota is consumed.
 */
export async function askLocalAssistant(question: string): Promise<LocalAssistantResponse> {
  const q = question.toLowerCase()
  const sources: string[] = []
  const parts: string[] = []

  // Fetch all available data in parallel
  let hits: ApiSearchHit[] = []
  let summary: any = null
  let budget: any = null

  await Promise.allSettled([
    api.search(question).then((r) => (hits = r)).catch(() => {}),
    api.summary().then((r) => (summary = r)).catch(() => {}),
    api.budget.get().then((r) => (budget = r)).catch(() => {}),
  ])

  const currency = budget?.currency ?? DEFAULT_CURRENCY

  // ---------- Tasks / due ----------
  if (q.includes('task') || q.includes('due') || q.includes('today') || q.includes('todo')) {
    const taskHits = hits.filter((h) => h.group === 'Tasks')
    if (taskHits.length > 0) {
      sources.push('Tasks')
      parts.push('Here are your tasks from LifeOS:')
      taskHits.forEach((h) => parts.push(`• ${h.title} — ${h.subtitle}`))
    } else {
      parts.push('No tasks found in your LifeOS data.')
    }
  }

  // ---------- Finance / money / budget ----------
  if (
    q.includes('money') ||
    q.includes('financ') ||
    q.includes('budget') ||
    q.includes('spend') ||
    q.includes('wallet') ||
    q.includes('balance')
  ) {
    sources.push('Finance')
    if (summary) {
      const byCurrency = summary.finance.by_currency
      const entries = Object.entries(byCurrency)
      if (entries.length > 0) {
        parts.push('Your finances:')
        entries.forEach(([cur, data]: [string, any]) => {
          parts.push(
            `• ${cur}: income ${formatCurrency(data.income, cur)}, expenses ${formatCurrency(data.expenses, cur)}, savings ${formatCurrency(data.savings, cur)}, balance ${formatCurrency(data.balance, cur)}`
          )
        })
      }
    }
    if (budget) {
      parts.push(
        `Wallet: ${formatCurrency(budget.wallet, currency)} | Food ${budget.distribution.food}% · Rent ${budget.distribution.rent}% · Savings ${budget.distribution.savings}%`
      )
      parts.push(
        `Essentials: ${formatCurrency(budget.essentials, currency)} · Left after essentials: ${formatCurrency(budget.discretionary, currency)}`
      )
    }
  }

  // ---------- Food / timetable / eat ----------
  if (q.includes('food') || q.includes('eat') || q.includes('meal') || q.includes('timetable')) {
    sources.push('Food timetable')
    if (budget?.timetable && budget.timetable.length > 0) {
      parts.push('Your weekly food timetable:')
      budget.timetable.forEach((entry: any) => {
        const status = entry.eaten ? '✓ eaten' : ''
        parts.push(`• ${entry.day}: ${entry.meal} — ${formatCurrency(entry.cost, currency)} ${status}`)
      })
      const total = budget.timetable.reduce((sum: number, e: any) => sum + e.cost, 0)
      parts.push(`Total: ${formatCurrency(total, currency)}`)
    } else {
      parts.push('No food timetable yet. Go to Budget → Weekly food timetable and generate one.')
    }
  }

  // ---------- Study / learning / courses ----------
  if (q.includes('study') || q.includes('learn') || q.includes('course')) {
    sources.push('Learning')
    if (summary) {
      const { learning } = summary
      parts.push(
        `Learning progress: ${learning.percent}% (${learning.lessons_done}/${learning.lessons_total} lessons done across ${learning.courses} courses)`
      )
    }
    const courseHits = hits.filter((h) => h.group === 'Pages' && h.title.toLowerCase().includes('learn'))
    if (courseHits.length > 0) {
      courseHits.forEach((h) => parts.push(`• ${h.title} — ${h.subtitle}`))
    }
  }

  // ---------- Goals ----------
  if (q.includes('goal') || q.includes('track')) {
    sources.push('Goals')
    if (summary) {
      parts.push(
        `Goals: ${summary.goals.count} goals, average progress ${summary.goals.average_percent}%`
      )
    }
    const goalHits = hits.filter((h) => h.group === 'Pages' && h.title.toLowerCase().includes('goal'))
    if (goalHits.length > 0) {
      goalHits.forEach((h) => parts.push(`• ${h.title} — ${h.subtitle}`))
    }
  }

  // ---------- Health ----------
  if (q.includes('health') || q.includes('step') || q.includes('sleep') || q.includes('water')) {
    sources.push('Health')
    if (summary) {
      const h = summary.health
      parts.push(
        `Today: ${h.steps.toLocaleString()} steps, ${Math.round(h.sleep / 60)}h sleep, ${Math.round(h.water / 1000)}L water. Diet is ${h.diet ? 'on plan' : 'off plan'}.`
      )
    }
  }

  // ---------- Notes ----------
  if (q.includes('note') || q.includes('knowledge')) {
    sources.push('Notes')
    const noteHits = hits.filter((h) => h.group === 'Notes')
    if (noteHits.length > 0) {
      parts.push('Your notes:')
      noteHits.forEach((h) => parts.push(`• ${h.title} — ${h.subtitle}`))
    } else {
      parts.push('No notes found.')
    }
  }

  // ---------- General fallback: show search results ----------
  if (parts.length === 0 && hits.length > 0) {
    sources.push('Search')
    parts.push("Here is what I found in your LifeOS data:")
    hits.slice(0, 8).forEach((h) => parts.push(`• ${h.title} — ${h.subtitle}`))
  }

  if (parts.length === 0) {
    parts.push(
      "I searched your LifeOS data but didn't find anything matching your question. Try asking about your tasks, finances, food timetable, study progress, goals, or health."
    )
  }

  const sourceLine =
    sources.length > 0 ? `\n\n—Searched: ${sources.join(', ')}—` : ''
  return { text: parts.join('\n') + sourceLine, sources }
}

/**
 * Streams the assistant response in chunks for a typewriter effect.
 * Yields { text: partial text so far, done: boolean }.
 */
export async function* streamLocalAssistant(question: string): AsyncGenerator<{ text: string; done: boolean }, void, unknown> {
  const { text } = await askLocalAssistant(question)
  const words = text.split(' ')

  // Reveal several words per tick for long answers so the typewriter effect
  // never adds more than about half a second, however much data is returned.
  const step = Math.max(1, Math.ceil(words.length / 32))

  for (let i = 0; i < words.length; i += step) {
    const accumulated = words.slice(0, i + step).join(' ')
    const done = i + step >= words.length
    yield { text: accumulated, done }
    if (!done) await new Promise((resolve) => setTimeout(resolve, 16))
  }
}