import { useEffect, useState, type ReactNode } from 'react'

/** A box that answers at once while the database saves. */
export function LiveCheck({ checked, onSave, children }: { checked: boolean; onSave: (checked: boolean) => unknown; children: ReactNode }) {
  const [on, setOn] = useState(checked)
  useEffect(() => setOn(checked), [checked])
  return <label className="hyd check"><input type="checkbox" checked={on} onChange={event => { setOn(event.target.checked); onSave(event.target.checked) }} />{children}</label>
}
