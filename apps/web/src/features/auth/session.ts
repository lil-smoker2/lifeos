import { getToken, setToken } from '../../services/api'

/** Revoke the current session on the API. Local logout remains immediate on network failure. */
export async function revokeCurrentSession(): Promise<void> {
  const token = getToken()
  if (!token) return
  const apiBase = (typeof window !== 'undefined' && (window as any).electronAPI)
    ? 'http://localhost:8000'
    : (import.meta.env.VITE_API_BASE_URL ?? '')
  try {
    await fetch(`${apiBase}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    })
  } catch {
    // The local session is still cleared; the token expires naturally if offline.
  } finally {
    setToken(null)
  }
}
