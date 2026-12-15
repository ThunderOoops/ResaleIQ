import { useMemo, useRef, useState } from 'react'
import { ArrowRight, Check, ChevronDown, Copy, RotateCcw, ShieldCheck, TriangleAlert } from 'lucide-react'
import { request } from '../api.js'
import { ErrorState, Loading, PageTitle, formatNumber, prettyBrand } from '../components/ui.jsx'

const POPULAR = ['samsung', 'apple', 'xiaomi', 'oneplus', 'realme', 'vivo', 'oppo', 'motorola']
const RAM = [1, 2, 3, 4, 6, 8, 12]
const STORAGE = [16, 32, 64, 128, 256, 512]
const YEARS = Array.from({ length: 14 }, (_, index) => 2026 - index) // 2026 … 2013
// Midpoints of each bucket, in days (the model was trained on 91–1094 days).
const USAGE = [['Under 6 months', 135], ['6–12 months', 270], ['1–2 years', 540], ['2–3 years', 900]]
const OS_OPTIONS = ['android', 'ios', 'windows', 'others']

const empty = { device_brand: '', ram: '', internal_memory: '', release_year: '', days_used: '', os: '', four_g: '', five_g: '', screen_inches: '', rear_camera_mp: '', front_camera_mp: '', battery: '', weight: '' }

function Chips({ options, value, onChange, format = item => item, label }) {
  return <div className="chips" role="radiogroup" aria-label={label}>{options.map(option => {
    const optionValue = Array.isArray(option) ? option[1] : option
    const text = Array.isArray(option) ? option[0] : format(option)
    const active = String(value) === String(optionValue)
    return <button type="button" role="radio" aria-checked={active} key={String(optionValue)} className={`chip ${active ? 'active' : ''}`} onClick={() => onChange(active ? '' : optionValue)}>{text}</button>
  })}</div>
}

function DotMeter({ percentile, low, high }) {
  const total = 25
  const filled = Math.round((percentile / 100) * total)
  const lowIndex = Math.floor((low / 100) * total)
  const highIndex = Math.ceil((high / 100) * total)
  return <div className="dot-meter" role="img" aria-label={`Higher than ${Math.round(percentile)} percent of phones in the data`}>
    {Array.from({ length: total }, (_, index) => <i key={index} className={`${index < filled ? 'on' : ''} ${index >= lowIndex && index < highIndex ? 'band' : ''}`} />)}
  </div>
}

