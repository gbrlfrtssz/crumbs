import { useState } from 'react'
import { contextText, matchTopic, TOPICS, type Answer, type AskContext, type AskMode } from '../../domain/ask'
import { scaledContent } from '../../domain/scaling'
import { starterStatus } from '../../domain/starters'
import { READER_URL } from '../../integrations/reader'
import { db, equipment, recipes, starters } from '../../storage'
import { readFacts } from '../../storage/insight'
import { attempt, notify } from '../../ui/feedback'
import { CertaintyPill } from '../../ui/Findings'
import { useLive } from '../../ui/hooks'
import { Icon } from '../../ui/Icon'
import { formatSpan, formatWhen, useNow } from '../../ui/time'

export function AskPage({ id }: { id: string }) {
  const now = useNow()
  const [question, setQuestion] = useState('')
  const [asked, setAsked] = useState<{ id: number; question: string; answer: Answer | null }[]>([])
  const data = useLive(async () => {
    const found = await recipes.get(id)
    if (!found) return null
    const [scale, jars, tools, history, settings] = await Promise.all([recipes.getScale(id, found.version.id), starters.list(), equipment.list(), readFacts(db, id), db.settings.get('local')])
    return { found, scale, jars, tools, history, mode: settings?.askMode ?? 'expert' as AskMode }
  }, [id])
  if (data === undefined) return <p className="soft" role="status">Loading…</p>
  if (!data || data.found.recipe.deletedAt) return <div className="empty"><h1>Recipe not found</h1><a className="btn" href="#recipes">Go to recipes</a></div>
  const { found, scale, jars, tools, history, mode } = data
  const active = history.find(item => item.bake.status === 'active')?.bake ?? null
  const base = active ? active.content : scale ? scaledContent(found.version.content, scale) : found.version.content
  // The starter of the running bake or of the chosen amounts, then the first one.
  const jar = base.ingredients.some(item => item.kind === 'starter') ? jars.find(item => item.starter.id === (active?.starterId ?? scale?.starter?.id)) ?? jars[0] : undefined
  const context: AskContext = {
    content: base, category: found.recipe.category, version: found.version.number, note: found.version.note, scaled: active ? active.scaled : Boolean(scale),
    starter: jar ? { name: jar.starter.name, flour: jar.starter.flour, status: starterStatus(jar.starter, jar.feedings, jar.observations, now) } : null,
    equipment: tools, history, active, now, when: at => formatWhen(at, now), span: formatSpan,
  }
  const reply = (text: string, topic = matchTopic(text)) => {
    if (!text.trim()) return notify('Write a question first.')
    setAsked(old => [{ id: Date.now(), question: text.trim(), answer: topic?.answer(context, text) ?? null }, ...old])
    setQuestion('')
  }
  const copy = (text: string) => attempt(async () => { await navigator.clipboard.writeText(contextText(context, mode, text)); notify('Copied. Paste it in Crumbs Reader, under Ask.') })
  const setMode = (next: AskMode) => attempt(() => db.settings.update('local', { askMode: next }))
  return <>
    <a className="btn" href={active ? `#bake-${active.id}` : `#recipe-${id}`}><Icon name="back" />{active ? 'Bake' : 'Recipe'}</a>
    <div className="row between" style={{ marginTop: 16 }}><h1>Ask Crumbs</h1><div className="chips" style={{ margin: 0 }} role="group" aria-label="How it explains">
      <button aria-pressed={mode === 'expert'} onClick={() => setMode('expert')}>Expert</button><button aria-pressed={mode === 'child'} onClick={() => setMode('child')}>Child</button></div></div>
    <p className="soft" style={{ marginTop: 8 }}>About {base.title}. Crumbs answers from the recipe, your starter, your kitchen and your bakes. It cannot see your dough.</p>
    <form className="find" style={{ maxWidth: 'none' }} onSubmit={event => { event.preventDefault(); reply(question) }}><input value={question} onChange={event => setQuestion(event.target.value)} maxLength={500} aria-label="Your question" placeholder="My kitchen is 28°C. What changes?" /><button className="btn main">Ask</button></form>
    <div className="stackgap" style={{ marginTop: 18 }}>{asked.map(item => <section className="panel answer" key={item.id} role="status"><h3>{item.question}</h3>
      {item.answer ? <><p>{mode === 'child' ? item.answer.child : item.answer.expert}</p><p className="row small soft"><CertaintyPill value={item.answer.certainty} />From: {item.answer.basis}.</p></>
        : <><p>Crumbs has no rule for this one. Claude can answer it with the context of this recipe.</p><p className="small soft">Copy it, open Crumbs Reader and paste it under Ask. It uses your Claude plan.</p></>}
      <div className="row"><button className={item.answer ? 'btn' : 'btn main'} onClick={() => copy(item.question)}>Copy for Claude</button><a className="btn" href={READER_URL} target="_blank" rel="noopener">Open Crumbs Reader</a></div></section>)}</div>
    <h2 style={{ margin: '26px 0 12px' }}>Common questions</h2>
    <div className="qs">{TOPICS.map(topic => <button className="btn" key={topic.id} onClick={() => { reply(topic.question, topic); scrollTo(0, 0) }}>{topic.question}</button>)}</div>
    <details className="panel" style={{ marginTop: 24 }}><summary>What Claude would receive</summary><div className="verbatim small" style={{ marginTop: 10 }}>{contextText(context, mode)}</div></details>
  </>
}
