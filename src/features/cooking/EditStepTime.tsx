import { useState, type FormEvent } from 'react'
import { isRinging, stepStartProblem } from '../../domain/cooking'
import type { Bake, Timer } from '../../models/bake'
import { bakes } from '../../storage'
import { attempt, notify } from '../../ui/feedback'
import { toLocalInput } from '../../ui/time'

/** When a step really started, for a "next step" that was tapped late. The step before it ends at the same moment. */
export function EditStepTime({ bake, index, timers, onClose }: { bake: Bake; index: number; timers: Timer[]; onClose: () => void }) {
  const step = bake.steps[index]!
  const [old] = useState(() => toLocalInput(Date.parse(step.startedAt!)))
  const [value, setValue] = useState(old)
  const [moveTimers, setMoveTimers] = useState(true)
  const [error, setError] = useState('')
  const running = timers.some(timer => timer.stepId === step.id && timer.leftMs === null && !isRinging(timer, Date.now()))
  const save = async (event: FormEvent) => {
    event.preventDefault()
    // The box has no seconds. An untouched time keeps its own.
    if (value === old) return onClose()
    const at = new Date(value).getTime(), problem = stepStartProblem(bake, index, at, Date.now())
    if (problem) return setError(problem)
    setError('')
    if (await attempt(async () => { await bakes.setStepStart(bake.id, step.id, at, running && moveTimers); notify('Time saved. The estimates moved with it.'); return true })) onClose()
  }
  return <form className="panel steptime" onSubmit={save} noValidate aria-label={`Start time of step ${index + 1}`}>
    <h2>When did {index === bake.current ? 'this step' : `step ${index + 1}`} start?</h2>{error && <div className="err" role="alert">{error}</div>}
    <label>Started<input type="datetime-local" value={value} onChange={event => setValue(event.target.value)} /></label>
    {index > 0 && <p className="small soft">Step {index} will finish at the same time.</p>}
    {running && <label className="tick"><input type="checkbox" checked={moveTimers} onChange={event => setMoveTimers(event.target.checked)} />Move its timer too</label>}
    <div className="row"><button className="btn main">Save time</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
  </form>
}
