import { Fragment, useState } from 'react'
import { Activity, BarChart3, Check, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Cpu, Database, Gauge, Search, ShieldCheck, Smartphone, ArrowRight } from 'lucide-react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts'
import { useRemote } from '../api.js'
import { ErrorState, Loading, Metric, PageTitle, Panel, formatNumber, usePalette } from '../components/ui.jsx'

function CorrelationHeatmap({ data }) {
  if (!data?.features?.length) return <Loading />
  const features = data.features
  const headers = features.map(feature => <span className="heatmap-heading" key={feature} title={feature}>{feature.replaceAll('_', ' ')}</span>)
  const rows = features.map((row, rowIndex) => <Fragment key={row}>
    <span className="heatmap-heading row-heading">{row.replaceAll('_', ' ')}</span>
    {features.map((column, columnIndex) => {
      const value = data.values[rowIndex][columnIndex]
      const strength = Math.min(0.58, 0.1 + Math.abs(value) * 0.48)
      const background = value >= 0 ? `rgba(255, 74, 28, ${strength})` : `rgba(110, 120, 140, ${strength})`
      return <span className="heatmap-cell" key={`${row}-${column}`} style={{ backgroundColor: background }} title={`${row} by ${column}: ${formatNumber(value, 3)}`}>{formatNumber(value, 2)}</span>
    })}
  </Fragment>)
  return <div className="heatmap-scroll"><div className="heatmap-grid" style={{ gridTemplateColumns: `repeat(${features.length + 1}, minmax(42px, 1fr))` }}><span className="heatmap-corner" />{headers}{rows}</div></div>
}

