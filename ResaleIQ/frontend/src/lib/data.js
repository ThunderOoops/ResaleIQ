import { predictForest } from './forest.js'

// All data is static JSON generated from the project datasets (scripts/export_static_data.py) and served by the CDN.
const cache = {}
const BASE = import.meta.env.BASE_URL || '/'
export const loadData = name => (cache[name] ??= fetch(`${BASE}data/${name}.json`).then(response => {
  if (!response.ok) throw new Error(`Could not load ${name} data (${response.status})`)
  return response.json()
}).catch(error => { delete cache[name]; throw error }))

export const loadCatalog = async () => {
  const { cols, rows } = await loadData('catalog')
  return rows.map(row => Object.fromEntries(cols.map((col, index) => [col, row[index]])))
}
export const loadListings = async () => {
  const { brands, cols, rows } = await loadData('listings')
  return rows.map(row => { const item = Object.fromEntries(cols.map((col, index) => [col, row[index]])); item.brand = brands[item.brand]; return item })
}

export const formatINR = value => (Number.isFinite(value) ? `₹${Math.round(value).toLocaleString('en-IN')}` : '—')
// Round to a sensible step so we never imply false precision.
export const roundPrice = value => { const step = value >= 60000 ? 1000 : value >= 15000 ? 500 : 100; return Math.max(step, Math.round(value / step) * step) }
export const clamp = (value, [low, high]) => Math.min(high, Math.max(low, value))
export const pct = value => `${Math.round(value * 100)}%`

/** A phone from the catalog -> the spec object the models use. */
export function specFromCatalog(item, meta) {
  return { brand: item.brand, ios: item.ios, g5: item.g5, screenCm: item.inches * 2.54, rear: item.rear, front: item.front ?? meta.medians.front_camera_mp, storage: item.storage, ram: item.ram, battery: item.battery }
}

function retentionVector(meta, model, spec, age, days) {
  const brand = meta.retention_brands.includes(spec.brand) ? spec.brand : 'others'
  const numbers = { is_ios: spec.ios ? 1 : 0, is_5g: spec.g5 ? 1 : 0, screen_cm: spec.screenCm ?? meta.medians.screen_cm, rear_camera_mp: spec.rear ?? meta.medians.rear_camera_mp, front_camera_mp: spec.front ?? meta.medians.front_camera_mp, internal_memory: spec.storage, ram: spec.ram, battery: spec.battery ?? meta.medians.battery, age, days_used: days }
  return model.features.map(name => (name.startsWith('brand_') ? (name === `brand_${brand}` ? 1 : 0) : numbers[name]))
}
function launchVector(meta, model, spec) {
  const brand = meta.launch_brands.includes(spec.brand) ? spec.brand : 'others'
  const numbers = { is_ios: spec.ios ? 1 : 0, is_5g: spec.g5 ? 1 : 0, ram_gb: spec.ram, storage_gb: spec.storage, display_inches: spec.screenCm / 2.54, battery_mah: spec.battery, rear_camera_main_mp: spec.rear, front: spec.front ?? meta.medians.front_camera_mp }
  return model.features.map(name => (name.startsWith('brand_') ? (name === `brand_${brand}` ? 1 : 0) : numbers[name]))
}

/**
 * Resale value in INR = launch price x share of launch price a used phone keeps.
 * launch: { price, source: 'catalog' | 'entered' | 'predicted' }; the retention model comes from the used-phone dataset.
 */
export function estimate({ spec, launch, age, days, models, meta }) {
  const notes = []
  const ageRange = meta.ranges.age
  const dayRange = meta.ranges.days_used
  const usedAge = clamp(age, ageRange)
  const usedDays = clamp(days, dayRange)
  if (age < ageRange[0]) notes.push('This phone is newer than anything in the used-phone data, so it is treated as one year old.')
  if (age > ageRange[1]) notes.push(`Phones older than ${ageRange[1]} years are outside the data, so the estimate is a rough guide.`)
  if (spec.ram > meta.ranges.ram[1]) notes.push(`RAM above ${meta.ranges.ram[1]} GB is beyond the used-phone data.`)

  const lr = predictForest(models.retention, retentionVector(meta, models.retention, spec, usedAge, usedDays))
  const rq = meta.retention_metrics.residual_quantiles
  let logLaunch = Math.log(launch.price)
  let lowLog = lr + rq.q10
  let highLog = lr + rq.q90
  if (launch.source === 'predicted') { // launch price itself is uncertain: widen the range
    const lq = meta.launch_metrics.residual_quantiles
    lowLog += lq.q10
    highLog += lq.q90
  }
  const cap = Math.log(0.95)
  const retention = Math.exp(Math.min(lr, cap))
  return {
    launch, retention, age: usedAge, days: usedDays, notes,
    value: roundPrice(Math.exp(logLaunch + Math.min(lr, cap))),
    low: roundPrice(Math.exp(logLaunch + Math.min(lowLog, cap))),
    high: roundPrice(Math.exp(logLaunch + Math.min(highLog, cap))),
  }
}

export function predictLaunch(spec, models, meta) {
  return Math.exp(predictForest(models.launch, launchVector(meta, models.launch, spec)))
}

/** Value now and if the owner waits. The yearly decline is the average measured in the used-phone data (meta.decay_per_year). */
export function depreciationCurve({ value, low, high, meta, decay }) {
  return [0, 6, 12, 18, 24, 36].map(months => {
    const factor = (decay ?? meta.decay_per_year) ** (months / 12)
    return { months, label: months === 0 ? 'Now' : months % 12 === 0 ? `+${months / 12}y` : `+${months}m`, value: roundPrice(value * factor), low: roundPrice(low * factor), high: roundPrice(high * factor) }
  })
}

/** Real listings from the dataset that look most like this phone. */
export function similarListings(listings, spec, age, count = 5) {
  const released = (spec.releaseYear ?? null)
  return listings
    .map(item => {
      const itemAge = 2021 - item.year
      const distance = (item.brand === spec.brand ? 0 : 1.2) + Math.abs(Math.log2((item.ram || 1) / (spec.ram || 1))) * 0.6 + Math.abs(Math.log2((item.storage || 1) / (spec.storage || 1))) * 0.5 + Math.abs(itemAge - age) * 0.35 + (released ? 0 : 0)
      return { ...item, distance }
    })
    .sort((a, b) => a.distance - b.distance)
    .slice(0, count)
}

export function verdict(asking, result) {
  const ratio = asking / result.value
  if (asking < result.low) return { key: 'great', title: 'Below the usual range', text: `Priced under what most listings fetch. Check the phone for hidden problems before you get excited.`, ratio }
  if (asking <= result.high) return { key: ratio <= 1.1 ? 'fair' : 'ok', title: ratio <= 1.1 ? 'Fair price' : 'Slightly high, but within range', text: ratio <= 1.1 ? 'Right in the middle of what similar phones go for.' : 'Within the usual range, so there is room to negotiate down.', ratio }
  return { key: 'high', title: 'Overpriced', text: `This is above the usual range for this phone. Counter near ${formatINR(result.value)}.`, ratio }
}
