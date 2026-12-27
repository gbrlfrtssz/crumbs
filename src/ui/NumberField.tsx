import { useState } from 'react'
import { parseNumber } from '../domain/format'

/** Shows a calculated value, but never rewrites the box while someone is typing in it. */
export function NumberField({ value, onNumber, onClear, onDone, label, ...rest }: {
  value: string; onNumber: (value: number) => void; onClear?: () => void; onDone?: () => void; label: string
  placeholder?: string; disabled?: boolean; inputMode?: 'decimal' | 'numeric'
}) {
  const [typed, setTyped] = useState<string | null>(null)
  return <input inputMode="decimal" {...rest} aria-label={label} value={typed ?? value}
    onFocus={event => event.target.select()}
    onChange={event => {
      setTyped(event.target.value)
      if (!event.target.value.trim()) return onClear?.()
      const number = parseNumber(event.target.value)
      if (number !== null) onNumber(number)
    }}
    onBlur={() => { setTyped(null); if (typed !== null) onDone?.() }} />
}
