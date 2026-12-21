import { useMemo, useRef, useState } from 'react'
import { ArrowDown, Copy, Check, ChevronDown, RotateCcw, ShieldCheck, Sparkles, TriangleAlert } from 'lucide-react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useEngine } from '../hooks.js'
import { AI_ENABLED, useAiEstimate } from '../lib/ai.js'
import { Feedback } from '../components/Feedback.jsx'
import { estimate, depreciationCurve, formatINR, pct, predictLaunch, similarListings, specFromCatalog, verdict } from '../lib/data.js'
import { Chips, LAUNCH_YEARS, USAGE } from '../components/Chips.jsx'
import { PhonePicker } from '../components/PhonePicker.jsx'
import { ErrorState, Loading, PageTitle, prettyBrand, usePalette } from '../components/ui.jsx'

const RAM = [2, 3, 4, 6, 8, 12, 16]
const STORAGE = [32, 64, 128, 256, 512, 1024]
const emptyManual = { brand: '', ram: '', storage: '', os: 'android', g5: '', inches: '', battery: '', rear: '', front: '', launchPrice: '' }
const now = new Date().getFullYear()

export function Estimator() {
  const palette = usePalette()
  const { engine, error } = useEngine()
  const [mode, setMode] = useState('sell')
  const [source, setSource] = useState('list')
  const [phone, setPhone] = useState(null)
  const [manual, setManual] = useState(emptyManual)
  const [year, setYear] = useState('')
  const [days, setDays] = useState('')
  const [asking, setAsking] = useState('')
  const [copied, setCopied] = useState(false)
  const resultRef = useRef(null)
  const setField = key => value => setManual(current => ({ ...current, [key]: value }))
  const brands = useMemo(() => (engine ? [...new Set([...engine.catalog.map(item => item.brand), ...engine.meta.retention_brands.filter(brand => brand !== 'others')])].sort() : []), [engine])

  const spec = useMemo(() => {
    if (!engine) return null
    if (source === 'list') return phone ? specFromCatalog(phone, engine.meta) : null
    if (!manual.brand || !manual.ram || !manual.storage) return null
    const m = engine.meta.medians
    return { brand: manual.brand, ios: manual.os === 'ios', g5: manual.g5 === 'yes', screenCm: manual.inches ? Number(manual.inches) * 2.54 : m.screen_cm, rear: manual.rear ? Number(manual.rear) : m.rear_camera_mp, front: manual.front ? Number(manual.front) : m.front_camera_mp, storage: Number(manual.storage), ram: Number(manual.ram), battery: manual.battery ? Number(manual.battery) : m.battery }
  }, [engine, source, phone, manual])

  const ready = Boolean(spec && year && days)
  const age = year ? now - Number(year) : 0
  const result = useMemo(() => {
    if (!ready) return null
    const meta = engine.meta
    let launch
    if (source === 'list') launch = { price: phone.price, source: 'catalog' }
    else if (Number(manual.launchPrice) > 0) launch = { price: Number(manual.launchPrice), source: 'entered' }
    else launch = { price: predictLaunch(spec, engine.models, meta), source: 'predicted' }
    return { ...estimate({ spec, launch, age, days: Number(days), models: engine.models, meta }), similar: similarListings(engine.listings, spec, age) }
  }, [ready, engine, spec, source, phone, manual.launchPrice, age, days])

  // What we send to the AI: the phone, its launch price and the data model's own estimate (the AI treats that as one input).
  const aiPayload = useMemo(() => result && ({
    brand: spec.brand, model: source === 'list' ? phone.model : null, ram: spec.ram, storage: spec.storage, launch_price: Math.round(result.launch.price), launch_source: result.launch.source,
    launch_year: Number(year), usage_days: Math.round(result.days), is_ios: Boolean(spec.ios), g5: spec.g5 ?? null,
    baseline: { value: result.value, low: result.low, high: result.high, retention: Number(result.retention.toFixed(3)) },
  }), [result, spec, source, phone, year])
  const ai = useAiEstimate(aiPayload)
  // The AI value leads when it is available; otherwise the data model's estimate is shown, so the page always works.
  const view = useMemo(() => {
    if (!result) return null
    const fromAI = ai.status === 'done' && ai.data
    const numbers = fromAI ? { value: ai.data.value, low: ai.data.low, high: ai.data.high } : { value: result.value, low: result.low, high: result.high }
    const decay = fromAI && ai.data.next_year ? ai.data.next_year / ai.data.value : null
    return { ...result, ...numbers, fromAI: Boolean(fromAI), decay, retention: numbers.value / result.launch.price, curve: depreciationCurve({ ...numbers, meta: engine.meta, decay }) }
  }, [result, ai.status, ai.data, engine])

  const meta = engine?.meta
  const typicalError = meta ? Math.round((Math.exp(meta.retention_metrics.mae_log) - 1) * 100) : null
  const deal = view && mode === 'buy' && Number(asking) > 0 ? verdict(Number(asking), view) : null
  const shareText = view && `${phone?.model || `${prettyBrand(manual.brand)} ${manual.ram}GB/${manual.storage}GB`} (launched ${year}) is worth about ${formatINR(view.value)} used (range ${formatINR(view.low)} to ${formatINR(view.high)}) — checked on ResaleIQ ${window.location.origin}`
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ text: shareText })
      else { await navigator.clipboard.writeText(shareText); setCopied(true); setTimeout(() => setCopied(false), 1800) }
    } catch { /* share sheet dismissed */ }
  }
  const spread = result ? (view.high - view.low) / 2 / view.value : 0
  const markerLeft = deal && result ? Math.min(100, Math.max(0, ((Number(asking) - view.low * 0.6) / (view.high * 1.4 - view.low * 0.6)) * 100)) : 0
  const zoneLeft = result ? ((view.low - view.low * 0.6) / (view.high * 1.4 - view.low * 0.6)) * 100 : 0
  const zoneWidth = result ? ((view.high - view.low) / (view.high * 1.4 - view.low * 0.6)) * 100 : 0

  return <>
    <PageTitle eyebrow="ESTIMATE" title={mode === 'sell' ? 'What is your phone worth?' : 'Is that a fair price?'} detail="Pick your phone, say when it launched and how long you used it. The estimate updates as you go." />
    <div className="seg" role="tablist" aria-label="Mode"><button role="tab" aria-selected={mode === 'sell'} className={mode === 'sell' ? 'active' : ''} onClick={() => setMode('sell')}>I'm selling</button><button role="tab" aria-selected={mode === 'buy'} className={mode === 'buy' ? 'active' : ''} onClick={() => setMode('buy')}>I'm buying</button></div>
    {error && <ErrorState message={error} />}
    {!engine && !error && <Loading label="Loading the price data…" />}
    {engine && <div className="estimate-layout">
      <form className="panel estimate-form" onSubmit={event => { event.preventDefault(); resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}>
        <fieldset className="q"><legend><span>01</span>Which phone?</legend>
          <div className="seg small"><button type="button" className={source === 'list' ? 'active' : ''} onClick={() => setSource('list')}>Pick from list</button><button type="button" className={source === 'manual' ? 'active' : ''} onClick={() => setSource('manual')}>Enter specs</button></div>
          {source === 'list' ? <><PhonePicker catalog={engine.catalog} value={phone} onChange={setPhone} /><small className="hint">{engine.meta.counts.catalog_phones} phones with real ₹ launch prices. Can't find yours? Choose "Enter specs".</small></> : <div className="manual">
            <select aria-label="Brand" value={manual.brand} onChange={event => setField('brand')(event.target.value)}><option value="">Brand</option>{brands.map(brand => <option key={brand} value={brand}>{prettyBrand(brand)}</option>)}</select>
            <div><span className="mini">RAM</span><Chips label="RAM" options={RAM} value={manual.ram} onChange={setField('ram')} format={item => `${item} GB`} /></div>
            <div><span className="mini">Storage</span><Chips label="Storage" options={STORAGE} value={manual.storage} onChange={setField('storage')} format={item => (item >= 1024 ? '1 TB' : `${item} GB`)} /></div>
            <details className="advanced inline"><summary>More specs <small>optional, sharpens the launch price</small><ChevronDown size={16} /></summary>
              <div className="field-grid">
                <label className="field"><span>Operating system</span><select value={manual.os} onChange={event => setField('os')(event.target.value)}><option value="android">Android</option><option value="ios">iOS</option></select></label>
                <label className="field"><span>5G</span><select value={manual.g5} onChange={event => setField('g5')(event.target.value)}><option value="">Not sure</option><option value="yes">Yes</option><option value="no">No</option></select></label>
                <label className="field"><span>Screen</span><div className="suffix"><input type="number" inputMode="decimal" step="0.1" value={manual.inches} onChange={event => setField('inches')(event.target.value)} placeholder={(engine.meta.medians.screen_cm / 2.54).toFixed(1)} /><em>in</em></div></label>
                <label className="field"><span>Battery</span><div className="suffix"><input type="number" inputMode="numeric" value={manual.battery} onChange={event => setField('battery')(event.target.value)} placeholder={String(Math.round(engine.meta.medians.battery))} /><em>mAh</em></div></label>
                <label className="field"><span>Rear camera</span><div className="suffix"><input type="number" inputMode="decimal" value={manual.rear} onChange={event => setField('rear')(event.target.value)} placeholder={String(engine.meta.medians.rear_camera_mp)} /><em>MP</em></div></label>
                <label className="field"><span>Front camera</span><div className="suffix"><input type="number" inputMode="decimal" value={manual.front} onChange={event => setField('front')(event.target.value)} placeholder={String(engine.meta.medians.front_camera_mp)} /><em>MP</em></div></label>
                <label className="field wide"><span>Launch price, if you know it</span><div className="suffix"><input type="number" inputMode="numeric" value={manual.launchPrice} onChange={event => setField('launchPrice')(event.target.value)} placeholder="Leave blank to estimate" /><em>₹</em></div></label>
              </div></details>
          </div>}
        </fieldset>
        <fieldset className="q"><legend><span>02</span>When did it launch?</legend><select aria-label="Launch year" value={year} onChange={event => setYear(event.target.value)}><option value="">Pick a year</option>{LAUNCH_YEARS.map(item => <option key={item} value={item}>{item}</option>)}</select></fieldset>
        <fieldset className="q"><legend><span>03</span>How long have you used it?</legend><Chips label="Usage time" options={USAGE} value={days} onChange={setDays} /></fieldset>
        {mode === 'buy' && <fieldset className="q"><legend><span>04</span>Seller's asking price</legend><div className="suffix"><input type="number" inputMode="numeric" min="0" value={asking} onChange={event => setAsking(event.target.value)} placeholder="e.g. 18000" aria-label="Asking price in rupees" /><em>₹</em></div></fieldset>}
        <div className="form-actions"><button className="ghost-button mobile-only" disabled={!ready}>Show my result <ArrowDown size={16} /></button>{!ready && <small>Choose your phone, launch year and usage to see the estimate.</small>}</div>
      </form>

      <aside className="result-column" ref={resultRef}>
        <section className={`result-panel ${result ? 'has-result' : ''}`} aria-live="polite">
          <div className="eyebrow">{ai.status === 'loading' ? 'DATA ESTIMATE · AI CHECKING…' : view?.fromAI ? (mode === 'sell' ? 'AI MARKET ESTIMATE' : 'AI FAIR VALUE') : (mode === 'sell' ? 'EXPECTED RESALE VALUE' : 'FAIR VALUE')}</div>
          {view ? <>
            <div className="price">{formatINR(view.value)}</div>
            <p className="result-line">Most similar phones sell between <strong>{formatINR(view.low)}</strong> and <strong>{formatINR(view.high)}</strong>.</p>
            {ai.status === 'loading' && <p className="ai-status"><span className="loader" />{ai.slow ? 'Waking up the AI server. The first check can take up to a minute.' : 'Asking the AI for a market check…'}</p>}
            {ai.status === 'error' && <p className="ai-status warn">{ai.error} <button type="button" className="text-button" onClick={ai.retry}><RotateCcw size={13} />Try again</button></p>}
            {!AI_ENABLED && <p className="ai-status">AI check is off in this build, showing the data estimate.</p>}
            <div className="result-rule" />
            <div className="result-meta"><span>Launch price {result.launch.source === 'predicted' ? '(estimated)' : result.launch.source === 'entered' ? '(you entered)' : '(catalog)'}</span><strong>{formatINR(result.launch.price)}</strong></div>
            {view.fromAI && <div className="result-meta"><span>Data model alone says</span><strong>{formatINR(result.value)}</strong></div>}
            <div className="result-meta"><span>Share of launch price kept</span><strong>{pct(view.retention)}</strong></div>
            <div className="result-meta"><span>Phone age used</span><strong>{result.age} yr{result.age === 1 ? '' : 's'}</strong></div>
            {view.fromAI && <p className="fine-print">AI estimates use general knowledge of the Indian resale market, not live listings, and can lag recent price moves.</p>}
            <p className="fine-print">Data model learned from {meta.ranges.release_year[0]}–{meta.ranges.release_year[1]} used-phone listings and applied to today's launch prices. Today's market can differ, so treat it as a guide and compare with a live listing.</p>
            <div className="result-actions"><button type="button" className="ghost-button" onClick={share}>{copied ? <><Check size={15} />Copied</> : <><Copy size={15} />Share</>}</button></div>
            <Feedback phone={phone?.model || `${prettyBrand(manual.brand)} ${manual.ram}GB/${manual.storage}GB`} value={view.value} fromAI={view.fromAI} />
          </> : <><h2>Your estimate shows up here.</h2><p>A rupee value, a realistic range, and what happens if you wait.</p><div className="result-ghost" aria-hidden="true">{Array.from({ length: 25 }, (_, index) => <i key={index} />)}</div></>}
        </section>
        {deal && <section className={`verdict ${deal.key}`}><div className="verdict-head"><strong>{deal.title}</strong><span>{formatINR(Number(asking))}</span></div><p>{deal.text}</p>
          <div className="price-bar" role="img" aria-label="Asking price compared with the usual range"><i className="zone" style={{ left: `${zoneLeft}%`, width: `${zoneWidth}%` }} /><i className="marker" style={{ left: `${markerLeft}%` }} /></div>
          <div className="price-bar-labels"><span>cheaper</span><span>usual range</span><span>pricier</span></div></section>}
        {ai.data && view?.fromAI && (ai.data.summary || ai.data.factors?.length > 0 || ai.data.tip) && <section className="ai-panel"><div className="ai-head"><Sparkles size={15} /><strong>Market read</strong><span className={`conf ${ai.data.confidence}`}>{ai.data.confidence} confidence</span></div>{ai.data.summary && <p>{ai.data.summary}</p>}{ai.data.factors?.length > 0 && <ul>{ai.data.factors.map(item => <li key={item}>{item}</li>)}</ul>}{ai.data.tip && <p className="tip"><strong>Tip:</strong> {ai.data.tip}</p>}{ai.data.clamped && <small className="hint">The AI's first answer looked unrealistic, so it was adjusted to a sensible range.</small>}</section>}
        {result?.notes.length > 0 && <section className="warning-panel"><TriangleAlert size={17} /><ul>{result.notes.map(item => <li key={item}>{item}</li>)}</ul></section>}
        {view && <details className="panel limitation-panel"><summary><ShieldCheck size={16} />How this number is made</summary>
          <ul><li>{AI_ENABLED ? 'The AI sees the phone, its real launch price and the data model\'s estimate, and adds what it knows about the Indian resale market. Its answer is range-checked before you see it.' : ''}</li><li>Data model: launch price × the share of it that used phones keep. Launch prices come from {meta.counts.catalog_phones} real Indian listings in our catalog.</li>
            <li>The share kept is learned from {meta.counts.used_listings.toLocaleString('en-IN')} real used-phone listings: how much they sold for compared with their new price.</li>
            <li>In testing on phones it had not seen, the typical miss was about ±{typicalError}%. The range above is where 80% of test phones landed.</li>
            <li>Condition, battery health, box and bill change real offers. Use this as a starting point, then inspect the phone.</li></ul></details>}
      </aside>
    </div>}

    {view && <>
      <div className="chart-grid result-extras">
        <section className="panel"><div className="panel-heading"><div><h2>Sell now or wait?</h2><p>{`${view.decay ? 'The AI expects' : 'In the data, phones lose'} about ${Math.round((1 - (view.decay ?? meta.decay_per_year)) * 100)}% of their value a year. Waiting 12 months would cost about ${formatINR(view.curve[0].value - view.curve[2].value)}.`}</p></div></div>
          <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><AreaChart data={view.curve} margin={{ left: 0, right: 12, top: 8, bottom: 0 }}><CartesianGrid strokeDasharray="3 4" /><XAxis dataKey="label" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} tickFormatter={value => `₹${(value / 1000).toFixed(1)}k`} domain={[0, 'auto']} width={56} /><Tooltip formatter={value => [formatINR(value), 'Expected value']} /><Area type="monotone" dataKey="value" name="Expected" stroke={palette.accent} fill={palette.accentSoft} strokeWidth={2} /></AreaChart></ResponsiveContainer></div></section>
        <section className="panel"><div className="panel-heading"><div><h2>Real listings like yours</h2><p>From the dataset. Share of the new price each one kept.</p></div></div>
          <div className="similar">{result.similar.map((item, index) => <div key={index}><div><strong>{prettyBrand(item.brand)}</strong><small>{item.ram} GB RAM · {item.storage} GB · launched {item.year} · used {item.days} days</small></div><span>{pct(item.retention)}</span></div>)}</div>
          <small className="hint">The dataset has phones launched 2013 to 2020, so these show how similar phones aged, not today's prices.</small></section>
      </div>
    </>}
  </>
}
