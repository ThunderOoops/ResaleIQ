import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { loadListings, pct } from '../lib/data.js'
import { ErrorState, Loading, PageTitle, Panel, prettyBrand } from '../components/ui.jsx'

const PAGE = 25
const columns = [['brand', 'Brand'], ['os', 'OS'], ['year', 'Launched'], ['days', 'Days used'], ['ram', 'RAM (GB)'], ['storage', 'Storage (GB)'], ['battery', 'Battery (mAh)'], ['screen', 'Screen (cm)'], ['retention', 'Share of new price kept']]

export function DatasetExplorer() {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [brand, setBrand] = useState('')
  const [sort, setSort] = useState('retention')
  const [descending, setDescending] = useState(true)
  const [page, setPage] = useState(0)
  useEffect(() => { loadListings().then(setRows).catch(item => setError(item.message)) }, [])
  const brands = useMemo(() => (rows ? [...new Set(rows.map(item => item.brand))].sort() : []), [rows])
  const filtered = useMemo(() => {
    if (!rows) return []
    const text = query.trim().toLowerCase()
    const list = rows.filter(item => (!brand || item.brand === brand) && (!text || `${item.brand} ${item.os}`.includes(text)))
    return list.sort((a, b) => (descending ? -1 : 1) * ((a[sort] ?? 0) > (b[sort] ?? 0) ? 1 : (a[sort] ?? 0) < (b[sort] ?? 0) ? -1 : 0))
  }, [rows, query, brand, sort, descending])
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE))
  const visible = filtered.slice(page * PAGE, page * PAGE + PAGE)
  const update = setter => value => { setter(value); setPage(0) }
  return <>
    <PageTitle eyebrow="DATA" title="Browse the real listings." detail="The used-phone dataset behind every estimate. Filter, sort and check it yourself." />
    {error && <ErrorState message={error} />}
    {!rows && !error && <Loading label="Loading listings…" />}
    {rows && <>
      <div className="filter-bar">
        <label className="search-field"><span>Search</span><div><Search size={16} /><input placeholder="Brand or OS" value={query} onChange={event => update(setQuery)(event.target.value)} /></div></label>
        <label><span>Brand</span><select value={brand} onChange={event => update(setBrand)(event.target.value)}><option value="">All brands</option>{brands.map(item => <option key={item} value={item}>{prettyBrand(item)}</option>)}</select></label>
        <label><span>Sort by</span><select value={sort} onChange={event => update(setSort)(event.target.value)}>{columns.filter(([key]) => key !== 'brand' && key !== 'os').map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label><span>Order</span><select value={descending ? 'desc' : 'asc'} onChange={event => update(setDescending)(event.target.value === 'desc')}><option value="desc">High to low</option><option value="asc">Low to high</option></select></label>
      </div>
      <Panel title="Used-phone listings" note={`${filtered.length.toLocaleString('en-IN')} matching · ${PAGE} per page`}>
        <div className="table-scroll"><table><thead><tr>{columns.map(([key, label]) => <th key={key}>{label}</th>)}</tr></thead><tbody>{visible.map((item, index) => <tr key={`${page}-${index}`}>{columns.map(([key]) => <td key={key}>{key === 'retention' ? pct(item[key]) : key === 'brand' ? prettyBrand(item[key]) : item[key] ?? '—'}</td>)}</tr>)}</tbody></table>{!visible.length && <div className="empty-state">No listings match these filters.</div>}</div>
        <div className="pagination"><span>Page {page + 1} of {pages}</span><div><button className="icon-button" aria-label="Previous page" disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronLeft size={16} /></button><button className="icon-button" aria-label="Next page" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}><ChevronRight size={16} /></button></div></div>
      </Panel>
    </>}
  </>
}
