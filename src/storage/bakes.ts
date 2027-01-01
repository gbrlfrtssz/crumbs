import { learnStep } from '../domain/learning'
import { adjustStep, stepMinutes, stepStartProblem, type DoughSigns } from '../domain/cooking'
import { bakeSchema, MORE_PHOTOS, type Bake, type Timer } from '../models/bake'
import { contentSchema, newId, nowIso, type Category, type Media, type RecipeContent } from '../models/recipe'
import { observationSchema, type Observation } from '../models/starter'
import { audit, requireSettings, type CrumbsDatabase } from './database'

const OWNER = 'local'
export interface StartBake { recipeId: string; versionId: string; category: Category; content: RecipeContent; scaled: boolean; starterId: string | null }

export class BakeRepository {
  constructor(private readonly db: CrumbsDatabase) {}

  async list(recipeId?: string): Promise<Bake[]> {
    const rows = await (recipeId ? this.db.bakes.where('recipeId').equals(recipeId).toArray() : this.db.bakes.toArray())
    return rows.sort((a, b) => b.startedAt.localeCompare(a.startedAt))
  }
  async get(id: string): Promise<{ bake: Bake; observations: Observation[]; timers: Timer[] } | null> {
    const bake = await this.db.bakes.get(id)
    if (!bake) return null
    const [observations, timers] = await Promise.all([this.db.observations.where('subjectId').equals(id).toArray(), this.db.timers.where('bakeId').equals(id).toArray()])
    return { bake, observations: observations.sort((a, b) => b.at.localeCompare(a.at)), timers: timers.sort((a, b) => a.createdAt.localeCompare(b.createdAt)) }
  }

  start({ content, ...from }: StartBake): Promise<string> {
    return this.write(async deviceId => {
      const at = nowIso(), id = newId(), past = (await this.db.settings.get('local'))?.learn === false ? [] : await this.db.bakes.toArray()
      const learned = new Map(content.steps.flatMap(step => { const found = learnStep(step.text, from.recipeId, past); return found ? [[step.id, found] as const] : [] }))
      await this.db.bakes.add(bakeSchema.parse({
        ...from, id, ownerId: OWNER, deviceId, revision: 1, createdAt: at, updatedAt: at, content: contentSchema.parse(content),
        status: 'active', startedAt: at, finishedAt: null, current: 0, changes: content.steps.flatMap(step => { const found = learned.get(step.id); return found ? [{ at, stepId: step.id, from: stepMinutes(step.text), to: found.minutes, reason: found.reason, actor: 'system' as const }] : [] }), rating: null, result: '', photoId: null,
        steps: content.steps.map((step, index) => {
          const minutes = stepMinutes(step.text)
          return { id: step.id, text: step.text, minutes: learned.get(step.id)?.minutes ?? minutes, recipeMinutes: minutes, startedAt: index === 0 ? at : null, doneAt: null }
        }),
      }))
      await this.db.auditLog.add(audit('bake.started', id, content.title))
      for (const [index, step] of content.steps.entries()) { const found = learned.get(step.id); if (found) await this.db.auditLog.add(audit('bake.estimateLearned', id, `Step ${index + 1}: ${stepMinutes(step.text) ?? 'no time'} to ${found.minutes} min. ${found.reason}`.slice(0, 300), 'system')) }
      return id
    })
  }
  /** Finishes the current step. After the last one, the bake is finished. */
  completeStep(id: string) {
    return this.edit(id, async bake => {
      const at = nowIso(), last = bake.current >= bake.steps.length - 1
      await this.db.timers.where('bakeId').equals(id).filter(timer => timer.stepId === bake.steps[bake.current]!.id || last).delete()
      return {
        steps: bake.steps.map((step, index) => index === bake.current ? { ...step, startedAt: step.startedAt ?? at, doneAt: at }
          : index === bake.current + 1 ? { ...step, startedAt: at, doneAt: null } : step),
        ...(last ? { status: 'finished' as const, finishedAt: at } : { current: bake.current + 1 }),
      }
    })
  }
  /** Goes back one step and keeps when it first started. */
  previousStep(id: string) {
    return this.edit(id, async bake => bake.current === 0 ? {} : {
      current: bake.current - 1,
      steps: bake.steps.map((step, index) => index === bake.current ? { ...step, startedAt: null } : index === bake.current - 1 ? { ...step, doneAt: null } : step),
    })
  }
  /** Corrects when a step started. The step before it ends then, and the running timers of the step can move by the same amount. */
  setStepStart(id: string, stepId: string, at: number, moveTimers: boolean) {
    return this.edit(id, async bake => {
      const index = bake.steps.findIndex(item => item.id === stepId), problem = stepStartProblem(bake, index, at, Date.now())
      if (problem) throw new Error(problem)
      const old = Date.parse(bake.steps[index]!.startedAt!), before = bake.steps[index - 1]?.startedAt
      const start = before ? Math.max(at, Date.parse(before)) : at, startedAt = new Date(start).toISOString()
      if (start === old) return {}
      if (moveTimers) await this.db.timers.where('bakeId').equals(id).filter(timer => timer.stepId === stepId && timer.endsAt !== null).modify(timer => { timer.endsAt! += start - old })
      await this.db.auditLog.add(audit('bake.stepTimeCorrected', id, `Step ${index + 1}: ${new Date(old).toISOString()} to ${startedAt}`))
      return {
        steps: bake.steps.map((step, place) => place === index ? { ...step, startedAt } : place === index - 1 ? { ...step, doneAt: startedAt } : step),
        ...(index === 0 ? { startedAt } : {}),
      }
    })
  }
  setMinutes(id: string, stepId: string, minutes: number) {
    return this.edit(id, async bake => {
      const step = bake.steps.find(item => item.id === stepId)
      if (!step || step.minutes === minutes) return {}
      return { steps: bake.steps.map(item => item.id === stepId ? { ...item, minutes } : item),
        changes: [...bake.changes, { at: nowIso(), stepId, from: step.minutes, to: minutes, reason: 'Set by you.', actor: 'user' as const }] }
    })
  }
  /** Saves what was seen, then moves the estimate if the signs call for it. Returns the reason, if any. */
  async observe(id: string, signs: DoughSigns, note: string): Promise<string | null> {
    let reason: string | null = null
    await this.edit(id, async (bake, deviceId) => {
      const step = bake.steps[bake.current]!, at = nowIso()
      await this.db.observations.add(observationSchema.parse({
        id: newId(), ownerId: OWNER, deviceId, subjectId: id, at, createdAt: at, kind: 'dough', heightMm: null, tempC: signs.doughC,
        bubbles: null, consistency: null, aroma: null, note, stepId: step.id,
        ...(signs.risePercent === null ? {} : { risePercent: signs.risePercent }), ...(signs.pace ? { pace: signs.pace } : {}),
      }))
      const change = adjustStep(step, signs, Date.parse(at))
      if (!change) return {}
      reason = change.reason
      await this.db.auditLog.add(audit('bake.estimateChanged', id, `Step ${bake.current + 1}: ${step.minutes} to ${change.minutes} min. ${change.reason}`, 'system'))
      return { steps: bake.steps.map(item => item.id === step.id ? { ...item, minutes: change.minutes } : item),
        changes: [...bake.changes, { at, stepId: step.id, from: step.minutes, to: change.minutes, reason: change.reason, actor: 'system' as const }] }
    })
    return reason
  }
  stop(id: string) {
    return this.edit(id, async () => {
      await this.db.timers.where('bakeId').equals(id).delete()
      return { status: 'stopped' as const, finishedAt: nowIso() }
    }, 'bake.stopped')
  }
  resume(id: string) {
    return this.edit(id, async bake => bake.status === 'stopped' ? { status: 'active' as const, finishedAt: null } : {}, 'bake.resumed')
  }
  setUsed(id: string, ingredientId: string, pantryId: string | null) {
    return this.edit(id, async bake => ({ used: [...(bake.used ?? []).filter(use => use.ingredientId !== ingredientId), ...(pantryId ? [{ ingredientId, pantryId }] : [])] }))
  }
  setEquipment(id: string, toolId: string, used: boolean) {
    return this.edit(id, async bake => ({ equipment: [...(bake.equipment ?? []).filter(item => item !== toolId), ...(used ? [toolId] : [])] }))
  }
  saveResult(id: string, result: Pick<Bake, 'rating' | 'result' | 'review'>) { return this.edit(id, async () => result) }
  setPhoto(id: string, photo: Media | string | null) {
    return this.edit(id, async () => {
      if (photo && typeof photo === 'object') await this.db.media.add(photo)
      return { photoId: photo && typeof photo === 'object' ? photo.id : photo }
    })
  }

