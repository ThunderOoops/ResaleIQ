import { useMemo, useState } from 'react'
import { Sparkles, Trophy } from 'lucide-react'
import { useEngine } from '../hooks.js'
import { useAiEstimate } from '../lib/ai.js'
import { estimate, formatINR, pct, specFromCatalog } from '../lib/data.js'
import { Chips, LAUNCH_YEARS, USAGE } from '../components/Chips.jsx'
import { PhonePicker } from '../components/PhonePicker.jsx'
import { ErrorState, Loading, PageTitle, prettyBrand } from '../components/ui.jsx'

const now = new Date().getFullYear()

/** Data-model estimate for one catalog phone, then the AI check on top of it (falls back to the data estimate). */
function useOne(engine, phone, year, days) {
  const base = useMemo(() => {
    if (!engine || !phone || !year || !days) return null
    const spec = specFromCatalog(phone, engine.meta)
    return { spec, ...estimate({ spec, launch: { price: phone.price, source: 'catalog' }, age: now - Number(year), days: Number(days), models: engine.models, meta: engine.meta }) }
  }, [engine, phone, year, days])
  const payload = useMemo(() => base && ({
    brand: base.spec.brand, model: phone.model, ram: base.spec.ram, storage: base.spec.storage, launch_price: phone.price, launch_source: 'catalog', launch_year: Number(year),
    usage_days: Math.round(base.days), is_ios: Boolean(base.spec.ios), g5: base.spec.g5 ?? null, baseline: { value: base.value, low: base.low, high: base.high, retention: Number(base.retention.toFixed(3)) },
  }), [base, phone, year])
  const ai = useAiEstimate(payload)
  if (!base) return null
  const fromAI = ai.status === 'done' && ai.data
  const numbers = fromAI ? ai.data : base
  return { value: numbers.value, low: numbers.low, high: numbers.high, retention: numbers.value / phone.price, fromAI: Boolean(fromAI), loading: ai.status === 'loading', phone }
}

export function Compare() {
  const { engine, error } = useEngine(false)
  const [first, setFirst] = useState(null)
  const [second, setSecond] = useState(null)
  const [yearA, setYearA] = useState('')
  const [yearB, setYearB] = useState('')
  const [days, setDays] = useState('')
  const a = useOne(engine, first, yearA, days)
  const b = useOne(engine, second, yearB, days)
  const results = a && b ? [a, b] : null
  const lead = results ? (results[0].retention === results[1].retention ? -1 : results[0].retention > results[1].retention ? 0 : 1) : -1
  const anyAI = results?.some(item => item.fromAI)
  const checking = results?.some(item => item.loading)

  return <>
    <PageTitle eyebrow="COMPARE" title="Which phone holds its value?" detail="Put two phones side by side. The one that keeps more of its price is the safer buy." />
    {error && <ErrorState message={error} />}
    {!engine && !error && <Loading label="Loading phones…" />}
    {engine && <>
      <div className="compare-pickers">
        {[[first, setFirst, yearA, setYearA, 'Phone A'], [second, setSecond, yearB, setYearB, 'Phone B']].map(([phone, setPhone, year, setYear, label]) => <section className="panel" key={label}>
          <div className="eyebrow">{label}</div>
          <PhonePicker catalog={engine.catalog} value={phone} onChange={setPhone} label={label} placeholder="Search a phone" />
          <label className="field top-gap"><span>Launch year</span><select value={year} onChange={event => setYear(event.target.value)}><option value="">Pick a year</option>{LAUNCH_YEARS.map(item => <option key={item} value={item}>{item}</option>)}</select></label>
        </section>)}
      </div>
      <section className="panel"><div className="panel-heading"><div><h2>How long would you keep it?</h2><p>Used for both phones.</p></div></div><Chips label="Usage time" options={USAGE} value={days} onChange={setDays} /></section>
      {results && <section className="compare-table panel" aria-live="polite">
        <div className="compare-row head"><span />{results.map((item, index) => <div key={item.phone.model}>{lead === index && <span className="winner"><Trophy size={13} />Holds value better</span>}<strong>{item.phone.model}</strong><small>{prettyBrand(item.phone.brand)}</small></div>)}</div>
        {[['Launch price', item => formatINR(item.phone.price)], ['Expected resale value', item => formatINR(item.value)], ['Likely range', item => `${formatINR(item.low)} – ${formatINR(item.high)}`], ['Share of price kept', item => pct(item.retention)], ['You lose', item => formatINR(item.phone.price - item.value)]].map(([name, show]) => <div className="compare-row" key={name}><span>{name}</span>{results.map((item, index) => <div key={index}><strong>{show(item)}</strong></div>)}</div>)}
        <p className="fine-print">{checking ? 'Asking the AI for a market check…' : anyAI ? <><Sparkles size={12} /> Values include an AI market check (general knowledge of the Indian resale market, not live listings).</> : 'Values come from the data model: launch price × the share used phones keep, learned from real listings.'}</p>
      </section>}
      {!results && <p className="hint center">Pick two phones, their launch years and how long you'd use them.</p>}
    </>}
  </>
}
