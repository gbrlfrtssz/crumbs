import { useState } from 'react'
import { lastUsed } from '../../domain/kitchen'
import type { Bake } from '../../models/bake'
import { bakes, equipment, pantry } from '../../storage'
import { attempt } from '../../ui/feedback'
import { useLive } from '../../ui/hooks'

/** Products and equipment of one bake. Always chosen by the user, never filled in silently. */
export function WhatYouUsed({ bake }: { bake: Bake }) {
  // Deleted ones stay listed when this bake used them.
  const products = useLive(async () => [...await pantry.list(), ...await pantry.list({ deleted: true })].filter(item => !item.deletedAt || bake.used?.some(use => use.pantryId === item.id)), [bake.used])
  const tools = useLive(async () => [...await equipment.list(), ...await equipment.list({ deleted: true })].filter(item => !item.deletedAt || bake.equipment?.includes(item.id)), [bake.equipment])
  const others = useLive(async () => (await bakes.list()).filter(other => other.id !== bake.id), [bake.id])
  // The box answers at once. The database follows.
  const [ticked, setTicked] = useState(() => new Set(bake.equipment))
  if (!products || !tools || !others) return null
  const rows = bake.content.ingredients.filter(item => products.some(product => product.kind === item.kind))
  const again = rows.flatMap(row => { const id = bake.used?.some(use => use.ingredientId === row.id) ? null : lastUsed(row.name, others); return id && products.some(item => item.id === id && !item.deletedAt) ? [{ row: row.id, id }] : [] })
  return <details className="panel"><summary>What you used</summary>
    {rows.map(row => <label key={row.id} style={{ marginTop: 12 }}>{row.name}<select value={bake.used?.find(use => use.ingredientId === row.id)?.pantryId ?? ''} onChange={event => attempt(() => bakes.setUsed(bake.id, row.id, event.target.value || null))}>
      <option value="">Not noted</option>{products.filter(product => product.kind === row.kind).map(product => <option key={product.id} value={product.id}>{product.name}{product.brand && `, ${product.brand}`}</option>)}</select></label>)}
    {again.length > 0 && <button className="btn" style={{ marginTop: 12 }} onClick={() => attempt(async () => { for (const item of again) await bakes.setUsed(bake.id, item.row, item.id) })}>Same as last time</button>}
    {!rows.length && <p className="small soft" style={{ marginTop: 10 }}>Add products in <a href="#ingredients" style={{ color: 'inherit' }}>Ingredients</a> to choose them here.</p>}
    {tools.length > 0 ? <fieldset style={{ marginTop: 16, gap: 0 }}><legend style={{ font: '600 14px/1.4 "Figtree Variable",sans-serif', marginBottom: 4 }}>Equipment</legend>{tools.map(tool => <label className="hyd check" key={tool.id}><input type="checkbox" checked={ticked.has(tool.id)}
      onChange={event => { const on = event.target.checked; setTicked(old => { const next = new Set(old); if (on) next.add(tool.id); else next.delete(tool.id); return next }); void attempt(() => bakes.setEquipment(bake.id, tool.id, on)) }} />{tool.name}</label>)}</fieldset>
      : <p className="small soft" style={{ marginTop: 10 }}>Add your oven in <a href="#kitchen" style={{ color: 'inherit' }}>Kitchen</a> to note it here.</p>}
  </details>
}
