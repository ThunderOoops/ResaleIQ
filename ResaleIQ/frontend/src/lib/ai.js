import { useEffect, useRef, useState } from 'react'

// The AI check runs on our server (the Cerebras key never reaches the browser).
const BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')
export const AI_ENABLED = Boolean(BASE)
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

/** Free hosting sleeps when idle: wake it as soon as the site opens so the first real check is fast. */
export function warmServer() {
  if (AI_ENABLED) fetch(`${BASE}/api/health`).catch(() => {})
}

function readable(body, status) {
  if (status === 429) return 'Lots of people are checking prices right now. Showing the data estimate.'
  if (typeof body?.detail === 'string') return body.detail
  return `AI check failed (${status})`
}

async function postJson(path, payload, signal, retries = 3) {
  let failure
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = await fetch(`${BASE}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal })
      const body = await response.json().catch(() => ({}))
      if (response.ok) return body
      // A waking server answers 502/503/504 for a moment: wait and retry. Real errors are not retried.
      if ([502, 504].includes(response.status) && attempt < retries) { await sleep(4000); continue }
      throw new Error(readable(body, response.status))
    } catch (error) {
      if (error.name === 'AbortError') throw error
      if (error instanceof TypeError && attempt < retries) { failure = error; await sleep(4000); continue }
      if (error instanceof TypeError) throw new Error("Couldn't reach the AI server. Showing the data estimate.")
      throw error
    }
  }
  throw failure
}

export const askAI = (payload, signal) => postJson('/api/ai-estimate', payload, signal)
export const sendFeedback = payload => postJson('/api/feedback', payload, undefined, 1)

/** Runs the AI check whenever the inputs change (after a short pause), and tells the UI when the server is slow to wake. */
export function useAiEstimate(payload) {
  const [state, setState] = useState({ status: 'idle', data: null, error: '', slow: false })
  const [retry, setRetry] = useState(0)
  const key = payload && AI_ENABLED ? JSON.stringify(payload) : ''
  const latest = useRef(key)
  latest.current = key
  useEffect(() => {
    if (!key) { setState({ status: 'idle', data: null, error: '', slow: false }); return undefined }
    const controller = new AbortController()
    setState({ status: 'loading', data: null, error: '', slow: false })
    const slow = setTimeout(() => setState(current => (current.status === 'loading' ? { ...current, slow: true } : current)), 4500)
    const timer = setTimeout(async () => {
      try {
        const data = await askAI(JSON.parse(key), controller.signal)
        if (latest.current === key) setState({ status: 'done', data, error: '', slow: false })
      } catch (error) {
        if (error.name !== 'AbortError' && latest.current === key) setState({ status: 'error', data: null, error: error.message, slow: false })
      }
    }, 450)
    return () => { clearTimeout(timer); clearTimeout(slow); controller.abort() }
  }, [key, retry])
  return { ...state, retry: () => setRetry(count => count + 1) }
}