export function Analytics() {
  const c = usePalette()
  const [filters, setFilters] = useState({ brand: '', min_price: '', max_price: '', min_ram: '', max_ram: '', min_storage: '', max_storage: '' })
  const [applied, setApplied] = useState({})
  const [refresh, setRefresh] = useState(0)
  const params = new URLSearchParams(Object.entries(applied).filter(([, value]) => value !== ''))
  const suffix = params.toString() ? `?${params}` : ''
  const { data: summary, loading, error } = useRemote(`/analytics${suffix}`, refresh)
  const { data: brands } = useRemote('/analytics/brands?min_records=1', refresh)
  const { data: distribution } = useRemote('/analytics/distributions?bins=20', refresh)
  const { data: correlation } = useRemote('/analytics/correlation', refresh)
  const { data: modelInfo } = useRemote('/model-info', refresh)
  const datasetParams = new URLSearchParams({ limit: '500' })
  for (const key of ['brand', 'min_price', 'max_price', 'min_ram', 'max_ram', 'min_storage', 'max_storage']) if (applied[key]) datasetParams.set(key, applied[key])
  const { data: rows } = useRemote(`/dataset?${datasetParams}`, refresh)
  const top = (brands?.brands || []).filter(item => !applied.brand || item.device_brand === applied.brand).slice(0, 12)
  const modelComparison = (modelInfo?.model_comparison || []).map(item => ({
    ...item,
    chart_name: item.model.replace(' (days used baseline)', ' baseline').replace(' Regression', '').replace(' Regressor', ''),
  })).sort((left, right) => left.validation_rmse - right.validation_rmse)
  const submit = event => { event.preventDefault(); setApplied({ ...filters }); setRefresh(value => value + 1) }
  return <>
    <PageTitle eyebrow="ANALYTICS / DESCRIPTIVE" title="Patterns in the observed data." detail="Filter and compare real records from the cleaned used-device dataset." />
    <form className="filter-bar" onSubmit={submit}>
      <label><span>Brand</span><select value={filters.brand} onChange={event => setFilters({ ...filters, brand: event.target.value })}><option value="">All brands</option>{(brands?.brands || []).map(item => <option key={item.device_brand} value={item.device_brand}>{item.device_brand}</option>)}</select></label>
      <label><span>Min target</span><input type="number" step="0.01" value={filters.min_price} onChange={event => setFilters({ ...filters, min_price: event.target.value })} placeholder="Any" /></label>
      <label><span>Max target</span><input type="number" step="0.01" value={filters.max_price} onChange={event => setFilters({ ...filters, max_price: event.target.value })} placeholder="Any" /></label>
      <label><span>Min RAM</span><input type="number" step="0.1" value={filters.min_ram} onChange={event => setFilters({ ...filters, min_ram: event.target.value })} placeholder="Any" /></label>
      <label><span>Max RAM</span><input type="number" step="0.1" value={filters.max_ram} onChange={event => setFilters({ ...filters, max_ram: event.target.value })} placeholder="Any" /></label>
      <label><span>Min storage</span><input type="number" step="1" value={filters.min_storage} onChange={event => setFilters({ ...filters, min_storage: event.target.value })} placeholder="Any" /></label>
      <label><span>Max storage</span><input type="number" step="1" value={filters.max_storage} onChange={event => setFilters({ ...filters, max_storage: event.target.value })} placeholder="Any" /></label>
      <button className="primary-button filter-submit" type="submit">Apply filters <ChevronDown size={15} /></button>
    </form>
    {error && <ErrorState message={error} />}
    <div className="metric-grid compact-grid"><Metric label="Matching records" value={summary ? formatNumber(summary.total_records, 0) : '—'} note="After active filters" icon={Database} /><Metric label="Average target" value={summary ? formatNumber(summary.average_price, 3) : '—'} note="Normalized units" icon={Gauge} /><Metric label="Median target" value={summary ? formatNumber(summary.median_price, 3) : '—'} note="Normalized units" icon={Activity} /><Metric label="Brands represented" value={summary ? formatNumber(summary.brand_count, 0) : '—'} note="In filtered records" icon={Smartphone} /></div>
    <div className="chart-grid">
      <Panel title="Brand averages" note="Observed target mean by brand"><div className="chart-wrap tall"><ResponsiveContainer width="100%" height="100%"><BarChart data={top} margin={{ left: 0, right: 8, top: 8, bottom: 50 }}><CartesianGrid strokeDasharray="3 4" vertical={false} /><XAxis dataKey="device_brand" angle={-35} textAnchor="end" interval={0} tick={{ fontSize: 10 }} /><YAxis tick={{ fontSize: 10 }} /><Tooltip formatter={value => [formatNumber(value, 3), 'Average normalized price']} /><Bar dataKey="average" radius={[3, 3, 0, 0]}>{top.map((entry, index) => <Cell key={entry.device_brand} fill={index === 0 ? c.accent : c.ink} />)}</Bar></BarChart></ResponsiveContainer></div></Panel>
      <Panel title="Target distribution" note="Frequency across normalized price bins"><div className="chart-wrap tall"><ResponsiveContainer width="100%" height="100%"><AreaChart data={distribution?.distribution || []}><CartesianGrid strokeDasharray="3 4" /><XAxis dataKey="lower" tickFormatter={value => formatNumber(value, 1)} tick={{ fontSize: 10 }} /><YAxis tick={{ fontSize: 10 }} /><Tooltip /><Area dataKey="count" stroke={c.accent} fill={c.accentSoft} /></AreaChart></ResponsiveContainer></div></Panel>
      <Panel title="RAM and target" note="Each mark is one returned record"><div className="chart-wrap tall"><ResponsiveContainer width="100%" height="100%"><ScatterChart><CartesianGrid strokeDasharray="3 4" /><XAxis dataKey="ram" name="RAM" type="number" tick={{ fontSize: 10 }} /><YAxis dataKey="normalized_used_price" name="Target" type="number" tick={{ fontSize: 10 }} /><Tooltip cursor={{ strokeDasharray: '3 3' }} /><Scatter data={rows?.records || []} fill={c.ink} fillOpacity={0.45} /></ScatterChart></ResponsiveContainer></div></Panel>
      <Panel title="Storage and target" note="Internal memory in source units"><div className="chart-wrap tall"><ResponsiveContainer width="100%" height="100%"><ScatterChart><CartesianGrid strokeDasharray="3 4" /><XAxis dataKey="internal_memory" name="Internal memory" type="number" tick={{ fontSize: 10 }} /><YAxis dataKey="normalized_used_price" name="Target" type="number" tick={{ fontSize: 10 }} /><Tooltip cursor={{ strokeDasharray: '3 3' }} /><Scatter data={rows?.records || []} fill={c.gray} fillOpacity={0.48} /></ScatterChart></ResponsiveContainer></div></Panel>
      <Panel title="Release year and target" note="Release year is shown directly; exact phone age is not inferred"><div className="chart-wrap tall"><ResponsiveContainer width="100%" height="100%"><ScatterChart><CartesianGrid strokeDasharray="3 4" /><XAxis dataKey="release_year" name="Release year" type="number" tick={{ fontSize: 10 }} /><YAxis dataKey="normalized_used_price" name="Target" type="number" tick={{ fontSize: 10 }} /><Tooltip cursor={{ strokeDasharray: '3 3' }} /><Scatter data={rows?.records || []} fill={c.gray2} fillOpacity={0.48} /></ScatterChart></ResponsiveContainer></div></Panel>
      <Panel title="Use duration and target" note="Observed days used; no device age is assumed"><div className="chart-wrap tall"><ResponsiveContainer width="100%" height="100%"><ScatterChart><CartesianGrid strokeDasharray="3 4" /><XAxis dataKey="days_used" name="Days used" type="number" tick={{ fontSize: 10 }} /><YAxis dataKey="normalized_used_price" name="Target" type="number" tick={{ fontSize: 10 }} /><Tooltip cursor={{ strokeDasharray: '3 3' }} /><Scatter data={rows?.records || []} fill={c.accent} fillOpacity={0.5} /></ScatterChart></ResponsiveContainer></div></Panel>
      <Panel title="Numeric correlation" note="Pearson r from the cleaned source data"><CorrelationHeatmap data={correlation} /></Panel>
      <Panel title="Model comparison" note="Validation RMSE · lower is better" className="analytics-model-panel"><div className="chart-wrap tall"><ResponsiveContainer width="100%" height="100%"><BarChart data={modelComparison} layout="vertical" margin={{ left: 4, right: 6, top: 5, bottom: 5 }}><CartesianGrid strokeDasharray="3 4" horizontal={false} /><XAxis type="number" tick={{ fontSize: 10 }} /><YAxis type="category" dataKey="chart_name" width={112} tick={{ fontSize: 9 }} /><Tooltip formatter={value => [formatNumber(value, 4), 'Validation RMSE']} /><Bar dataKey="validation_rmse" fill={c.gray2} radius={[0, 3, 3, 0]} /></BarChart></ResponsiveContainer></div></Panel>
    </div>
    <div className="unit-footnote"><CircleHelp size={15} />Charts use the source's normalized used-price target; none are INR quotes.</div>
  </>
}
