/** One optional value, typed in two boxes that always stay side by side. */
export const TimeFields = ({ hours, minutes, onChange }: {
  hours: string; minutes: string; onChange: (part: { hours?: string; minutes?: string }) => void
}) => <div role="group" aria-label="Total time (optional)" className="time">
  <strong>Total time (optional)</strong>
  <label>Hours<input value={hours} inputMode="decimal" onChange={event => onChange({ hours: event.target.value })} /></label>
  <label>Minutes<input value={minutes} inputMode="numeric" onChange={event => onChange({ minutes: event.target.value })} /></label>
</div>
