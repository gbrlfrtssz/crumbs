import { IMPORT_ORIGINS } from '../../models/recipe'
import { recipes } from '../../storage'
import { useLive } from '../../ui/hooks'
import { Icon } from '../../ui/Icon'

const WAYS = [
  ['import-text', 'text', 'Paste text', 'From a website, message or note.'],
  ['import-photo', 'photo', 'Photo or screenshot', 'Claude copies the words.'],
  ['import-pdf', 'pdf', 'PDF file', 'Read on this device.'],
  ['import-ai', 'spark', 'Create with AI', 'Describe it and check the draft.'],
  ['new-recipe', 'edit', 'Write by hand', 'Fill in the form yourself.'],
] as const

export function AddRecipe() {
  const waiting = useLive(async () => (await recipes.getImport()) ?? null, [])
  return <>
    <a className="btn" href="#recipes"><Icon name="back" />Recipes</a>
    <h1 style={{ margin: '18px 0 10px' }}>Add a recipe</h1>
    <p className="soft">Imports always end on a review screen. Nothing is saved until you say so.</p>
    {waiting && <div className="notice" style={{ margin: '18px 0 0' }}>
      <span>You have an import to finish: <strong>{waiting.title || IMPORT_ORIGINS[waiting.origin]}</strong></span>
      <a className="btn" href="#import-review">Continue</a></div>}
    <div className="ways">{WAYS.map(([route, icon, title, text]) => <a className="way" key={route} href={`#${route}`}>
      <span className="ico"><Icon name={icon} /></span><strong>{title}</strong><span className="small soft">{text}</span></a>)}</div>
    <p className="small soft" style={{ marginTop: 20 }}>Opening a link directly comes in v0.2.1. For now, copy the page and use Paste text.</p>
  </>
}
