import { useEffect, useState } from 'react'

/** The current time, refreshed while the screen is open and when it comes back. */
export function useNow(every = 30_000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const tick = () => setNow(Date.now())
    const interval = setInterval(tick, every)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(interval); document.removeEventListener('visibilitychange', tick) }
  }, [every])
  return now
}
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString()
/** "2:30 pm", "Tomorrow 9:00 am" or "Fri 3 Jan, 9:00 am". */
export function formatWhen(at: number, now: number) {
  const date = new Date(at), clock = date.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })
  const near = (days: number) => { const day = new Date(now); day.setDate(day.getDate() + days); return sameDay(date, day) }
  if (near(0)) return clock
  if (near(1)) return `tomorrow ${clock}`
  if (near(-1)) return `yesterday ${clock}`
  return `${date.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' })}, ${clock}`
}
export function formatSpan(ms: number) {
  const minutes = Math.max(0, Math.round(ms / 60_000))
  if (minutes < 60) return `${minutes} min`
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)} h${minutes % 60 && minutes < 600 ? ` ${minutes % 60} min` : ''}`
  return `${Math.round(minutes / 1440)} days`
}
/** Value for a datetime-local box, in local time. */
export const toLocalInput = (at: number) => new Date(at - new Date(at).getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
