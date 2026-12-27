// Reads the text inside a PDF on the device. The reader loads only when a PDF is chosen.
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'

const MAX_PAGES = 30

export async function readPdf(file: File): Promise<string> {
  if (!file.size || file.size > 40 * 1024 * 1024) throw new Error('The PDF must be under 40 MB.')
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  const task = pdfjs.getDocument({ data: await file.arrayBuffer() })
  try {
    const document = await task.promise
    if (document.numPages > MAX_PAGES) throw new Error(`This PDF has ${document.numPages} pages. Use one with up to ${MAX_PAGES}, or paste the text.`)
    const lines: string[] = []
    for (let number = 1; number <= document.numPages; number++) {
      const { items } = await (await document.getPage(number)).getTextContent()
      let line = '', height: number | null = null
      for (const item of items) {
        if (!('str' in item)) continue
        const y = item.transform[5] as number
        if (height !== null && Math.abs(y - height) > 3) { lines.push(line); line = '' }
        line += item.str
        height = y
      }
      lines.push(line)
    }
    const text = lines.map(line => line.replace(/\s+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim()
    if (text.replace(/\s/g, '').length < 30) throw new Error('This PDF is a scan with no text inside. Take a screenshot of it and use Photo or screenshot.')
    return text
  } catch (error) {
    const name = error instanceof Error ? error.name : ''
    if (name === 'PasswordException') throw new Error('This PDF has a password. Paste the text instead.')
    if (name === 'InvalidPDFException') throw new Error('This file could not be opened as a PDF.')
    throw error
  } finally {
    await task.destroy()
  }
}
