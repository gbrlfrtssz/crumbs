import { CERTAINTY, type Finding } from '../domain/certainty'

const TONE = { confirmed: 'ok', estimated: 'about', suggested: 'about', uncertain: 'plain' } as const
export const CertaintyPill = ({ value }: { value: Finding['certainty'] }) => <span className={`pill ${TONE[value]}`} title={CERTAINTY[value].means}>{CERTAINTY[value].label}</span>
/** Statements with how far each one can be trusted. */
export const Findings = ({ items }: { items: readonly Finding[] }) => <div className="panel warns">{items.map((item, index) => <div key={index}>
  <span className="row between"><b>{item.title}</b><CertaintyPill value={item.certainty} /></span><span className="small">{item.detail}</span></div>)}</div>
