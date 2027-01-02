// What a screen shows while the local database answers. Most reads end in a blink, so the text waits 300 ms:
// shown at once, it only flashes.
import { useEffect, useState } from 'react'

export function Wait({ title, text = 'Loading…' }: { title?: string; text?: string }) {
  const [late, setLate] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), 300)
    return () => clearTimeout(timer)
  }, [])
  return <>{title && <h1>{title}</h1>}<p className="soft" role="status">{late && text}</p></>
}
