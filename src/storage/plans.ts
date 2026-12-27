import { planStarter } from '../domain/planner'
import { nowIso } from '../models/recipe'
import { planSchema, type Plan } from '../models/plan'
import type { CrumbsDatabase } from './database'
import { RecordRepository } from './records'
import { StarterRepository } from './starters'

export const targetOf = (plan: Plan) => ({ ...plan, doughAt: Date.parse(plan.doughAt), createdAt: Date.parse(plan.createdAt) })

export class PlanRepository extends RecordRepository<Plan> {
  constructor(db: CrumbsDatabase) { super(db, db.plans, planSchema, 'plan') }

  /** Moves the expected peak of open plans after a feeding or a marked peak, and writes down why. */
  async refresh(now = Date.now()) {
    const starters = new StarterRepository(this.db)
    for (const plan of await this.list()) {
      if (plan.doneAt || !plan.starterId || Date.parse(plan.doughAt) < now - 24 * 3_600_000) continue
      const facts = await starters.get(plan.starterId)
      if (!facts) continue
      const built = planStarter(facts, targetOf(plan), now).built
      const next = built ? built.readyAt : Date.parse(plan.doughAt), before = Date.parse(plan.expectedAt ?? plan.doughAt)
      if (Math.abs(next - before) < 15 * 60_000) continue
      const to = new Date(next).toISOString()
      const reason = built?.peakedAt ? `${facts.starter.name} was marked at its peak.` : built ? `${facts.starter.name} was fed at a different time, temperature or size than planned.` : 'The feeding for the dough is no longer recorded.'
      await this.update(plan.id, { expectedAt: to, changes: [...plan.changes, { at: nowIso(), from: plan.expectedAt, to, reason, actor: 'system' }] }, reason, 'system')
    }
  }
}
