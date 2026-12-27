// The timer sound and the lit screen. The bell is adapted from Savora (MIT, see THIRD_PARTY_NOTICES.md).
import { useEffect } from 'react'

let audio: AudioContext | undefined

/** Browsers only allow sound after a tap, so every timer button calls this first. */
export function allowSound() {
  try {
    audio ??= new AudioContext()
    if (audio.state !== 'running') void audio.resume().catch(() => undefined)
  } catch { /* The timer still shows on screen. */ }
}
export function ring() {
  try { navigator.vibrate?.([300, 150, 300]) } catch { /* Not every phone vibrates. */ }
  if (audio?.state !== 'running') return
  for (const [index, frequency] of [659.25, 783.99, 1046.5].entries()) {
    const start = audio.currentTime + index * 0.18, tone = audio.createOscillator(), volume = audio.createGain()
    tone.frequency.value = frequency
    volume.gain.setValueAtTime(0.001, start)
    volume.gain.exponentialRampToValueAtTime(0.3, start + 0.03)
    volume.gain.exponentialRampToValueAtTime(0.001, start + 0.45)
    tone.connect(volume).connect(audio.destination)
    tone.onended = () => { tone.disconnect(); volume.disconnect() }
    tone.start(start)
    tone.stop(start + 0.5)
  }
}
/** Keeps the screen on while a bake is open, where the browser allows it. */
export function useScreenOn() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null, open = true
    const hold = () => {
      if (document.visibilityState !== 'visible' || !navigator.wakeLock) return
      navigator.wakeLock.request('screen').then(result => { if (open) lock = result; else void result.release() }).catch(() => undefined)
    }
    hold()
    document.addEventListener('visibilitychange', hold)
    return () => { open = false; document.removeEventListener('visibilitychange', hold); void lock?.release().catch(() => undefined) }
  }, [])
}
