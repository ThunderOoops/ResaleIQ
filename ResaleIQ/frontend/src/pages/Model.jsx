import { Fragment, useState } from 'react'
import { Activity, BarChart3, Check, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Cpu, Database, Gauge, Search, ShieldCheck, Smartphone, ArrowRight } from 'lucide-react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts'
import { useRemote } from '../api.js'
import { ErrorState, Loading, Metric, PageTitle, Panel, formatNumber, usePalette } from '../components/ui.jsx'

export function ModelPerformance({ modelInfo, error, loading }) {
  const c = usePalette()
  const comparison = modelInfo?.model_comparison || []
  const points = modelInfo?.evaluation_points || []
  const importance = modelInfo?.feature_importance || []
  return <>
    <PageTitle eyebrow="MODEL / GENERALIZATION" title="Validation before claims." detail="Candidates are compared on a validation split; the held-out test partition is evaluated after selecting the winner." />
    {error && <ErrorState message={error} />}
    {loading ? <Loading /> : <>
      <div className="selected-model"><div className="selected-model-icon"><Cpu size={21} /></div><div><span className="eyebrow">SELECTED MODEL</span><h2>{modelInfo?.model_name || 'Model unavailable'}</h2><p>Selected by validation RMSE · {modelInfo?.cross_validation_folds || 5}-fold training CV</p></div><span className="model-target">Normalized target</span></div>
      <div className="metric-grid compact-grid model-metrics"><Metric label="Test MAE" value={formatNumber(modelInfo?.test_metrics?.mae, 4)} note="Normalized units" icon={Gauge} /><Metric label="Test RMSE" value={formatNumber(modelInfo?.test_metrics?.rmse, 4)} note="Normalized units" icon={Activity} /><Metric label="Test R²" value={formatNumber(modelInfo?.test_metrics?.r2, 4)} note="Held-out partition" icon={BarChart3} /><Metric label="Validation RMSE" value={formatNumber(modelInfo?.validation_rmse, 4)} note="Selection criterion" icon={Check} /></div>
      <div className="chart-grid">
        <Panel title="Candidate model comparison" note="Validation RMSE; lower is better"><div className="chart-wrap tall"><ResponsiveContainer width="100%" height="100%"><BarChart data={[...comparison].sort((a, b) => a.validation_rmse - b.validation_rmse)} layout="vertical" margin={{ left: 10, right: 12, top: 8, bottom: 8 }}><CartesianGrid strokeDasharray="3 4" horizontal={false} /><XAxis type="number" tick={{ fontSize: 10 }} /><YAxis type="category" dataKey="model" width={185} tick={{ fontSize: 10 }} /><Tooltip formatter={value => [formatNumber(value, 4), 'Validation RMSE']} /><Bar dataKey="validation_rmse" fill={c.ink} radius={[0, 3, 3, 0]} /></BarChart></ResponsiveContainer></div></Panel>
        <Panel title="Actual versus predicted" note="Held-out test examples · normalized units"><div className="chart-wrap tall"><ResponsiveContainer width="100%" height="100%"><ScatterChart margin={{ left: 5, right: 12, top: 12, bottom: 5 }}><CartesianGrid strokeDasharray="3 4" /><XAxis type="number" dataKey="actual" name="Actual" tick={{ fontSize: 10 }} /><YAxis type="number" dataKey="predicted" name="Predicted" tick={{ fontSize: 10 }} /><Tooltip /><ReferenceLine segment={[{ x: 1.5, y: 1.5 }, { x: 6.7, y: 6.7 }]} stroke={c.accent} strokeDasharray="4 4" /><Scatter data={points} fill={c.ink} fillOpacity={0.55} /></ScatterChart></ResponsiveContainer></div></Panel>
        <Panel title="Feature importance" note="Signals used by the selected estimator"><div className="chart-wrap tall"><ResponsiveContainer width="100%" height="100%"><BarChart data={importance.slice(0, 10)} layout="vertical" margin={{ left: 5, right: 12, top: 6, bottom: 6 }}><CartesianGrid strokeDasharray="3 4" horizontal={false} /><XAxis type="number" tick={{ fontSize: 10 }} /><YAxis type="category" dataKey="feature" width={150} tick={{ fontSize: 9 }} /><Tooltip formatter={value => [formatNumber(value, 4), 'Importance']} /><Bar dataKey="importance" fill={c.gray} radius={[0, 3, 3, 0]} /></BarChart></ResponsiveContainer></div></Panel>
      </div>
      <Panel title="Cross-validation and fit gap" note="Training and validation error help flag generalization issues"><div className="table-scroll"><table><thead><tr><th>Algorithm</th><th>CV RMSE</th><th>Train RMSE</th><th>Validation RMSE</th><th>Validation R²</th></tr></thead><tbody>{comparison.map(row => <tr key={row.model}><td>{row.model}</td><td>{formatNumber(row.cv_rmse, 4)}</td><td>{formatNumber(row.train_rmse, 4)}</td><td>{formatNumber(row.validation_rmse, 4)}</td><td>{formatNumber(row.validation_r2, 4)}</td></tr>)}</tbody></table></div></Panel>
      <div className="limitation-banner"><ShieldCheck size={19} /><div><strong>Interpretation limits</strong><p>{(modelInfo?.limitations || []).join(' ')}</p></div></div>
    </>}
  </>
}
