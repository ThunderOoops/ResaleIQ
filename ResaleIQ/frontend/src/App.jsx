import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { Menu, Moon, Sun, X } from 'lucide-react'
import { ThemeContext, Loading } from './components/ui.jsx'
import { Home } from './pages/Home.jsx'
import { warmServer } from './lib/ai.js'

// Heavier pages (charts, models) load only when opened.
const Estimator = lazy(() => import('./pages/Estimator.jsx').then(module => ({ default: module.Estimator })))
const Compare = lazy(() => import('./pages/Compare.jsx').then(module => ({ default: module.Compare })))
const Insights = lazy(() => import('./pages/Insights.jsx').then(module => ({ default: module.Insights })))
const DatasetExplorer = lazy(() => import('./pages/Explorer.jsx').then(module => ({ default: module.DatasetExplorer })))
const About = lazy(() => import('./pages/About.jsx').then(module => ({ default: module.About })))

const pages = [
  { id: 'home', label: 'Home' },
  { id: 'estimate', label: 'Estimate' },
  { id: 'compare', label: 'Compare' },
  { id: 'insights', label: 'Insights' },
  { id: 'data', label: 'Data' },
  { id: 'about', label: 'About' },
]
const ids = pages.map(page => page.id)
const readHash = () => { const id = window.location.hash.replace('#', ''); return ids.includes(id) ? id : 'home' }
const loadTheme = () => { try { return localStorage.getItem('resaleiq-theme') === 'dark' ? 'dark' : 'light' } catch { return 'light' } }

export default function App() {
  const [page, setPage] = useState(readHash)
  const [theme, setTheme] = useState(loadTheme)
  const [menuOpen, setMenuOpen] = useState(false)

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

  useEffect(() => { warmServer() }, [])

  const openPage = useCallback(next => { window.location.hash = next === 'home' ? '' : next; setPage(next) }, [])

  return <ThemeContext.Provider value={theme}>
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" onClick={event => { event.preventDefault(); openPage('home') }} aria-label="ResaleIQ home"><span className="brand-dot" /><span className="brand-name">resale<b>iq</b></span></a>
        <nav className={`nav ${menuOpen ? 'open' : ''}`} aria-label="Main">
          {pages.map(item => <a key={item.id} href={`#${item.id === 'home' ? '' : item.id}`} className={`nav-link ${page === item.id ? 'active' : ''}`} aria-current={page === item.id ? 'page' : undefined} onClick={event => { event.preventDefault(); openPage(item.id) }}>{item.label}</a>)}
        </nav>
        <div className="topbar-actions">
          <button className="icon-button" title={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'} aria-label="Toggle theme" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}>{theme === 'light' ? <Moon size={17} /> : <Sun size={17} />}</button>
          <button className="icon-button mobile-menu" aria-label={menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={menuOpen} onClick={() => setMenuOpen(open => !open)}>{menuOpen ? <X size={18} /> : <Menu size={18} />}</button>
        </div>
      </header>
      <main className="page-content">
        <Suspense fallback={<Loading />}>
          {page === 'home' && <Home openPage={openPage} />}
          {page === 'estimate' && <Estimator />}
          {page === 'compare' && <Compare />}
          {page === 'insights' && <Insights />}
          {page === 'data' && <DatasetExplorer />}
          {page === 'about' && <About />}
        </Suspense>
      </main>
      <footer className="app-footer"><span>ResaleIQ · a B.Tech data-science project</span><span>Estimates, not guaranteed prices. Always inspect the device.</span></footer>
    </div>
  </ThemeContext.Provider>
}