export function Estimator({ brands, modelError, modelLoading }) {
  const [values, setValues] = useState(empty)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [copied, setCopied] = useState(false)
  const resultRef = useRef(null)
  const set = key => value => setValues(current => ({ ...current, [key]: value }))
  const input = key => ({ id: key, value: values[key], onChange: event => set(key)(event.target.value) })
  const ready = values.device_brand && values.ram && values.internal_memory && values.release_year && values.days_used
  const otherBrands = useMemo(() => brands.filter(brand => !POPULAR.includes(brand)), [brands])
  const popular = POPULAR.filter(brand => brands.includes(brand))

  const submit = async event => {
    event.preventDefault()
    if (!ready || loading) return
    setError('')
    setLoading(true)
    const payload = { device_brand: values.device_brand, ram: Number(values.ram), internal_memory: Number(values.internal_memory), release_year: Number(values.release_year), days_used: Number(values.days_used) }
    if (values.os) payload.os = values.os
    if (values.four_g) payload.four_g = values.four_g
    if (values.five_g) payload.five_g = values.five_g
    if (values.screen_inches !== '') payload.screen_size = Math.round(Number(values.screen_inches) * 2.54 * 100) / 100 // model trains on cm
    for (const key of ['rear_camera_mp', 'front_camera_mp', 'battery', 'weight']) if (values[key] !== '') payload[key] = Number(values[key])
    try {
      setResult(await request('/predict', { method: 'POST', body: JSON.stringify(payload) }))
      setTimeout(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80)
    } catch (requestError) { setError(requestError.message) }
    finally { setLoading(false) }
  }

  const reset = () => { setValues(empty); setResult(null); setError('') }
  const shareText = result && `My ${prettyBrand(values.device_brand)} (${values.ram}GB RAM, ${values.internal_memory}GB) lands in the ${result.tier} tier on ResaleIQ — worth more than ${Math.round(result.percentile)}% of used phones in the data. ${window.location.origin}`
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ text: shareText })
      else { await navigator.clipboard.writeText(shareText); setCopied(true); setTimeout(() => setCopied(false), 1800) }
    } catch { /* user dismissed the share sheet */ }
  }

  return <>
    <PageTitle eyebrow="ESTIMATE" title="Check your phone." detail="Five quick questions. Everything else is optional and makes the result sharper." />
    {modelLoading && <Loading label="Getting the model ready…" />}
    {modelError && <ErrorState message={modelError} />}
    <div className="estimate-layout">
      <form className="panel estimate-form" onSubmit={submit}>
        <fieldset className="q"><legend><span>01</span>Brand</legend>
          <Chips label="Brand" options={popular} value={values.device_brand} onChange={set('device_brand')} format={prettyBrand} />
          <select aria-label="Other brands" value={otherBrands.includes(values.device_brand) ? values.device_brand : ''} onChange={event => set('device_brand')(event.target.value)}><option value="">More brands…</option>{otherBrands.map(brand => <option key={brand} value={brand}>{prettyBrand(brand)}</option>)}</select>
        </fieldset>
        <fieldset className="q"><legend><span>02</span>RAM</legend><Chips label="RAM" options={RAM} value={values.ram} onChange={set('ram')} format={item => `${item} GB`} /></fieldset>
        <fieldset className="q"><legend><span>03</span>Storage</legend><Chips label="Storage" options={STORAGE} value={values.internal_memory} onChange={set('internal_memory')} format={item => `${item} GB`} /></fieldset>
        <fieldset className="q"><legend><span>04</span>Release year</legend>
          <select aria-label="Release year" {...input('release_year')}><option value="">Pick a year</option>{YEARS.map(year => <option key={year} value={year}>{year}</option>)}</select>
        </fieldset>
        <fieldset className="q"><legend><span>05</span>How long have you used it?</legend><Chips label="Usage time" options={USAGE} value={values.days_used} onChange={set('days_used')} /></fieldset>

        <details className="advanced">
          <summary>More details <small>optional</small><ChevronDown size={16} /></summary>
          <div className="field-grid">
            <label className="field"><span>Operating system</span><select {...input('os')}><option value="">Not sure</option>{OS_OPTIONS.map(os => <option key={os} value={os}>{prettyBrand(os)}</option>)}</select></label>
            <label className="field"><span>4G</span><select {...input('four_g')}><option value="">Not sure</option><option value="yes">Yes</option><option value="no">No</option></select></label>
            <label className="field"><span>5G</span><select {...input('five_g')}><option value="">Not sure</option><option value="yes">Yes</option><option value="no">No</option></select></label>
            <label className="field"><span>Screen size</span><div className="suffix"><input {...input('screen_inches')} type="number" inputMode="decimal" step="0.1" min="2" max="14" placeholder="6.1" /><em>in</em></div></label>
            <label className="field"><span>Rear camera</span><div className="suffix"><input {...input('rear_camera_mp')} type="number" inputMode="decimal" min="0" max="300" placeholder="12" /><em>MP</em></div></label>
            <label className="field"><span>Front camera</span><div className="suffix"><input {...input('front_camera_mp')} type="number" inputMode="decimal" min="0" max="100" placeholder="8" /><em>MP</em></div></label>
            <label className="field"><span>Battery</span><div className="suffix"><input {...input('battery')} type="number" inputMode="numeric" min="0" max="100000" placeholder="4000" /><em>mAh</em></div></label>
            <label className="field"><span>Weight</span><div className="suffix"><input {...input('weight')} type="number" inputMode="numeric" min="0" max="5000" placeholder="180" /><em>g</em></div></label>
          </div>
        </details>

        {error && <ErrorState message={error} />}
        <div className="form-actions">
          <button className="primary-button submit-button" disabled={!ready || loading}>{loading ? 'Working it out…' : 'Get my estimate'}<ArrowRight size={16} /></button>
          {!ready && <small>Answer the five questions above to continue.</small>}
        </div>
      </form>

      <aside className="result-column" ref={resultRef}>
        <section className={`result-panel ${result ? 'has-result' : ''}`} aria-live="polite">
          <div className="eyebrow">YOUR RESULT</div>
          {result ? <>
            <div className="tier">{result.tier}</div>
            <p className="result-line">Worth more than <strong>{Math.round(result.percentile)}%</strong> of used phones in our data.</p>
            <DotMeter percentile={result.percentile} low={result.band_low_percentile} high={result.band_high_percentile} />
            <div className="meter-legend"><span><i className="on" /> your phone</span><span><i className="band" /> likely range ({Math.round(result.band_low_percentile)}–{Math.round(result.band_high_percentile)}%)</span></div>
            <div className="result-rule" />
            <div className="result-meta"><span>Raw model score</span><strong>{formatNumber(result.predicted_value, 3)}</strong></div>
            <div className="result-actions">
              <button type="button" className="ghost-button" onClick={share}>{copied ? <><Check size={15} />Copied</> : <><Copy size={15} />Share result</>}</button>
              <button type="button" className="ghost-button" onClick={reset}><RotateCcw size={15} />Start over</button>
            </div>
          </> : <><h2>Your result shows up here.</h2><p>A value tier, how you stack up against other phones, and a confidence range.</p><div className="result-ghost" aria-hidden="true">{Array.from({ length: 25 }, (_, index) => <i key={index} />)}</div></>}
        </section>
        {result?.warnings?.length > 0 && <section className="warning-panel"><TriangleAlert size={17} /><ul>{result.warnings.map(item => <li key={item}>{item}</li>)}</ul></section>}
        {result && <details className="panel limitation-panel"><summary><ShieldCheck size={16} />Read before you rely on this</summary><ul>{result.limitations.map(item => <li key={item}>{item}</li>)}</ul></details>}
      </aside>
    </div>
  </>
}
