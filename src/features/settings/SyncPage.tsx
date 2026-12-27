import { useState, type FormEvent } from 'react'
import type { Side } from '../../domain/merge'
import { formatDateTime } from '../../domain/format'
import { readRepoName } from '../../integrations/github'
import { sync } from '../../storage'
import { ask, attempt, notify } from '../../ui/feedback'
import { useLive } from '../../ui/hooks'
import { Icon } from '../../ui/Icon'
import { LiveCheck } from '../../ui/LiveCheck'

export function SyncPage() {
  const config = useLive(async () => (await sync.config()) ?? null, [])
  const [repo, setRepo] = useState('')
  const [token, setToken] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [choices, setChoices] = useState<Record<string, Side>>({})
  if (config === undefined) return <p className="soft" role="status">Loading…</p>
  const run = async (picked?: Map<string, Side>) => {
    setBusy(true)
    const outcome = await attempt(() => sync.run(picked))
    setBusy(false)
    if (outcome === 'synced' || outcome === 'same') { setChoices({}); notify(outcome === 'same' ? 'Already up to date.' : 'Synced.') }
  }
  const connect = async (event: FormEvent) => {
    event.preventDefault()
    const name = readRepoName(repo)
    if (!name) return setError('Write the repository as name/repository, such as gab/crumbs-data.')
    if (token.trim().length < 20) return setError('Paste the whole key from GitHub.')
    setError(''); setBusy(true)
    try { await sync.connect(name, token.trim()); setToken(''); await run() } catch (problem) { setError(problem instanceof Error ? problem.message : 'It did not work. Try again.') }
    setBusy(false)
  }
  const conflicts = config?.conflicts ?? []
  return <div className="stackgap"><a className="btn" href="#about" style={{ justifySelf: 'start' }}><Icon name="back" />Settings</a><h1>Sync</h1>
    {!config ? <>
      <p>Your library stays on this device and works offline. Sync keeps a second copy in a private GitHub repository of yours, and joins the changes from each device.</p>
      <ol className="steps"><li><a href="https://github.com/new" target="_blank" rel="noopener" style={{ color: 'inherit' }}>Create a repository</a>, such as <strong>crumbs-data</strong>. Choose <strong>Private</strong>.</li>
        <li><a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener" style={{ color: 'inherit' }}>Create a fine-grained key</a>. Under Repository access, choose only that repository. Under Permissions, set <strong>Contents</strong> to <strong>Read and write</strong>.</li>
        <li>Paste both here, on each device.</li></ol>
      <form onSubmit={connect} noValidate>{error && <div className="err" role="alert">{error}</div>}
        <label>Repository<input value={repo} onChange={event => setRepo(event.target.value)} placeholder="gab/crumbs-data" autoCapitalize="none" autoCorrect="off" spellCheck={false} /></label>
        <label>Key<input type="password" value={token} onChange={event => setToken(event.target.value)} autoComplete="off" /></label>
        <p className="small soft">The key is kept only in this browser. It never goes into backups or the shared copy. Do not paste it anywhere else, and use one that can reach only this repository.</p>
        <div><button className="btn main" disabled={busy}>{busy ? 'Connecting…' : 'Connect and sync'}</button></div></form></>
    : <>
      <section className="panel"><h2>{config.repo}</h2>
        <p className="soft" role="status" style={{ margin: '8px 0 14px' }}>{busy ? 'Syncing…' : conflicts.length ? 'Waiting for your choice below. Nothing was changed.' : config.error ?? (config.lastAt ? `Last sync: ${formatDateTime(config.lastAt)}` : 'Not synced yet.')}</p>
        <div className="row"><button className="btn main" disabled={busy || conflicts.length > 0} onClick={() => run()}>Sync now</button>
          <button className="btn bad" disabled={busy} onClick={async () => { if (await ask('Disconnect this device?', 'The library stays here and on GitHub. This device forgets the key.', 'Disconnect')) await attempt(() => sync.disconnect()) }}>Disconnect</button></div>
        <div style={{ marginTop: 10 }}><LiveCheck checked={config.auto} onSave={on => attempt(() => sync.setAuto(on))}>Sync by itself while Crumbs is open</LiveCheck></div></section>
      {conflicts.length > 0 && <section className="panel"><h2>Both devices changed this</h2><p className="small soft" style={{ margin: '6px 0 12px' }}>Choose what to keep. Versions of a recipe are all kept either way, and a recovery point is saved first.</p>
        {conflicts.map(item => <fieldset key={item.id} style={{ padding: '14px 0', borderTop: '1px solid var(--line)' }}><legend style={{ fontSize: 19, float: 'left', width: '100%' }}>{item.label}: {item.field.toLowerCase()}</legend>
          {([['local', 'This device', item.local, item.localAt], ['remote', 'Other device', item.remote, item.remoteAt]] as const).map(([side, name, value, at]) => <label className="hyd check" key={side}><input type="radio" name={item.id} checked={choices[item.id] === side} onChange={() => setChoices({ ...choices, [item.id]: side })} /><span><strong>{name}</strong>, {formatDateTime(at)}<br />{value}</span></label>)}</fieldset>)}
        <button className="btn main" disabled={busy || conflicts.some(item => !choices[item.id])} onClick={() => run(new Map(Object.entries(choices)))}>Keep my choices and sync</button></section>}
      <p className="small soft">Drafts, timers and settings stay on each device. Sync is not a substitute for a backup file: a mistake is synced too. GitHub keeps every earlier copy.</p></>}
  </div>
}
