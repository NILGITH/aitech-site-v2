'use client'
import { useState } from 'react'
import { photo } from '@/lib/alt'

export default function ProductGallery({ images, name, badge, label }: { images: string[]; name: string; badge?: string; label?: string | null }) {
  const [i, setI] = useState(0)
  const n = images.length
  return (
    <div className="pd-gallery">
      <div className="pd-main">
        <img {...photo(images[i], '(max-width: 760px) 94vw, 50vw')} alt={`${name} — image ${i + 1} sur ${n}`} />
        {badge && <span className="promo-badge"><b>{badge}</b>{label && <span>{label}</span>}</span>}
        {n > 1 && <>
          <button type="button" className="pd-nav prev" aria-label="Image précédente" onClick={() => setI((i + n - 1) % n)}>‹</button>
          <button type="button" className="pd-nav next" aria-label="Image suivante" onClick={() => setI((i + 1) % n)}>›</button>
        </>}
      </div>
      {n > 1 && (
        <div className="pd-thumbs">
          {images.map((u, k) => (
            <button key={u} type="button" aria-current={k === i} aria-label={`Voir l’image ${k + 1}`} onClick={() => setI(k)}>
              <img {...photo(u, '90px')} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
