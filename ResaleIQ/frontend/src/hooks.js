import { useEffect, useState } from 'react'
import { loadCatalog, loadData, loadListings } from './lib/data.js'

/** Loads everything the estimator needs from static JSON (cached after the first load). */
export function useEngine(withListings = true) {
  const [state, setState] = useState({ engine: null, error: '' })
  useEffect(() => {
    let active = true
    Promise.all([loadData('meta'), loadCatalog(), loadData('retention'), loadData('launch'), withListings ? loadListings() : Promise.resolve([])])
      .then(([meta, catalog, retention, launch, listings]) => active && setState({ engine: { meta, catalog, models: { retention, launch }, listings }, error: '' }))
      .catch(error => active && setState({ engine: null, error: error.message }))
    return () => { active = false }
  }, [withListings])
  return state
}
