import { useState } from 'react'
import { Activity, ArrowRight, BarChart3, Database, Gauge, Layers3, Smartphone } from 'lucide-react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useRemote } from '../api.js'
import { ErrorState, Loading, Metric, Panel, formatNumber, prettyBrand, usePalette } from '../components/ui.jsx'

const steps = [
  ['01', 'Tell us the basics', 'Brand, RAM, storage, release year and how long you have used it. Takes about 20 seconds.'],
  ['02', 'Model does the maths', 'A random-forest model trained on 3,454 real used-phone listings scores your phone.'],
  ['03', 'Get an honest read', 'You get a value tier, where you land against other phones, and a confidence range.'],
]

export function Home({ openPage, modelInfo }) {
  const c = usePalette()
  const [refresh, setRefresh] = useState(0)
  const { data: summary, error: summaryError, loading } = useRemote('/analytics', refresh)
  const { data: brands } = useRemote('/analytics/brands?min_records=20', refresh)
  const { data: distribution } = useRemote('/analytics/distributions?bins=18', refresh)
  const bestBrands = (brands?.brands || []).slice(0, 7).map(item => ({ ...item, label: prettyBrand(item.device_brand) }))
  const r2 = modelInfo?.test_metrics?.r2
  return <>
    <section className="hero">
      <div className="eyebrow">RESALEIQ · USED PHONE VALUE</div>
      <h1>What's your old phone <em>really</em> worth?</h1>
      <p>Skip the guesswork before you sell, trade in or buy used. Enter a few specs and see where your phone lands against thousands of real listings.</p>
      <div className="hero-actions">
        <button className="primary-button" onClick={() => openPage('estimate')}>Check my phone <ArrowRight size={16} /></button>
        <button className="ghost-button" onClick={() => openPage('analytics')}>See the data</button>
      </div>
      <div className="hero-dots" aria-hidden="true">{Array.from({ length: 60 }, (_, index) => <i key={index} className={index % 7 === 3 || index % 11 === 5 ? 'on' : ''} />)}</div>
    </section>
    {summaryError && <ErrorState message={summaryError} />}
    <div className="metric-grid">
      <Metric label="Phones analysed" value={summary ? formatNumber(summary.total_records, 0) : '—'} note="Real used-phone listings" icon={Database} />
      <Metric label="Brands covered" value={summary ? formatNumber(summary.brand_count, 0) : '—'} note="From Apple to Micromax" icon={Smartphone} />
      <Metric label="Model accuracy (R²)" value={r2 ? r2.toFixed(2) : '—'} note="Measured on unseen phones" icon={Gauge} />
      <Metric label="Typical error" value={modelInfo?.test_metrics?.mae ? `±${modelInfo.test_metrics.mae.toFixed(2)}` : '—'} note="Model score units" icon={Activity} />
    </div>
    <h2 className="section-title">How it works</h2>
    <div className="steps">{steps.map(([number, title, text]) => <article key={number}><span>{number}</span><h3>{title}</h3><p>{text}</p></article>)}</div>
    <h2 className="section-title">What the data says</h2>
    <div className="chart-grid overview-charts">
      <Panel title="Brands that hold value" note="Highest average value score · brands with 20+ listings">
        {loading ? <Loading /> : <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><BarChart data={bestBrands} layout="vertical" margin={{ left: 8, right: 12, top: 5, bottom: 5 }}><CartesianGrid strokeDasharray="3 4" horizontal={false} /><XAxis type="number" tick={{ fontSize: 11 }} domain={[0, 'auto']} /><YAxis type="category" dataKey="label" width={80} tick={{ fontSize: 11 }} /><Tooltip formatter={value => [formatNumber(value, 3), 'Average value score']} /><Bar dataKey="average" fill={c.ink} radius={[0, 3, 3, 0]} barSize={16} /></BarChart></ResponsiveContainer></div>}
      </Panel>
      <Panel title="How listings are spread" note="Number of phones at each value score">
        {loading ? <Loading /> : <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><AreaChart data={distribution?.distribution || []} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}><CartesianGrid strokeDasharray="3 4" /><XAxis dataKey="lower" tickFormatter={value => formatNumber(value, 1)} tick={{ fontSize: 10 }} /><YAxis tick={{ fontSize: 10 }} /><Tooltip labelFormatter={value => `Score from ${formatNumber(value, 2)}`} /><Area type="monotone" dataKey="count" stroke={c.accent} fill={c.accentSoft} strokeWidth={2} /></AreaChart></ResponsiveContainer></div>}
      </Panel>
    </div>
    <section className="note-strip"><div className="strip-mark"><Smartphone size={20} /></div><div><span className="eyebrow">ABOUT THE NUMBERS</span><p>The dataset reports a relative value score, not rupees, so ResaleIQ shows tiers and percentiles instead of a made-up price. Use it to compare phones and sanity-check offers.</p></div><button className="text-button" onClick={() => openPage('about')}>Read how it works <ArrowRight size={16} /></button></section>
    <div className="quick-links"><button onClick={() => openPage('estimate')}><span><Gauge size={17} />Run an estimate</span><ArrowRight size={16} /></button><button onClick={() => openPage('analytics')}><span><BarChart3 size={17} />Explore the patterns</span><ArrowRight size={16} /></button><button onClick={() => openPage('model')}><span><Layers3 size={17} />Check the model</span><ArrowRight size={16} /></button></div>
    <button className="refresh-link" onClick={() => setRefresh(value => value + 1)}>Refresh data</button>
  </>
}
