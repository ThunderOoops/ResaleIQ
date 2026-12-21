import { useEffect, useState } from 'react'
import { ArrowRight, Gauge, GitCompare, ShieldCheck, TrendingDown } from 'lucide-react'
import { loadData, pct } from '../lib/data.js'
import { prettyBrand } from '../components/ui.jsx'

export function Home({ openPage }) {
  const [meta, setMeta] = useState(null)
  const [insights, setInsights] = useState(null)
  useEffect(() => { Promise.all([loadData('meta'), loadData('insights')]).then(([a, b]) => { setMeta(a); setInsights(b) }).catch(() => {}) }, [])
  const best = insights?.brands?.[0]
  const typical = meta ? Math.round((Math.exp(meta.retention_metrics.mae_log) - 1) * 100) : null
  const cards = [
    { icon: Gauge, title: 'Know your number', text: 'A rupee value and a realistic range for your phone, in seconds.', page: 'estimate', cta: 'Check my phone' },
    { icon: ShieldCheck, title: 'Check a deal', text: 'Paste the seller\'s price and see if it\'s fair, high, or too good to be true.', page: 'estimate', cta: 'Check a price' },
    { icon: GitCompare, title: 'Compare two phones', text: 'See which one keeps more of its price before you buy.', page: 'compare', cta: 'Compare' },
    { icon: TrendingDown, title: 'Sell now or wait?', text: 'See what your phone is worth in 6 months, a year, and more.', page: 'estimate', cta: 'See the curve' },
  ]
  return <>
    <section className="hero">
      <div className="eyebrow">RESALEIQ · USED PHONE VALUE IN ₹</div>
      <h1>What's your old phone <em>really</em> worth?</h1>
      <p>Pick your phone and get a rupee value you can check. An AI market read, grounded in real used-phone data and real launch prices.</p>
      <div className="hero-actions">
        <button className="primary-button" onClick={() => openPage('estimate')}>Check my phone <ArrowRight size={16} /></button>
        <button className="ghost-button" onClick={() => openPage('compare')}>Compare phones</button>
      </div>
      {meta && <div className="hero-facts">
        <div><strong>{meta.counts.used_listings.toLocaleString('en-IN')}</strong><span>real used listings</span></div>
        <div><strong>{meta.counts.catalog_phones}</strong><span>phones with ₹ launch prices</span></div>
        <div><strong>±{typical}%</strong><span>typical error on held-out listings</span></div>
        {best && <div><strong>{pct(best.retention)}</strong><span>kept by {prettyBrand(best.key)}, the best-holding brand</span></div>}
      </div>}
    </section>
    <h2 className="section-title">Four things you can do</h2>
    <div className="feature-grid">{cards.map(({ icon: Icon, title, text, page, cta }) => <article key={title}><span className="feature-icon"><Icon size={18} /></span><h3>{title}</h3><p>{text}</p><button className="text-button" onClick={() => openPage(page)}>{cta} <ArrowRight size={15} /></button></article>)}</div>
    <section className="note-strip"><div className="strip-mark"><ShieldCheck size={20} /></div><div><span className="eyebrow">WHY NOT JUST ASK A CHATBOT?</span><p>A chatbot starts from nothing. ResaleIQ gives the AI real launch prices and a model trained on thousands of real listings, checks the answer is realistic, shows similar listings as proof, and tells you how far off it can be.</p></div><button className="text-button" onClick={() => openPage('about')}>See how it works <ArrowRight size={16} /></button></section>
  </>
}
