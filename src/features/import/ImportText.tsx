import { useRef, useState } from 'react'
import { splitOrigin, startReview } from '../../domain/importReview'
import { readPdf } from '../../integrations/pdf'
import { READER_URL } from '../../integrations/reader'
import type { ImportOrigin } from '../../models/recipe'
import { recipes } from '../../storage'
import { ask, messageOf } from '../../ui/feedback'
import { go } from '../../ui/hooks'
import { Icon } from '../../ui/Icon'

const LIMIT = 40_000
const COPY = {
  text: { title: 'Paste a recipe', intro: 'English and Portuguese both work. Paste the whole thing, with ingredients and method.' },
  photo: { title: 'Read a photo', intro: 'Crumbs Reader opens in Claude and copies the words from your photo. Bring the result back here.' },
  ai: { title: 'Create with AI', intro: 'Crumbs Reader opens in Claude and writes a draft. It stays marked as not tested.' },
  pdf: { title: 'Open a PDF', intro: 'The file is read on this device. Pages with two columns can come out in the wrong order, so check the text first.' },
} as const

export function ImportText({ way }: { way: ImportOrigin }) {
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const viaReader = way === 'photo' || way === 'ai'

  const openPdf = async (file?: File) => {
    if (!file) return
    setBusy(true); setError('')
    try { setText(await readPdf(file)) } catch (problem) { setError(messageOf(problem)) }
    setBusy(false)
    if (input.current) input.current.value = ''
  }
  const read = async () => {
    setError('')
    if (text.trim().length < 10) return setError('Paste a recipe first.')
    if (text.length > LIMIT) return setError('This text is too long for one recipe. Paste only the recipe.')
    const review = startReview(text, way)
    if (!review) return setError('No recipe found in this text. Check that it has ingredients or steps.')
    try {
      const waiting = await recipes.getImport()
      if (waiting && !await ask('Replace the import you started?', `"${waiting.title || 'Untitled'}" is waiting for review and has not been saved.`, 'Replace it')) return
      await recipes.putImport(review)
      go('import-review')
    } catch (problem) { setError(messageOf(problem)) }
  }
  const step = (number: number, title: string) => <h2 className="stepline"><span>{number}</span>{title}</h2>

  return <div className="box">
    <div><a className="btn" href="#add-recipe"><Icon name="back" />Back</a></div>
    <h1>{COPY[way].title}</h1><p className="soft">{COPY[way].intro}</p>
    {error && <div className="err" role="alert">{error}</div>}
    {viaReader && <>{step(1, way === 'ai' ? 'Get a draft' : 'Read the photo')}
      <div><a className="btn main" href={way === 'ai' ? `${READER_URL}#create` : READER_URL} target="_blank" rel="noopener noreferrer">Open Crumbs Reader</a></div>
      <p className="small soft">It needs the internet and uses your Claude plan. Tap Copy for Crumbs when it finishes.</p>
      {step(2, 'Paste the result')}</>}
    {way === 'pdf' && <div><input className="file" ref={input} id="pdf" type="file" accept="application/pdf,.pdf" disabled={busy} onChange={event => openPdf(event.target.files?.[0])} />
      <label className="btn main" style={{ display: 'inline-flex' }} htmlFor="pdf">{busy ? 'Reading the PDF…' : text ? 'Choose another PDF' : 'Choose PDF'}</label></div>}
    {(way !== 'pdf' || text) && <>
      <label>Recipe text<textarea value={text} onChange={event => setText(event.target.value)} /></label>
      {way === 'photo' && text.trim() !== '' && splitOrigin(text, 'text').origin === 'text' && <p className="small soft">This text did not come from Crumbs Reader. Check it against the photo.</p>}
      <div><button className="btn main" onClick={read}>Read recipe</button></div></>}
  </div>
}
