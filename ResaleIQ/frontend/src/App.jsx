import { useCallback, useEffect, useState } from 'react'
import { Menu, Moon, Sun, X } from 'lucide-react'
import { useRemote } from './api.js'
import { ThemeContext } from './components/ui.jsx'
import { Home } from './pages/Home.jsx'
import { Estimator } from './pages/Estimator.jsx'
import { Analytics } from './pages/Analytics.jsx'
import { ModelPerformance } from './pages/Model.jsx'
import { DatasetExplorer } from './pages/Explorer.jsx'
import { About } from './pages/About.jsx'

const pages = [
  { id: 'home', label: 'Home' },
  { id: 'estimate', label: 'Estimate' },
  { id: 'analytics', label: 'Insights' },
  { id: 'model', label: 'Model' },
  { id: 'explorer', label: 'Browse data' },
  { id: 'about', label: 'About' },
]
const ids = pages.map(page => page.id)
const readHash = () => { const id = window.location.hash.replace('#', ''); return ids.includes(id) ? id : 'home' }

function loadTheme() {
  try { return localStorage.getItem('resaleiq-theme') === 'dark' ? 'dark' : 'light' } catch { return 'light' }
}

export default function App() {
  const [page, setPage] = useState(readHash)
  const [theme, setTheme] = useState(loadTheme)
  const [menuOpen, setMenuOpen] = useState(false)
  const [slow, setSlow] = useState(false)
  const { data: health, error: healthError } = useRemote('/health')
  const { data: brandData } = useRemote('/brands')
  const { data: modelInfo, error: modelError, loading: modelLoading } = useRemote('/model-info')
  const online = health?.status === 'ok'

  useEffect(() => {
    const onHash = () => setPage(readHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0A0A0B' : '#F5F4F0')
    try { localStorage.setItem('resaleiq-theme', theme) } catch { /* storage unavailable */ }
  }, [theme])
  useEffect(() => {
    const current = pages.find(item => item.id === page)
    document.title = page === 'home' ? "ResaleIQ | What's your old phone really worth?" : `${current.label} | ResaleIQ`
    window.scrollTo({ top: 0 })
    setMenuOpen(false)
  }, [page])
  // Free hosting sleeps when idle: tell people why the first load is slow.
  useEffect(() => {
    if (online) { setSlow(false); return undefined }
    const timer = setTimeout(() => setSlow(true), 3500)
    return () => clearTimeout(timer)
  }, [online])

  const openPage = useCallback(next => { window.location.hash = next === 'home' ? '' : next; setPage(next) }, [])
  const brands = brandData?.brands || []

  return <ThemeContext.Provider value={theme}>
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" onClick={event => { event.preventDefault(); openPage('home') }} aria-label="ResaleIQ home"><span className="brand-dot" /><span className="brand-name">resale<b>iq</b></span></a>
        <nav className={`nav ${menuOpen ? 'open' : ''}`} aria-label="Main">
          {pages.map(item => <a key={item.id} href={`#${item.id === 'home' ? '' : item.id}`} className={`nav-link ${page === item.id ? 'active' : ''}`} aria-current={page === item.id ? 'page' : undefined} onClick={event => { event.preventDefault(); openPage(item.id) }}>{item.label}</a>)}
        </nav>
        <div className="topbar-actions">
          <span className="api-pill" title={online ? 'Connected to the ResaleIQ server' : 'Connecting to the server'}><span className={`status-dot ${online ? 'online' : ''}`} />{online ? 'Live' : 'Connecting'}</span>
          <button className="icon-button" title={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'} aria-label="Toggle theme" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}>{theme === 'light' ? <Moon size={17} /> : <Sun size={17} />}</button>
          <button className="icon-button mobile-menu" aria-label={menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={menuOpen} onClick={() => setMenuOpen(open => !open)}>{menuOpen ? <X size={18} /> : <Menu size={18} />}</button>
        </div>
      </header>
      {!online && (slow || healthError) && <div className="banner" role="status">{healthError ? "Can't reach the server right now. Check your connection and refresh." : 'Waking up the server… the first load can take up to a minute. Thanks for your patience.'}</div>}
      <main className="page-content">
        {page === 'home' && <Home openPage={openPage} modelInfo={modelInfo} />}
        {page === 'estimate' && <Estimator brands={brands} modelError={modelError} modelLoading={modelLoading} />}
        {page === 'analytics' && <Analytics />}
        {page === 'model' && <ModelPerformance modelInfo={modelInfo} error={modelError} loading={modelLoading} />}
        {page === 'explorer' && <DatasetExplorer brands={brands} />}
        {page === 'about' && <About />}
      </main>
      <footer className="app-footer"><span>ResaleIQ · a B.Tech data-science project</span><span>Estimates, not guaranteed prices. Always inspect the device.</span></footer>
    </div>
  </ThemeContext.Provider>
}
