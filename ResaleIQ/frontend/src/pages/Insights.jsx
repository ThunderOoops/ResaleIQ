import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useEffect, useState } from 'react'
import { loadData, pct } from '../lib/data.js'
import { ErrorState, Loading, Metric, PageTitle, Panel, prettyBrand, usePalette } from '../components/ui.jsx'
import { Database, Gauge, Smartphone, TrendingDown } from 'lucide-react'

export function Insights() {
  const c = usePalette()
  const [state, setState] = useState({ insights: null, meta: null, error: '' })
  useEffect(() => {
    Promise.all([loadData('insights'), loadData('meta')]).then(([insights, meta]) => setState({ insights, meta, error: '' })).catch(error => setState({ insights: null, meta: null, error: error.message }))
  }, [])
  const { insights, meta, error } = state
  if (error) return <ErrorState message={error} />
  if (!insights) return <Loading label="Loading insights…" />
  const brands = insights.brands.map(item => ({ ...item, label: prettyBrand(item.key) }))
  const best = brands[0]
  const worst = brands[brands.length - 1]
  const tip = formatter => ({ formatter, contentStyle: { fontSize: 12 } })
  return <>
    <PageTitle eyebrow="INSIGHTS" title="What holds its value, and what doesn't." detail={`Every chart is computed from the ${meta.counts.used_listings.toLocaleString('en-IN')} used-phone listings in the dataset. "Kept" means the share of the new price a used phone sold for.`} />
    <div className="metric-grid">
      <Metric label="Median share kept" value={pct(meta.median_retention)} note="Of the new price" icon={TrendingDown} />
      <Metric label="Best-holding brand" value={best.label} note={`${pct(best.retention)} kept · ${best.n} listings`} icon={Smartphone} />
      <Metric label="Weakest brand" value={worst.label} note={`${pct(worst.retention)} kept · ${worst.n} listings`} icon={Gauge} />
      <Metric label="Listings analysed" value={meta.counts.used_listings.toLocaleString('en-IN')} note={`${meta.counts.used_brands} brands`} icon={Database} />
    </div>
    <div className="chart-grid">
      <Panel title="Brands that hold value" note="Average share of new price kept · brands with 20+ listings">
        <div className="chart-wrap" style={{ height: Math.max(330, brands.length * 22) }}><ResponsiveContainer width="100%" height="100%"><BarChart data={brands} layout="vertical" margin={{ left: 8, right: 16, top: 5, bottom: 5 }}><CartesianGrid strokeDasharray="3 4" horizontal={false} /><XAxis type="number" tickFormatter={pct} tick={{ fontSize: 11 }} domain={[0, 'auto']} /><YAxis type="category" dataKey="label" width={78} interval={0} tick={{ fontSize: 11 }} /><Tooltip {...tip(value => [pct(value), 'Kept'])} /><Bar dataKey="retention" radius={[0, 3, 3, 0]} barSize={13}>{brands.map((item, index) => <Cell key={item.key} fill={index === 0 ? c.accent : c.ink} />)}</Bar></BarChart></ResponsiveContainer></div>
      </Panel>
      <Panel title="Value fades with age" note="Share of new price kept by years since launch">
        <div className="chart-wrap tall"><ResponsiveContainer width="100%" height="100%"><LineChart data={insights.age} margin={{ left: 0, right: 16, top: 10, bottom: 0 }}><CartesianGrid strokeDasharray="3 4" /><XAxis dataKey="key" tick={{ fontSize: 11 }} tickFormatter={value => `${value}y`} /><YAxis tickFormatter={pct} tick={{ fontSize: 11 }} domain={[0, 'auto']} width={42} /><Tooltip {...tip(value => [pct(value), 'Kept'])} labelFormatter={value => `${value} year${value === 1 ? '' : 's'} after launch`} /><Line type="monotone" dataKey="retention" stroke={c.accent} strokeWidth={2.5} dot={{ r: 3, fill: c.accent }} /></LineChart></ResponsiveContainer></div>
      </Panel>
      <Panel title="Does heavy use matter?" note="Share kept by how long the phone was used">
        <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><BarChart data={insights.usage} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}><CartesianGrid strokeDasharray="3 4" vertical={false} /><XAxis dataKey="key" tick={{ fontSize: 10 }} /><YAxis tickFormatter={pct} tick={{ fontSize: 11 }} domain={[0, 'auto']} width={42} /><Tooltip {...tip(value => [pct(value), 'Kept'])} /><Bar dataKey="retention" fill={c.ink} radius={[3, 3, 0, 0]} barSize={34} /></BarChart></ResponsiveContainer></div>
      </Panel>
      <Panel title="Does more storage keep more value?" note="Share kept by storage size">
        <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><BarChart data={insights.storage} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}><CartesianGrid strokeDasharray="3 4" vertical={false} /><XAxis dataKey="key" tick={{ fontSize: 11 }} tickFormatter={value => `${value} GB`} /><YAxis tickFormatter={pct} tick={{ fontSize: 11 }} domain={[0, 'auto']} width={42} /><Tooltip {...tip(value => [pct(value), 'Kept'])} /><Bar dataKey="retention" fill={c.accent} radius={[3, 3, 0, 0]} barSize={30} /></BarChart></ResponsiveContainer></div>
      </Panel>
    </div>
    <p className="hint center">Averages hide a lot of spread: two identical phones can sell 30 to 40% apart. That is why ResaleIQ shows a range, not one number.</p>
  </>
}
