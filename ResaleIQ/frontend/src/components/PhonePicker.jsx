import { useEffect, useMemo, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import { formatINR, prettyBrand } from './ui.jsx'

/** Searchable list of the catalog phones (real INR launch prices). */
export function PhonePicker({ catalog, value, onChange, label = 'Your phone', placeholder = 'Search e.g. iPhone 15, Galaxy S24, Nord' }) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const box = useRef(null)
  useEffect(() => {
    const close = event => { if (box.current && !box.current.contains(event.target)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])
  const matches = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    if (!words.length) return catalog.slice().sort((a, b) => b.price - a.price).slice(0, 8)
    return catalog.filter(item => words.every(word => `${item.brand} ${item.model}`.toLowerCase().includes(word))).slice(0, 8)
  }, [catalog, query])

  if (value) return <div className="picked"><div><strong>{value.model}</strong><small>{prettyBrand(value.brand)} · {value.ram} GB RAM · {value.storage} GB · launch {formatINR(value.price)}</small></div><button type="button" className="icon-button" aria-label="Choose a different phone" onClick={() => { onChange(null); setQuery('') }}><X size={16} /></button></div>
  return <div className="picker" ref={box}>
    <div className="picker-input"><Search size={16} /><input aria-label={label} value={query} placeholder={placeholder} onFocus={() => setOpen(true)} onChange={event => { setQuery(event.target.value); setOpen(true) }} /></div>
    {open && <ul className="picker-list" role="listbox">{matches.length ? matches.map(item => <li key={`${item.brand}-${item.model}-${item.price}`}><button type="button" role="option" onClick={() => { onChange(item); setOpen(false) }}><span>{item.model}</span><em>{formatINR(item.price)}</em></button></li>) : <li className="picker-empty">No match. Try fewer words, or enter the specs yourself.</li>}</ul>}
  </div>
}
