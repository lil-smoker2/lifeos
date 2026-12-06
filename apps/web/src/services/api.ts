export type AuthUser = {
  id: string
  name: string
  role: string
}

export type AuthResponse = {
  access_token: string
  token_type: string
  user: AuthUser
}

export type RegistrationResponse = AuthResponse & {
  recovery_codes: string[]
}

const TOKEN_KEY = 'lifeos.token'

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else localStorage.removeItem(TOKEN_KEY)
}

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

const API_BASE = (typeof window !== 'undefined' && (window as any).electronAPI)
  ? 'http://localhost:8000'
  : ''

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken()
  const headers = new Headers(init.headers)
  if (!(init.body instanceof FormData)) headers.set('Content-Type', 'application/json')
  if (token) headers.set('Authorization', `Bearer ${token}`)

  let response: Response
  try {
    response = await fetch(`${API_BASE}/api${path}`, { ...init, headers })
  } catch (error) {
    if (init.signal?.aborted || (error instanceof Error && error.name === 'AbortError')) {
      throw error
    }
    throw new ApiError(0, 'Cannot reach the LifeOS API. Is it running on port 8000?')
  }

  if (!response.ok) {
    let detail = `Request failed (${response.status})`
    try {
      const body = (await response.json()) as { detail?: string | { msg?: string }[] }
      if (typeof body.detail === 'string') detail = body.detail
      else if (Array.isArray(body.detail) && body.detail[0]?.msg) detail = body.detail[0].msg
    } catch {
      // Keep the status-based message when the body is not JSON.
    }
    throw new ApiError(response.status, detail)
  }

  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

