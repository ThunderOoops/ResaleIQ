import { Fragment, useState } from 'react'
import { Activity, BarChart3, Check, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Cpu, Database, Gauge, Search, ShieldCheck, Smartphone, ArrowRight } from 'lucide-react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts'
import { useRemote } from '../api.js'
import { ErrorState, Loading, Metric, PageTitle, Panel, formatNumber, labels, usePalette } from '../components/ui.jsx'

export function DatasetExplorer({ brands }) {
  const [filters, setFilters] = useState({ search: '', brand: '', sort: 'normalized_used_price', order: 'desc', min_price: '', max_price: '', min_ram: '', max_ram: '', min_storage: '', max_storage: '' })
  const [applied, setApplied] = useState({ ...filters })
  const [offset, setOffset] = useState(0)
  const query = new URLSearchParams({ limit: '25', offset: String(offset), sort: applied.sort, order: applied.order })
  for (const key of ['search', 'brand']) if (applied[key]) query.set(key, applied[key])
  for (const key of ['min_price', 'max_price', 'min_ram', 'max_ram', 'min_storage', 'max_storage']) if (applied[key]) query.set(key, applied[key])
  const { data, error, loading } = useRemote(`/dataset?${query}`)
  const apply = event => { event.preventDefault(); setOffset(0); setApplied({ ...filters }) }
  return <>
    <PageTitle eyebrow="DATA / PRIMARY SOURCE" title="Browse the observed records." detail="Search and sort the processed used-device table. Catalog entries remain separate from resale observations." />
    <form className="filter-bar explorer-filters" onSubmit={apply}>
      <label className="search-field"><span>Search brand or OS</span><div><Search size={16} /><input value={filters.search} onChange={event => setFilters({ ...filters, search: event.target.value })} placeholder="Search records" /></div></label>
      <label><span>Brand</span><select value={filters.brand} onChange={event => setFilters({ ...filters, brand: event.target.value })}><option value="">All brands</option>{(brands || []).map(brand => <option key={brand} value={brand}>{brand}</option>)}</select></label>
      <label><span>Sort by</span><select value={filters.sort} onChange={event => setFilters({ ...filters, sort: event.target.value })}><option value="normalized_used_price">Normalized price</option><option value="days_used">Days used</option><option value="ram">RAM</option><option value="internal_memory">Internal memory</option><option value="release_year">Release year</option></select></label>
      <label><span>Order</span><select value={filters.order} onChange={event => setFilters({ ...filters, order: event.target.value })}><option value="desc">High to low</option><option value="asc">Low to high</option></select></label>
      <label><span>Min target</span><input type="number" step="0.01" value={filters.min_price} onChange={event => setFilters({ ...filters, min_price: event.target.value })} placeholder="Any" /></label>
      <label><span>Max target</span><input type="number" step="0.01" value={filters.max_price} onChange={event => setFilters({ ...filters, max_price: event.target.value })} placeholder="Any" /></label>
      <label><span>Min RAM</span><input type="number" value={filters.min_ram} onChange={event => setFilters({ ...filters, min_ram: event.target.value })} placeholder="Any" /></label>
      <label><span>Max RAM</span><input type="number" value={filters.max_ram} onChange={event => setFilters({ ...filters, max_ram: event.target.value })} placeholder="Any" /></label>
      <label><span>Min storage</span><input type="number" value={filters.min_storage} onChange={event => setFilters({ ...filters, min_storage: event.target.value })} placeholder="Any" /></label>
      <label><span>Max storage</span><input type="number" value={filters.max_storage} onChange={event => setFilters({ ...filters, max_storage: event.target.value })} placeholder="Any" /></label>
      <button className="primary-button filter-submit" type="submit">Search <ArrowRight size={15} /></button>
    </form>
    <Panel title="Used-device records" note={data ? `${formatNumber(data.total, 0)} matching records · showing ${data.records.length} per page` : 'Live rows from the processed primary dataset'}>
      {error && <ErrorState message={error} />}{loading ? <Loading /> : <div className="table-scroll"><table><thead><tr>{(data?.columns || []).map(column => <th key={column}>{labels[column] || column.replaceAll('_', ' ')}</th>)}</tr></thead><tbody>{(data?.records || []).map((row, index) => <tr key={`${row.device_brand}-${row.release_year}-${offset}-${index}`}>{(data?.columns || []).map(column => <td key={column}>{typeof row[column] === 'number' ? formatNumber(row[column], 2) : row[column] ?? '—'}</td>)}</tr>)}</tbody></table>{!data?.records?.length && <div className="empty-state">No records match these filters.</div>}</div>}
      <div className="pagination"><span>Rows {data?.total ? offset + 1 : 0}–{Math.min(offset + 25, data?.total || 0)} of {formatNumber(data?.total, 0)}</span><div><button className="icon-button" title="Previous page" disabled={offset === 0} onClick={() => setOffset(value => Math.max(0, value - 25))}><ChevronLeft size={17} /></button><button className="icon-button" title="Next page" disabled={offset + 25 >= (data?.total || 0)} onClick={() => setOffset(value => value + 25)}><ChevronRight size={17} /></button></div></div>
    </Panel>
    <div className="unit-footnote"><CircleHelp size={15} />The source contains no personal user data or device model names in the used-device table.</div>
  </>
}
