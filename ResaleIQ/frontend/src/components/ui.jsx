import { createContext, useContext } from 'react'
import { CircleHelp } from 'lucide-react'
export { formatINR } from '../lib/data.js'

export const ThemeContext = createContext('light')

const palettes = {
  light: { ink: '#0B0B0C', accent: '#FF4A1C', accentSoft: '#FFD9CE', gray: '#8C8A84', gray2: '#BDBAB2' },
  dark: { ink: '#F2F1EE', accent: '#FF5A2E', accentSoft: '#5A2415', gray: '#8E8C86', gray2: '#5C5A55' },
}

/** Chart colours per theme (Recharts needs real colour values, not CSS vars). */
export function usePalette() {
  const theme = useContext(ThemeContext)
  const base = palettes[theme] || palettes.light
  return { ...base, series: [base.ink, base.accent, base.gray, base.gray2, base.accentSoft] }
}

export function formatNumber(value, digits = 2) {
  return Number.isFinite(Number(value)) ? Number(value).toLocaleString(undefined, { maximumFractionDigits: digits }) : '—'
}

export function PageTitle({ eyebrow, title, detail, action }) {
  return <div className="page-title"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1>{detail && <p>{detail}</p>}</div>{action}</div>
}

export function Metric({ label, value, note, icon: Icon }) {
  return <article className="metric"><div className="metric-top"><span>{label}</span><Icon size={16} strokeWidth={1.6} /></div><strong>{value}</strong><small>{note}</small></article>
}

export function Panel({ title, note, children, className = '' }) {
  return <section className={`panel ${className}`}><div className="panel-heading"><div><h2>{title}</h2>{note && <p>{note}</p>}</div></div>{children}</section>
}

export function Loading({ label = 'Loading…' }) {
  return <div className="loading" role="status"><span className="loader" />{label}</div>
}

export function ErrorState({ message }) {
  return <div className="error-state" role="alert"><CircleHelp size={18} /><span>{message}</span></div>
}

export const prettyBrand = brand => {
  const special = { lg: 'LG', htc: 'HTC', zte: 'ZTE', oneplus: 'OnePlus', blackberry: 'BlackBerry', ios: 'iOS', others: 'Other' }
  const key = String(brand).toLowerCase()
  return special[key] || key.charAt(0).toUpperCase() + key.slice(1)
}

export const labels = {
  device_brand: 'Brand', os: 'OS', screen_size: 'Screen (cm)', '4g': '4G', '5g': '5G',
  rear_camera_mp: 'Rear cam (MP)', front_camera_mp: 'Front cam (MP)', internal_memory: 'Storage (GB)',
  ram: 'RAM (GB)', battery: 'Battery (mAh)', weight: 'Weight (g)', release_year: 'Year',
  days_used: 'Days used', normalized_used_price: 'Value score', normalized_new_price: 'New-phone score',
}
