// Tiny tree-ensemble evaluator for models exported from scikit-learn (see scripts/export_static_data.py).
// "mean" = random forest (leaf values pre-divided by tree count), "sum" = gradient boosting (pre-scaled by learning rate).
export function predictForest(model, features) {
  const x = features.map(Math.fround) // scikit-learn compares in float32
  let total = model.init
  for (const tree of model.trees) {
    let node = 0
    while (tree.l[node] !== -1) node = x[tree.f[node]] <= tree.t[node] ? tree.l[node] : tree.r[node]
    total += tree.v[node]
  }
  return total
}
