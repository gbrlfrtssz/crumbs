/** How far a statement can be trusted. Every analysis in Crumbs carries one. */
export type Certainty = 'confirmed' | 'estimated' | 'suggested' | 'uncertain'
export const CERTAINTY: Record<Certainty, { label: string; means: string }> = {
  confirmed: { label: 'Confirmed', means: 'You recorded or measured it, or it is plain arithmetic.' },
  estimated: { label: 'Estimated', means: 'Calculated with typical values or a model.' },
  suggested: { label: 'Suggested', means: 'A baking rule of thumb, or a pattern in your bakes.' },
  uncertain: { label: 'Uncertain', means: 'There is too little to go on.' },
}
export interface Finding { title: string; detail: string; certainty: Certainty }
