import type { DoughSummary } from '../domain/bakers'
import { formatGrams } from '../domain/format'

export const DoughLine = ({ dough, sweets }: { dough: DoughSummary; sweets: boolean }) => <p role="status" className="small">
  {dough.total > 0 && <>Weight of all ingredients: <strong>{dough.approximate ? 'about ' : ''}{formatGrams(dough.total)} g</strong></>}
  {dough.hydration !== null && !sweets && <><br />Hydration: <strong>{dough.estimated ? 'about ' : ''}{dough.hydration.toFixed(1)}%</strong></>}
</p>
