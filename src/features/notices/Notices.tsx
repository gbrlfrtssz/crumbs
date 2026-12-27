import { useState } from 'react'
import { NOTICE_KINDS, type Notice, type NoticeKind, type NoticeSettings } from '../../domain/notices'
import { askToNotify, canNotify } from '../../integrations/notify'
import { notices } from '../../storage'
import { attempt, notify } from '../../ui/feedback'
import { useLive } from '../../ui/hooks'
import { LiveCheck } from '../../ui/LiveCheck'

export const NoticeRow = ({ notice }: { notice: Notice }) => <div className="notice" style={{ marginBottom: 0 }}><span><strong>{notice.title}</strong>{notice.text && <><br /><span className="small">{notice.text}</span></>}</span>
  <span className="row"><a className="btn main" href={`#${notice.href}`} aria-label={`Open: ${notice.title}`}>Open</a><button className="btn" aria-label={`Snooze one hour: ${notice.title}`} onClick={() => attempt(async () => { await notices.snooze(notice.id, 60); notify('Snoozed for one hour.') })}>1 h later</button>
    <button className="btn" aria-label={`Dismiss: ${notice.title}`} onClick={() => attempt(() => notices.dismiss(notice.id))}>Dismiss</button></span></div>

export function Notices({ shown }: { shown: readonly Notice[] }) {
  const settings = useLive(() => notices.settings(), [])
  return <><h1>Notices</h1>
    <div className="stackgap" style={{ marginTop: 18, gap: 12 }}>{shown.length ? shown.map(notice => <NoticeRow key={notice.id} notice={notice} />) : <p className="soft">Nothing needs you right now.</p>}</div>
    {settings && <SettingsPanel start={settings} />}</>
}

function SettingsPanel({ start }: { start: NoticeSettings }) {
  const [settings, setSettings] = useState(start)
  const save = (next: NoticeSettings) => { setSettings(next); void attempt(() => notices.save(next)) }
  const kind = (key: NoticeKind, part: Partial<NoticeSettings['kinds'][NoticeKind]>) => save({ ...settings, kinds: { ...settings.kinds, [key]: { ...settings.kinds[key], ...part } } })
  return <section className="panel" style={{ marginTop: 30, maxWidth: 760 }}><h2>Settings</h2>
    {(Object.keys(NOTICE_KINDS) as NoticeKind[]).map(key => <fieldset key={key} style={{ padding: '14px 0', borderBottom: '1px solid var(--line)' }}><LiveCheck checked={settings.kinds[key].on} onSave={on => kind(key, { on })}><strong>{NOTICE_KINDS[key]}</strong></LiveCheck>
      {settings.kinds[key].on && <div className="cols"><label>Priority<select aria-label={`Priority for ${NOTICE_KINDS[key]}`} value={settings.kinds[key].priority} onChange={event => kind(key, { priority: event.target.value as 'low' })}><option value="high">High</option><option value="normal">Normal</option><option value="low">Low, list only</option></select></label>
        <label>After you dismiss one<select aria-label={`Repeat for ${NOTICE_KINDS[key]}`} value={settings.kinds[key].repeatHours} onChange={event => kind(key, { repeatHours: Number(event.target.value) })}><option value={1}>Remind in 1 hour</option><option value={2}>Remind in 2 hours</option><option value={12}>Remind in 12 hours</option><option value={24}>Remind the next day</option><option value={168}>Remind in a week</option><option value={0}>Never again</option></select></label></div>}</fieldset>)}
    <div className="cols" style={{ marginTop: 16 }}><label>Tell me before a planned time<select value={settings.leadMinutes} onChange={event => save({ ...settings, leadMinutes: Number(event.target.value) })}><option value={0}>At the time</option><option value={15}>15 minutes before</option><option value={30}>30 minutes before</option><option value={60}>1 hour before</option></select></label></div>
    <div style={{ marginTop: 12 }}><LiveCheck checked={settings.quiet.on} onSave={on => save({ ...settings, quiet: { ...settings.quiet, on } })}>Quiet hours</LiveCheck></div>
    {settings.quiet.on && <div className="three"><label>From<input type="time" value={settings.quiet.from} onChange={event => event.target.value && save({ ...settings, quiet: { ...settings.quiet, from: event.target.value } })} /></label><label>To<input type="time" value={settings.quiet.to} onChange={event => event.target.value && save({ ...settings, quiet: { ...settings.quiet, to: event.target.value } })} /></label></div>}
    <p className="small soft" style={{ marginTop: 8 }}>High priority still comes through in quiet hours.</p>
    {canNotify() && <div style={{ marginTop: 12 }}><LiveCheck checked={settings.system} onSave={async on => { const allowed = !on || await askToNotify(); if (!allowed) notify('This device did not allow notifications. You can change that in its settings.'); save({ ...settings, system: on && allowed }) }}>Show them outside the app too</LiveCheck></div>}
    <p className="small soft" style={{ marginTop: 8 }}>Crumbs has no server, so notices only appear while it is open. For a time you cannot miss, add it to the phone calendar.</p>
  </section>
}
