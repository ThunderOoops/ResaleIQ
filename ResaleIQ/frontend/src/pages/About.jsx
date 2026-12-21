import { useEffect, useState } from 'react'
import { Smartphone } from 'lucide-react'
import { loadData } from '../lib/data.js'
import { ErrorState, Loading, PageTitle, Panel } from '../components/ui.jsx'

const off = value => Math.round((Math.exp(value) - 1) * 100)

export function About() {
  const [meta, setMeta] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => { loadData('meta').then(setMeta).catch(item => setError(item.message)) }, [])
  if (error) return <ErrorState message={error} />
  if (!meta) return <Loading />
  const ret = meta.retention_metrics
  const launch = meta.launch_metrics
  return <>
    <PageTitle eyebrow="ABOUT" title="How ResaleIQ works, and where it's weak." detail="A careful estimate, not a promise. Here is exactly what is behind the number." />
    <section className="about-lead"><div className="about-symbol"><Smartphone size={30} /></div><div><span className="eyebrow">B.TECH · YEAR 2 · FOUNDATION OF DATA SCIENCE</span><h2>Built on real listings, not guesses.</h2><p>{meta.counts.used_listings.toLocaleString('en-IN')} used-phone listings show how much of their new price phones actually keep. {meta.counts.catalog_phones} phones with real ₹ launch prices anchor that to rupees. The data model runs in your browser, so a first estimate is instant.</p></div></section>
    <div className="about-grid">
      <Panel title="Why not just ask an AI chatbot?" note="Fair question">
        <ul className="ethics-list">
          <li><strong>Grounded in data.</strong> A plain chatbot writes a plausible number from memory. Here the AI is given the real ₹ launch price and a statistical model trained on {meta.counts.used_listings.toLocaleString('en-IN')} real listings, then its answer is range-checked, and similar listings are shown as evidence.</li>
          <li><strong>Honest about error.</strong> You get a range and a tested accuracy, not false precision.</li>
          <li><strong>Same answer every time.</strong> Ask a chatbot twice and you may get two prices. This is deterministic and reproducible.</li>
          <li><strong>Built for the decision.</strong> Sell-or-wait curve, fair-deal check and side-by-side comparison, in seconds.</li>
        </ul>
      </Panel>
      <Panel title="The method" note="Two steps, both learned from the project datasets">
        <p className="prose"><strong>Step 1, the data model.</strong>  The share kept is predicted from brand, RAM, storage, battery, cameras, 5G, phone age and months of use, using a {ret.model.toLowerCase()} trained on the used-phone data. The launch price is the real ₹ price of the phone you pick from the catalog; for phones not in the catalog it is predicted from specs by a {launch.model.toLowerCase()} (about ±{off(launch.mae_log)}% typical error).</p>
        <p className="prose top-gap"><strong>Step 2, the AI market check.</strong> A large language model (running on Cerebras) receives the phone, its launch price and the data model's estimate. It adds what it knows about the Indian resale market, such as brand strength and newer successor models, and returns a value, a range and a short market read. We reject answers that are unrealistic. If the AI is slow or down, you still get the data estimate.</p>
        <p className="prose top-gap"><strong>Limits of the AI step.</strong> It does not browse live listings, so it cannot see today's exact prices and can lag recent moves. Treat it as an informed second opinion.</p>
        <div className="tag-row"><span>Python</span><span>scikit-learn</span><span>React</span><span>Recharts</span></div>
      </Panel>
      <Panel title="Measured accuracy" note={ret.validation}>
        <div className="result-meta"><span>Typical error on unseen phones</span><strong>±{off(ret.mae_log)}%</strong></div>
        <div className="result-meta"><span>Error of a flat guess (same share for every phone)</span><strong>±{off(ret.baseline_mae_log)}%</strong></div>
        <div className="result-meta"><span>Range shown covers</span><strong>80% of test phones</strong></div>
        <p className="prose top-gap">Used-phone prices are noisy. Condition, seller and timing move offers a lot, so the model improves on a flat guess without pretending to be exact.</p>
      </Panel>
      <Panel title="Assumptions you should know about" note="No hidden steps">
        <ul className="ethics-list">
          <li><strong>Log prices.</strong> The used-phone dataset gives "normalized" prices with no currency. We treat them as natural-log prices, so the ratio of used to new price is a share of launch price. This fits the data: every listing is cheaper than its new price, and the gap grows with age. It is an assumption, not something the file documents.</li>
          <li><strong>Old data.</strong> Listings cover phones launched {meta.ranges.release_year[0]} to {meta.ranges.release_year[1]}. We learn how value fades with age, then apply that to today's phones using their real launch price. Newer phones may age differently.</li>
          <li><strong>Reference year.</strong> Age is measured against {meta.reference_year}, the year after the newest phones in the data.</li>
          <li><strong>Not an appraisal.</strong> Condition, battery health and accessories change real offers. Inspect the phone before you pay.</li>
        </ul>
      </Panel>
      <Panel title="Data and ethics" note="Transparency is part of the project"><ul className="ethics-list">
        <li><strong>Sources.</strong> Only the two datasets in this project are used: the used-phone table and the smartphone catalog with ₹ prices. Their upstream ownership and licence are not stated in the files, so check attribution before wider distribution.</li>
        <li><strong>Privacy.</strong> The phone details you enter are sent to our server and the AI provider to produce the market read. No account or personal details are collected. If you leave feedback, it is stored with the phone and price, not with who you are.</li>
        <li><strong>Bias.</strong> Brand mix is uneven, so brand comparisons show listing counts.</li></ul></Panel>
    </div>
  </>
}
