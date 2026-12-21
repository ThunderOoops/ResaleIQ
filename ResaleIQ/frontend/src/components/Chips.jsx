export function Chips({ options, value, onChange, format = item => item, label }) {
  return <div className="chips" role="radiogroup" aria-label={label}>{options.map(option => {
    const optionValue = Array.isArray(option) ? option[1] : option
    const text = Array.isArray(option) ? option[0] : format(option)
    const active = String(value) === String(optionValue)
    return <button type="button" role="radio" aria-checked={active} key={String(optionValue)} className={`chip ${active ? 'active' : ''}`} onClick={() => onChange(active ? '' : optionValue)}>{text}</button>
  })}</div>
}

// Midpoints of each bucket in days (the used-phone data covers 91 to 1,094 days of use).
export const USAGE = [['Under 6 months', 135], ['6–12 months', 270], ['1–2 years', 540], ['2–3 years', 900]]
export const LAUNCH_YEARS = Array.from({ length: 14 }, (_, index) => new Date().getFullYear() - index)