  addPhoto(id: string, photo: Media) {
    return this.edit(id, async bake => {
      if ((bake.morePhotos?.length ?? 0) >= MORE_PHOTOS) throw new Error(`A bake keeps up to ${MORE_PHOTOS + 1} photos.`)
      await this.db.media.add(photo)
      return { morePhotos: [...(bake.morePhotos ?? []), photo.id] }
    })
  }
  setMorePhotos(id: string, morePhotos: string[]) { return this.edit(id, async () => ({ morePhotos })) }

  allTimers() { return this.db.timers.toArray() }
  addTimer(bakeId: string, stepId: string, label: string, minutes: number) {
    return this.db.timers.add({ id: newId(), bakeId, stepId, label, minutes, createdAt: nowIso(), endsAt: Date.now() + minutes * 60_000, leftMs: null })
  }
  pauseTimer(timer: Timer) { return this.db.timers.update(timer.id, { leftMs: Math.max(0, (timer.endsAt ?? 0) - Date.now()), endsAt: null }) }
  resumeTimer(timer: Timer) { return this.db.timers.update(timer.id, { endsAt: Date.now() + (timer.leftMs ?? 0), leftMs: null }) }
  extendTimer(timer: Timer, minutes: number) { return this.db.timers.update(timer.id, { endsAt: Math.max(Date.now(), timer.endsAt ?? 0) + minutes * 60_000, leftMs: null }) }
  removeTimer(id: string) { return this.db.timers.delete(id) }

  private edit(id: string, change: (bake: Bake, deviceId: string) => Promise<Partial<Bake>>, action?: string) {
    return this.write(async deviceId => {
      const bake = await this.db.bakes.get(id)
      if (!bake) throw new Error('This bake no longer exists.')
      const part = await change(bake, deviceId)
      if (!Object.keys(part).length) return
      await this.db.bakes.put(bakeSchema.parse({ ...bake, ...part, deviceId, revision: bake.revision + 1, updatedAt: nowIso() }))
      if (action) await this.db.auditLog.add(audit(action, id, 'Chosen by the user'))
    })
  }
  private write<T>(work: (deviceId: string) => Promise<T>) {
    const { bakes, timers, observations, media, auditLog, settings } = this.db
    return this.db.transaction('rw', [bakes, timers, observations, media, auditLog, settings], async () => work((await requireSettings(this.db)).deviceId))
  }
}