async function streamRequest(
  path: string,
  body: unknown,
  signal: AbortSignal,
  onDelta: (delta: string) => void,
): Promise<{ created_at: string }> {
  const headers = new Headers({ 'Content-Type': 'application/json' })
  const token = getToken()
  if (token) headers.set('Authorization', `Bearer ${token}`)

  let response: Response
  try {
    response = await fetch(`${API_BASE}/api${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal,
    })
  } catch (error) {
    if (signal.aborted || (error instanceof Error && error.name === 'AbortError')) throw error
    throw new ApiError(0, 'Cannot reach the LifeOS API. Is it running on port 8000?')
  }

  if (!response.ok) {
    let detail = `Request failed (${response.status})`
    try {
      const error = (await response.json()) as { detail?: string }
      if (error.detail) detail = error.detail
    } catch {
      // Keep the status-based message when the body is not JSON.
    }
    throw new ApiError(response.status, detail)
  }

  if (!response.body) throw new ApiError(502, 'The assistant stream is unavailable.')

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let createdAt: string | null = null

  const handleLine = (line: string) => {
    if (!line.trim()) return
    let event: { delta?: string; done?: boolean; created_at?: string; error?: string }
    try {
      event = JSON.parse(line) as typeof event
    } catch {
      throw new ApiError(502, 'The assistant returned an invalid stream response.')
    }
    if (event.error) throw new ApiError(502, event.error)
    if (event.delta) onDelta(event.delta)
    if (event.done && event.created_at) createdAt = event.created_at
  }

  try {
    while (true) {
      const { value, done } = await reader.read()
      buffer += decoder.decode(value, { stream: !done })
      let newline = buffer.indexOf('\n')
      while (newline >= 0) {
        handleLine(buffer.slice(0, newline))
        buffer = buffer.slice(newline + 1)
        newline = buffer.indexOf('\n')
      }
      if (done) break
    }
    if (buffer.trim()) handleLine(buffer)
  } finally {
    reader.releaseLock()
  }

  if (!createdAt) throw new ApiError(502, 'The assistant stream ended before completing.')
  return { created_at: createdAt }
}

export const api = {
  health: () => request<{ status: string }>('/health'),
  login: (name: string, password: string) =>
    request<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ name, password }),
    }),
  register: (name: string, password: string) =>
    request<RegistrationResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, password }),
    }),
  resetPassword: (name: string, recoveryCode: string, newPassword: string) =>
    request<void>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ name, recovery_code: recoveryCode, new_password: newPassword }),
    }),
  me: () => request<AuthUser>('/auth/me'),
  tasks: {
    list: () => request<ApiTask[]>('/tasks'),
    create: (input: NewTask) =>
      request<ApiTask>('/tasks', { method: 'POST', body: JSON.stringify(input) }),
    update: (id: string, changes: Partial<NewTask & { done: boolean }>) =>
      request<ApiTask>(`/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(changes) }),
    remove: (id: string) => request<void>(`/tasks/${id}`, { method: 'DELETE' }),
  },
  events: {
    list: () => request<ApiEvent[]>('/events'),
    create: (input: NewEvent) =>
      request<ApiEvent>('/events', { method: 'POST', body: JSON.stringify(input) }),
    update: (id: string, changes: Partial<NewEvent>) =>
      request<ApiEvent>(`/events/${id}`, { method: 'PATCH', body: JSON.stringify(changes) }),
    remove: (id: string) => request<void>(`/events/${id}`, { method: 'DELETE' }),
  },
  transactions: {
    list: () => request<ApiTxn[]>('/transactions'),
    create: (input: NewTxn) =>
      request<ApiTxn>('/transactions', { method: 'POST', body: JSON.stringify(input) }),
    remove: (id: string) => request<void>(`/transactions/${id}`, { method: 'DELETE' }),
  },
  studyTimetable: {
    list: () => request<ApiStudyEntry[]>('/study-timetable'),
    create: (entry: NewStudyEntry) =>
      request<ApiStudyEntry>('/study-timetable', { method: 'POST', body: JSON.stringify(entry) }),
    markStudied: (id: string) =>
      request<ApiStudyEntry>(`/study-timetable/${id}/studied`, { method: 'POST' }),
    remove: (id: string) => request<void>(`/study-timetable/${id}`, { method: 'DELETE' }),
  },
  courses: {
    list: () => request<ApiCourse[]>('/courses'),
    create: (name: string, total: number = 10) => request<ApiCourse>('/courses', { method: 'POST', body: JSON.stringify({ name, total }) }),
    remove: (id: string) => request<void>(`/courses/${id}`, { method: 'DELETE' }),
    update: (id: string, changes: { done: number }) =>
      request<ApiCourse>(`/courses/${id}`, { method: 'PATCH', body: JSON.stringify(changes) }),
  },
  goals: {
    list: () => request<ApiGoal[]>('/goals'),
    create: (input: NewGoal) =>
      request<ApiGoal>('/goals', { method: 'POST', body: JSON.stringify(input) }),
    update: (id: string, changes: Partial<NewGoal & { current: number }>) =>
      request<ApiGoal>(`/goals/${id}`, { method: 'PATCH', body: JSON.stringify(changes) }),
    remove: (id: string) => request<void>(`/goals/${id}`, { method: 'DELETE' }),
  },
  healthlog: {
    get: () => request<ApiHealth>('/health-log'),
    update: (input: ApiHealth) =>
      request<ApiHealth>('/health-log', { method: 'PUT', body: JSON.stringify(input) }),
  },
  summary: () => request<ApiSummary>('/summary'),
  alerts: {
    list: () => request<ApiAlert[]>('/alerts'),
    update: (id: string, read: boolean) =>
      request<ApiAlert>(`/alerts/${id}`, { method: 'PATCH', body: JSON.stringify({ read }) }),
    readAll: () => request<void>('/alerts/read-all', { method: 'POST' }),
    remove: (id: string) => request<void>(`/alerts/${id}`, { method: 'DELETE' }),
  },
  search: (query: string) =>
    request<ApiSearchHit[]>(`/search?q=${encodeURIComponent(query)}`),
  assistant: {
    history: () =>
      request<{ messages: ApiAssistantMessage[] }>('/assistant/history'),
    ask: (prompt: string, currency = 'USD', mode: 'normal' | 'agentic' = 'agentic', signal?: AbortSignal) =>
      request<{ answer: string }>('/assistant', {
        method: 'POST',
        body: JSON.stringify({ prompt, currency, mode }),
        signal,
      }),
    stream: (
      prompt: string,
      currency: string,
      signal: AbortSignal,
      onDelta: (delta: string) => void,
      mode: 'normal' | 'agentic' = 'agentic',
    ) => streamRequest('/assistant/stream', { prompt, currency, mode }, signal, onDelta),
  },
  automation: {
    rules: () => request<ApiRule[]>('/automation/rules'),
    createRule: (input: NewRule) =>
      request<ApiRule>('/automation/rules', { method: 'POST', body: JSON.stringify(input) }),
    updateRule: (id: string, changes: Partial<NewRule>) =>
      request<ApiRule>(`/automation/rules/${id}`, { method: 'PATCH', body: JSON.stringify(changes) }),
    removeRule: (id: string) => request<void>(`/automation/rules/${id}`, { method: 'DELETE' }),
    runRule: (id: string) =>
      request<ApiActivity>(`/automation/rules/${id}/run`, { method: 'POST' }),
    activity: () => request<ApiActivity[]>('/automation/activity'),
  },
  budget: {
    get: () => request<ApiBudgetSnapshot>('/budget'),
    adjustWallet: (input: WalletActionInput) =>
      request<ApiWalletResult>('/budget/wallet', { method: 'POST', body: JSON.stringify(input) }),
    setCurrency: (currency: string) =>
      request<ApiBudgetOut>('/budget/currency', { method: 'POST', body: JSON.stringify({ currency }) }),
    setDistribution: (input: DistributionInput) =>
      request<Record<string, number>>('/budget/distribution', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    addItem: (input: { name: string; price: number }) =>
      request<ApiBudgetItemOut>('/budget/items', { method: 'POST', body: JSON.stringify(input) }),
    removeItem: (id: string) => request<void>(`/budget/items/${id}`, { method: 'DELETE' }),
    savedItems: (kind?: SavedItemKind) =>
      request<ApiSavedItemOut[]>(`/budget/saved-items${kind ? `?kind=${kind}` : ''}`),
    addSavedItem: (input: NewSavedItem) =>
      request<ApiSavedItemOut>('/budget/saved-items', { method: 'POST', body: JSON.stringify(input) }),
    updateSavedItem: (id: string, changes: SavedItemChanges) =>
      request<ApiSavedItemOut>(`/budget/saved-items/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(changes),
      }),
    removeSavedItem: (id: string) => request<void>(`/budget/saved-items/${id}`, { method: 'DELETE' }),
    regenerateTimetable: () =>
      request<AIGenerateResponse>('/budget/timetable/regenerate', { method: 'POST' }),
    aiGenerateTimetable: () =>
      request<AIGenerateResponse>('/budget/timetable/ai-generate', { method: 'POST' }),
    eatTimetableEntry: (id: string) =>
      request<ApiFoodTimetableOut>(`/budget/timetable/${id}/eat`, { method: 'POST' }),
  },
}

export type ApiTask = {
  id: string
  title: string
  category: string
  priority: 'High' | 'Medium' | 'Low'
  due: string
  done: boolean
}

export type NewTask = {
  title: string
  category: string
  priority: 'High' | 'Medium' | 'Low'
  due: string
}

export type ApiEvent = {
  id: string
  title: string
  emoji: string
  place: string
  starts_at: string
  ends_at: string | null
  tone: 'blue' | 'violet' | 'orange' | 'green'
}

export type NewEvent = {
  title: string
  emoji: string
  place: string
  starts_at: string
  tone: 'blue' | 'violet' | 'orange' | 'green'
}

export type TxnCategory = 'food' | 'rent' | 'transport' | 'bills' | 'other'

export type ApiTxn = {
  id: string
  label: string
  amount: number
  currency: string
  type: string
  category: TxnCategory | ''
  date: string
}

export type NewTxn = {
  label: string
  amount: number
  currency: string
  type: 'income' | 'expense' | 'savings'
  category?: TxnCategory
  date?: string
}

export type ApiCourse = {
  id: string
  name: string
  done: number
  total: number
  tone: string
}

export type ApiStudyEntry = {
  id: string
  day_of_week: number
  day: string
  time: string
  subject: string
  course_id: string | null
  studied: boolean
}

export type NewStudyEntry = {
  day_of_week: number
  time: string
  subject: string
  course_id?: string | null
}

export type ApiGoal = {
  id: string
  title: string
  current: number
  target: number
  unit: string
  tone: string
}

export type NewGoal = {
  title: string
  target: number
  unit: string
  tone: 'indigo' | 'green' | 'orange'
}

export type ApiHealth = {
  steps: number
  sleep: number
  water: number
  diet: boolean
}

export type ApiSummary = {
  finance: { by_currency: Record<string, { income: number; expenses: number; savings: number; balance: number; count: number }> }
  learning: { courses: number; lessons_done: number; lessons_total: number; percent: number }
  goals: { count: number; average_percent: number }
  health: ApiHealth
}

export type ApiBudgetOut = {
  id: string
  wallet: number
  currency: string
  food_pct: number
  rent_pct: number
  transport_pct: number
  bills_pct: number
  other_pct: number
  savings_pct: number
  updated_at: string
}

export type DistributionInput = {
  food_pct: number
  rent_pct: number
  transport_pct: number
  bills_pct: number
  other_pct: number
  savings_pct: number
}

export type WalletActionInput = {
  action: 'add' | 'set' | 'clear'
  amount?: number
  label?: string
}

export type ApiWalletResult = {
  wallet: number
  adjustment: number
}

export type ApiEnvelope = {
  key: TxnCategory
  label: string
  pct: number
  allocated: number
  spent: number
  left: number
  transactions: number
}

export type ApiBudgetItemOut = {
  id: string
  name: string
  price: number
  affordable: boolean
}

export type SavedItemKind = 'food' | 'clothes'
export type MealSlot = 'breakfast' | 'lunch' | 'supper' | 'any'

export type ApiSavedItemOut = {
  id: string
  name: string
  price: number
  unit: string
  quantity_per_week: number
  weekly_cost: number
  kind: SavedItemKind
  meal_slot: MealSlot
}

export type NewSavedItem = {
  name: string
  price: number
  unit: string
  quantity_per_week: number
  kind: SavedItemKind
  meal_slot: MealSlot
}

export type SavedItemChanges = Partial<Pick<NewSavedItem, 'name' | 'price' | 'unit' | 'quantity_per_week' | 'meal_slot'>>

export type ApiFoodTimetableOut = {
  id: string
  day_of_week: number
  day: string
  meal_type: string
  meal: string
  cost: number
  eaten: boolean
}

export type AIGenerateResponse = {
  timetable: ApiFoodTimetableOut[]
  recommended_wallet: number
}

export type BudgetDistribution = {
  food: number
  rent: number
  transport: number
  bills: number
  other: number
  savings: number
  unallocated: number
}

export type ApiBudgetSnapshot = {
  wallet: number
  currency: string
  distribution: BudgetDistribution
  income: number
  expenses: number
  saved: number
  essentials: number
  discretionary: number
  food_required: number
  food_shortfall: number
  envelopes: ApiEnvelope[]
  uncategorized_spent: number
  savings_reserve: number
  savings_recorded: number
  items: ApiBudgetItemOut[]
  timetable: ApiFoodTimetableOut[]
}

export type ApiNote = {
  id: string
  title: string
  emoji: string
  class_name: string
  type: string
  body: string
  reviewed: boolean
}

export type NewNote = {
  title: string
  emoji: string
  class_name: string
  type: string
  body?: string
}

export type ApiDocument = {
  id: string
  name: string
  kind: string
  size_bytes: number
  tag: string
  uploaded_at: string
}

export type ApiAlert = {
  id: string
  title: string
  detail: string
  kind: 'task' | 'finance' | 'note' | 'system'
  read: boolean
  time: string
}

export type ApiSearchHit = {
  type: string
  id: string
  title: string
  subtitle: string
  group: 'Pages' | 'Tasks' | 'Events' | 'Notes' | 'Files'
  to: string
}

export type ApiAssistantMessage = {
  id: number
  role: 'user' | 'assistant'
  text: string
  created_at: string
}

export type ApiRule = {
  id: string
  trigger: string
  trigger_kind: string | null
  action: string
  active: boolean
  runs: number
}

export type NewRule = {
  trigger: string
  trigger_kind: 'task_completed' | 'expense_added' | 'study_session'
  action: string
  active?: boolean
}

export type ApiActivity = {
  id: string
  title: string
  time: string
}
