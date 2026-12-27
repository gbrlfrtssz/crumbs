import type { Bake } from '../../models/bake'
import type { Observation } from '../../models/starter'
import { formatWhen } from '../../ui/time'

export const DoughNotes = ({ observations, bake, now }: { observations: Observation[]; bake: Bake; now: number }) => <div className="vers">{observations.map(item => {
  const step = bake.steps.findIndex(entry => entry.id === item.stepId)
  return <div key={item.id}><span><strong>{[item.note, item.risePercent !== undefined && `Up ${item.risePercent}%`, item.tempC !== null && `Dough at ${item.tempC}°C`].filter(Boolean).join('. ')}</strong><br />
    <span className="small soft">{formatWhen(Date.parse(item.at), now)}{step >= 0 && `, step ${step + 1}`}</span></span></div>
})}</div>
