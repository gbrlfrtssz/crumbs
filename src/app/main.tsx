import '@fontsource-variable/figtree/wght.css'
import '@fontsource/young-serif/400.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { db, recovery } from '../storage'
import { startStorage } from '../storage/recovery'
import { messageOf, notify } from '../ui/feedback'
import { App } from './App'
import './styles.css'

const root = createRoot(document.getElementById('root')!)

startStorage(db, recovery, __APP_VERSION__).then(
  () => root.render(<StrictMode><App /></StrictMode>),
  error => {
    console.error(error)
    root.render(<div className="empty"><h1>Crumbs could not open its library</h1>
      <p>{messageOf(error)}</p><p className="soft">Nothing was deleted. Private browsing or a full device can cause this.</p>
      <button className="btn" onClick={() => location.reload()}>Try again</button></div>)
  },
)

// A new version waits for a tap, so it never interrupts an edit. Drafts survive the reload.
const update = registerSW({
  onNeedRefresh: () => notify('A new version of Crumbs is ready.', { label: 'Update', run: () => update(true) }),
  onRegisteredSW: (_url, registration) => {
    if (registration) document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && navigator.onLine) void registration.update().catch(() => undefined)
    })
  },
})
