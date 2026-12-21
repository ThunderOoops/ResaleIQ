// Checks the in-browser models reproduce scikit-learn's predictions. Run: npm test
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { predictForest } from '../src/lib/forest.js'

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))

for (const name of ['retention', 'launch']) {
  test(`${name} model matches scikit-learn`, () => {
    const model = read(`../public/data/${name}.json`)
    const parity = read(`./parity_${name}.json`)
    let worst = 0
    parity.X.forEach((row, index) => { worst = Math.max(worst, Math.abs(predictForest(model, row) - parity.y[index])) })
    assert.ok(worst < 1e-3, `largest difference ${worst}`)
  })
}
