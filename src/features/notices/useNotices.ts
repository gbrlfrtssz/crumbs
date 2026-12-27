import { useEffect, useMemo, useRef } from 'react'
import { DEFAULT_NOTICES, findNotices, toAnnounce, visible, type Notice } from '../../domain/notices'
import { patterns } from '../../domain/profile'
import { followNotifications, showNotification } from '../../integrations/notify'
import { db, notices, plans, starters } from '../../storage'
import { readFacts } from '../../storage/insight'
import { targetOf } from '../../storage/plans'
import { go, useLive } from '../../ui/hooks'
import { formatWhen, useNow } from '../../ui/time'

/** The notices that count now, for the list, the bell and Home. */
export function useNotices(): { shown: Notice[]; now: number } {
  const now = useNow()
  const data = useLive(async () => { const [jars, open, facts, states, settings] = await Promise.all([starters.list(), plans.list(), readFacts(db), notices.states(), notices.settings()]); return { jars, open, bakes: facts.map(item => item.bake), found: patterns(facts), states, settings } }, [])
  const shown = useMemo(() => data ? visible(findNotices({ jars: data.jars, plans: data.open, bakes: data.bakes, patterns: data.found, leadMinutes: data.settings.leadMinutes, targetOf, when: at => formatWhen(at, now) }, now), data.states, data.settings, now) : [], [data, now])
  return { shown, now }
}

/** Runs once, at the top of the app. */
export function useAnnouncer(shown: readonly Notice[], now: number) {
  const busy = useRef(false)
  useEffect(() => followNotifications(go), [])
  useEffect(() => {
    if (busy.current || !shown.length) return
    busy.current = true
    void (async () => {
      const [states, settings] = await Promise.all([notices.states(), notices.settings()])
      for (const notice of toAnnounce(shown, states, settings ?? DEFAULT_NOTICES, now)) if (await showNotification(notice.title, notice.text, notice.id, notice.href)) await notices.announced(notice.id)
    })().catch(error => console.warn(error)).finally(() => { busy.current = false })
  }, [shown, now])
}
