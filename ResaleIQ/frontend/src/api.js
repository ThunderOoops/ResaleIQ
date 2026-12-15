import { useEffect, useState } from 'react'

// In production set VITE_API_URL (e.g. https://resaleiq-api.onrender.com) in Vercel.
const BASE = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')
export const API = `${BASE}/api`

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

function readableError(body, status) {
  const detail = body?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail) && detail.length) {
    // FastAPI validation errors: [{ loc: [...], msg: '...' }]
    return detail.map(item => `${String(item.loc?.slice(-1)[0] ?? 'input').replaceAll('_', ' ')}: ${item.msg}`).join(' · ')
  }
  return `Request failed (${status})`
}

/**
 * fetch wrapper. Free hosting tiers put the API to sleep, so a network failure
 * is retried a few times before we give up (the first request wakes the server).
 */
export async function request(path, options = {}, retries = 4) {
  let lastError
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = await fetch(`${API}${path}`, { headers: { 'Content-Type': 'application/json' }, ...options })
      const body = await response.json().catch(() => ({}))
      if (response.ok) return body
      // 5xx from a waking proxy is retried; real API errors (4xx) are not.
      if (response.status >= 502 && attempt < retries) { await sleep(4000); continue }
      throw new Error(readableError(body, response.status))
    } catch (error) {
      if (error instanceof TypeError && attempt < retries) { lastError = error; await sleep(4000); continue }
      if (error instanceof TypeError) throw new Error("Can't reach the ResaleIQ server right now. Please try again in a moment.")
      throw error
    }
  }
  throw lastError
}

export function useRemote(path, refresh = 0) {
  const [state, setState] = useState({ data: null, error: '', loading: true })
  useEffect(() => {
    let active = true
    setState(current => ({ ...current, loading: true, error: '' }))
    request(path)
      .then(data => active && setState({ data, error: '', loading: false }))
      .catch(error => active && setState({ data: null, error: error.message, loading: false }))
    return () => { active = false }
  }, [path, refresh])
  return state
}
