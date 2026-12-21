import { useState } from 'react'
import { ThumbsDown, ThumbsUp } from 'lucide-react'
import { AI_ENABLED, sendFeedback } from '../lib/ai.js'

/** "Was this close?" Real answers help us check the estimates against what people actually see. */
export function Feedback({ phone, value, fromAI }) {
  const [rating, setRating] = useState('')
  const [actual, setActual] = useState('')
  const [state, setState] = useState('idle')
  if (!AI_ENABLED) return null
  const submit = async chosen => {
    setState('sending')
    try {
      await sendFeedback({ rating: chosen, phone, shown_value: value, from_ai: fromAI, actual_price: actual ? Number(actual) : null })
      setState('sent')
    } catch { setState('error') }
  }
  if (state === 'sent') return <p className="feedback-thanks">Thanks, that helps us improve the estimates.</p>
  return <div className="feedback">
    <span>Does this look right?</span>
    <button type="button" className={`chip ${rating === 'up' ? 'active' : ''}`} onClick={() => { setRating('up'); submit('up') }} aria-label="Looks right"><ThumbsUp size={14} />Close</button>
    <button type="button" className={`chip ${rating === 'down' ? 'active' : ''}`} onClick={() => setRating('down')} aria-label="Looks off"><ThumbsDown size={14} />Off</button>
    {rating === 'down' && <div className="feedback-form"><div className="suffix"><input type="number" inputMode="numeric" min="0" placeholder="Price you've seen or got (optional)" value={actual} onChange={event => setActual(event.target.value)} aria-label="Price you have seen or got in rupees" /><em>₹</em></div><button type="button" className="ghost-button" onClick={() => submit('down')} disabled={state === 'sending'}>Send</button></div>}
    {state === 'error' && <small className="hint">Couldn't send that. Try again later.</small>}
  </div>
}
