// Messages and confirmations. One of each at a time, called from anywhere.
import { useEffect, useRef, useSyncExternalStore } from 'react'

interface Toast { text: string; action?: { label: string; run: () => unknown } }
interface Question { title: string; text: string; confirm: string; answer: (yes: boolean) => void }
let toast: Toast | null = null
let question: Question | null = null
let timer = 0
const listeners = new Set<() => void>()
const emit = () => listeners.forEach(listener => listener())
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }

export function notify(text: string, action?: Toast['action']) {
  clearTimeout(timer)
  toast = { text, action }
  timer = window.setTimeout(() => { toast = null; emit() }, action ? 8000 : 4500)
  emit()
}
export const ask = (title: string, text: string, confirm: string) => new Promise<boolean>(resolve => {
  question = { title, text, confirm, answer: yes => { question = null; emit(); resolve(yes) } }
  emit()
})
export const messageOf = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Nothing was changed.'
/** Runs an action and shows its error, so a failed save is never silent. */
export async function attempt<T>(work: () => Promise<T>): Promise<T | undefined> {
  try {
    return await work()
  } catch (error) {
    console.warn(error)
    notify(messageOf(error))
    return undefined
  }
}

export function Feedback() {
  const shown = useSyncExternalStore(subscribe, () => toast)
  const asked = useSyncExternalStore(subscribe, () => question)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (asked) dialog.current?.showModal()
    else dialog.current?.close()
  }, [asked])
  return <>
    <div className="toast" role="status" hidden={!shown}>
      <span>{shown?.text}</span>
      {shown?.action
        ? <button onClick={() => { const { run } = shown.action!; toast = null; emit(); void attempt(async () => run()) }}>{shown.action.label}</button>
        : <span />}
    </div>
    <dialog ref={dialog} aria-labelledby="ask-title" onCancel={event => { event.preventDefault(); asked?.answer(false) }}>
      {asked && <>
        <h2 id="ask-title">{asked.title}</h2>
        <p style={{ margin: '12px 0 22px' }}>{asked.text}</p>
        <div className="row">
          <button className="btn main" onClick={() => asked.answer(true)}>{asked.confirm}</button>
          <button className="btn" onClick={() => asked.answer(false)}>Cancel</button>
        </div>
      </>}
    </dialog>
  </>
}
