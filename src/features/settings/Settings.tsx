import { useEffect, useRef, useState } from 'react'
import { formatDateTime } from '../../domain/format'
import { askProtection, isInstalled, isProtected, saveFile } from '../../integrations/files'
import type { Units } from '../../domain/units'
import { nowIso } from '../../models/recipe'
import { db, recovery } from '../../storage'
import { createBackup, inspectBackup, readLibrary, replaceLibrary } from '../../storage/backup'
import { addPoint, restorePoint, type RecoveryReason } from '../../storage/recovery'
import { ask, attempt, notify } from '../../ui/feedback'
import { go, useLive } from '../../ui/hooks'

const REASONS: Record<RecoveryReason, string> = {
  daily: 'Daily copy', 'before-update': 'Before an update', 'before-restore': 'Before a restore', 'before-sync': 'Before a sync',
}
const count = (n: number) => `${n} ${n === 1 ? 'recipe' : 'recipes'}`

export function Settings() {
  const settings = useLive(async () => (await db.settings.get('local')) ?? null, [])
  const points = useLive(() => recovery.points.orderBy('at').reverse().toArray(), [])
  const [guarded, setGuarded] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { void isProtected().then(setGuarded) }, [])

  const run = async (work: () => Promise<unknown>) => { setBusy(true); await attempt(work); setBusy(false) }
  const backup = () => run(async () => {
    const at = nowIso()
    const blob = await createBackup(db, __APP_VERSION__)
    const day = new Date().toLocaleDateString('en-CA')
    if (await saveFile(blob, `crumbs-backup-${day}.json`) === 'cancelled') return notify('Backup cancelled.')
    await db.settings.update('local', { lastBackupAt: at })
    notify('Backup file created. Check that it is where you want it.')
  })
  const restore = (file?: File) => file && run(async () => {
    try {
      const backup = await inspectBackup(file)
      const now = await readLibrary(db)
      if (!await ask('Replace your library?', `This backup from ${formatDateTime(backup.exportedAt)} has ${count(backup.library.recipes.length)}. It replaces the ${count(now.recipes.length)} on this device. A recovery point is saved first.`, 'Replace library')) return
      await addPoint(recovery, await readLibrary(db), 'before-restore')
      await replaceLibrary(db, backup.library, backup.media, `Backup file from ${backup.exportedAt}`)
      go('recipes')
      notify('Library restored.')
    } finally {
      if (input.current) input.current.value = ''
    }
  })
  const recover = async (id: string, at: string, recipes: number) => {
    if (await ask('Go back to this point?', `Your library returns to ${formatDateTime(at)}, with ${count(recipes)}. The way it is now is saved as another point first.`, 'Go back')) {
      await run(async () => { await restorePoint(db, recovery, id); go('recipes'); notify('Library restored.') })
    }
  }

  return <div className="stackgap">
    <h1>Settings</h1>
    <section className="panel"><h2>About Crumbs</h2>
      <dl><dt>Version</dt><dd>v{__APP_VERSION__}</dd></dl>
      <label style={{ marginTop: 16, maxWidth: 300 }}>Show weights in<select value={settings?.units ?? 'metric'} onChange={event => attempt(() => db.settings.update('local', { units: event.target.value as Units }))}>
        <option value="metric">Grams</option><option value="imperial">Ounces and pounds</option></select></label>
      <p className="small soft" style={{ marginTop: 8 }}>Recipes are always stored and typed in grams. Ounces are shown when you read or scale one.</p></section>
    <section className="panel"><h2>Sync between devices</h2><p style={{ margin: '8px 0 14px' }}>Keeps this library the same on your phone and computer, through a private GitHub repository of yours.</p><a className="btn" href="#sync">Set up sync</a></section>
    <section className="panel"><h2>Backup file</h2>
      <p style={{ margin: '8px 0 14px' }}>Holds everything: recipes, versions, photos, import sources, starters and bakes. Keep it in iCloud or on your computer. It is also how you move your library to another device.</p>
      <p className="soft small" style={{ marginBottom: 14 }}>{settings?.lastBackupAt ? `Last backup: ${formatDateTime(settings.lastBackupAt)}` : 'No backup file yet.'}</p>
      <div className="row">
        <button className="btn main" disabled={busy} onClick={backup}>Save backup file</button>
        <input className="file" ref={input} id="restore" type="file" accept=".json,application/json" disabled={busy} onChange={event => restore(event.target.files?.[0])} />
        <label className="btn" style={{ display: 'inline-flex' }} htmlFor="restore">Restore from file</label>
      </div></section>
    <section className="panel"><h2>Recovery points</h2>
      <p style={{ marginTop: 8 }}>Crumbs copies your recipes on this device once a day when you open it, and before updates and restores. The last seven are kept. They do not replace a backup file.</p>
      {points?.length ? <div className="vers">{points.map(point => <div key={point.id}>
        <span><strong>{formatDateTime(point.at)}</strong><br /><span className="small soft">{REASONS[point.reason]}, {count(point.recipes)}</span></span>
        <button className="btn" disabled={busy} aria-label={`Restore point from ${formatDateTime(point.at)}`} onClick={() => recover(point.id, point.at, point.recipes)}>Restore</button>
      </div>)}</div> : <p className="soft small" style={{ marginTop: 12 }}>The first one is made the next time you open Crumbs with a recipe saved.</p>}</section>
    <section className="panel"><h2>This device</h2>
      <dl><dt>Installed</dt><dd>{isInstalled() ? 'Yes' : 'No, open in the browser'}</dd>
        <dt>Protected storage</dt><dd>{guarded === null ? 'Checking' : guarded ? 'On' : 'Off'}</dd></dl>
      {!isInstalled() && <p className="small" style={{ marginTop: 14 }}>On iPhone, open this page in Safari, tap Share, then Add to Home Screen. Install before adding recipes, because the installed app keeps its own library.</p>}
      {guarded === false && <div style={{ marginTop: 14 }}><p className="small soft" style={{ marginBottom: 10 }}>The browser may clear the library if the device runs out of space.</p>
        <button className="btn" onClick={async () => {
          const on = await askProtection()
          setGuarded(on)
          notify(on ? 'Protected storage is on.' : 'The browser said no for now. Keep a backup file.')
        }}>Ask for protected storage</button></div>}
    </section>
    <p className="small soft">Parts of Crumbs are adapted from Savora, Sourdodo and SourDough, all open source under the MIT License. <a href="licenses.txt" style={{ color: 'inherit' }}>Read the licences</a></p>
  </div>
}
