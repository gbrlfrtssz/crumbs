import { useEffect, useState } from 'react'
import type { Category } from '../models/recipe'
import { db } from '../storage'
import { ART } from './illustrations'

export function Illustration({ category }: { category: Category }) {
  const [wall, table, drawing] = ART[category]
  return <svg className="art" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label={`Illustration of ${category}`}>
    <path fill={wall} d="M0 0h400v300H0z" /><path fill={table} d="M0 206h400v94H0z" />
    <g dangerouslySetInnerHTML={{ __html: drawing }} />
  </svg>
}

/** A photo and an illustration are always labelled differently. */
export function RecipeImage({ category, photoId, title, badge }: {
  category: Category; photoId: string | null; title: string; badge: 'always' | 'illustration' | 'none'
}) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!photoId) return
    let active = true, made = ''
    void db.media.get(photoId).then(photo => {
      if (!photo || !active) return
      made = URL.createObjectURL(new Blob([photo.data], { type: photo.mime }))
      setUrl(made)
    })
    return () => { active = false; setUrl(null); if (made) URL.revokeObjectURL(made) }
  }, [photoId])
  const label = photoId ? 'Your photo' : 'Illustration'
  return <>
    {photoId ? (url ? <img className="art" src={url} alt={title} /> : <div className="art" />) : <Illustration category={category} />}
    {badge === 'always' || (badge === 'illustration' && !photoId) ? <span className="badge">{label}</span> : null}
  </>
}
