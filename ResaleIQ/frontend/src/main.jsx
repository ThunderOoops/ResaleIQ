import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import './styles.css'

// Never show a blank page: if something unexpected breaks, offer a reload.
class ErrorBoundary extends React.Component {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error) { console.error('ResaleIQ crashed:', error) }
  render() {
    if (!this.state.failed) return this.props.children
    return <div style={{ maxWidth: 480, margin: '18vh auto', padding: 24, fontFamily: 'system-ui, sans-serif', textAlign: 'center' }}>
      <h1 style={{ fontSize: 28, margin: '0 0 8px' }}>Something went wrong.</h1>
      <p style={{ color: '#6c6a64' }}>Your data is safe. Reload the page and try again.</p>
      <button onClick={() => window.location.reload()} style={{ marginTop: 16, padding: '12px 24px', border: 0, borderRadius: 999, background: '#ff4a1c', color: '#fff', fontWeight: 600, cursor: 'pointer' }}>Reload</button>
    </div>
  }
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
)
