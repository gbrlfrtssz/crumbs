import { useState, type FormEvent } from 'react'
import { feedMarks, timesProblem } from '../../domain/starters'
import type { Feeding } from '../../models/starter'
import { starters } from '../../storage'
import type { StarterFile } from '../../storage/starters'
import { attempt, notify } from '../../ui/feedback'
import { toLocalInput } from '../../ui/time'

/** When it was fed, peaked and started to fall. Only the times that were changed are saved. */
export function EditTimes({ file, feed, onClose }: { file: StarterFile; feed: Feeding; onClose: () => void }) {
  const [marks] = useState(() => feedMarks(feed, file.feedings, file.observations))
  const text = (at: number | null) => at === null ? '' : toLocalInput(at)
  const old = { fed: text(marks.times.fedAt), peak: text(marks.times.peakAt), fall: text(marks.times.fellAt) }
  const [form, setForm] = useState(old)
  const [error, setError] = useState('')
  const box = (key: keyof typeof form, label: string) => <label>{label}<input type="datetime-local" value={form[key]} onChange={event => setForm({ ...form, [key]: event.target.value })} /></label>
  const save = async (event: FormEvent) => {
    event.preventDefault()
    // The box has no seconds. An untouched time keeps its own.
    const read = (key: keyof typeof form, before: number | null) => form[key] === old[key] ? before : form[key] ? new Date(form[key]).getTime() : null
    const times = { fedAt: read('fed', marks.times.fedAt) ?? NaN, peakAt: read('peak', marks.times.peakAt), fellAt: read('fall', marks.times.fellAt) }
    const problem = timesProblem(times, marks, Date.now())
    if (problem) return setError(problem)
    setError('')
    const done = await attempt(async () => { const changed = await starters.setTimes(file.starter.id, feed.id, times); notify(changed ? 'Times saved. The old record is kept.' : 'Nothing changed.'); return true })
    if (done) onClose()
  }
  return <section className="panel" style={{ marginBottom: 26 }} aria-label="Times of this feeding" ref={useState(() => (node: HTMLElement | null) => node?.scrollIntoView({ block: 'center' }))[0]}>
    <form onSubmit={save} noValidate style={{ gap: 16 }}><h2>Times of this feeding</h2>{error && <div className="err" role="alert">{error}</div>}
      <div className="cols" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,220px),1fr))' }}>{box('fed', 'Fed')}{box('peak', 'Peak')}{box('fall', 'Started to fall')}</div>
      <p className="small soft">Leave the peak or the fall empty if it did not happen.</p>
      <div className="row"><button className="btn main">Save times</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div></form></section>
}
