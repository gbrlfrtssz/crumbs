import { useEffect, useRef } from 'react'
import { countdown, isRinging, timerLeft } from '../../domain/cooking'
import { allowSound, ring } from '../../integrations/bell'
import { bakes } from '../../storage'
import { attempt } from '../../ui/feedback'
import { useLive } from '../../ui/hooks'
import { formatSpan, useNow } from '../../ui/time'

const RING_FOR = 3 * 60_000

/** Timers stay visible on every screen, and ring while Crumbs is open. */
export function TimerCenter({ route }: { route: string }) {
  const timers = useLive(() => bakes.allTimers(), [])
  const active = Boolean(timers?.length)
  const now = useNow(active ? 500 : 60_000)
  const last = useRef(0)
  const ringing = timers?.filter(timer => isRinging(timer, now)) ?? []
  const loud = ringing.some(timer => -timerLeft(timer, now) < RING_FOR)
  useEffect(() => {
    if (loud && now - last.current > 3500) { last.current = now; ring() }
  }, [loud, now])
  if (!timers?.length) return null
  const waiting = timers.filter(timer => !ringing.includes(timer) && route !== `bake-${timer.bakeId}`)
  if (!ringing.length && !waiting.length) return null
  return <div className="timerbar">
    {ringing.map(timer => <div className="ringing" key={timer.id} role="alert"><span><strong>Time is up: {timer.label}</strong>{-timerLeft(timer, now) > 60_000 && <><br /><span className="small">It ended {formatSpan(-timerLeft(timer, now))} ago.</span></>}</span>
      <span className="row"><button className="btn" onClick={() => { allowSound(); void attempt(() => bakes.extendTimer(timer, 5)) }}>5 more min</button><button className="btn main" onClick={() => attempt(() => bakes.removeTimer(timer.id))}>OK</button></span></div>)}
    {waiting.map(timer => <a className="notice" key={timer.id} href={`#bake-${timer.bakeId}`}><span>{timer.label}</span><strong className="num">{countdown(timerLeft(timer, now))}{timer.leftMs !== null && ', paused'}</strong></a>)}
  </div>
}
