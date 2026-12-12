import { useEffect } from 'react'
import { X } from 'lucide-react'

interface ImageLightboxProps {
  src: string
  alt: string
  caption?: string
  onClose: () => void
}

export function ImageLightbox({ src, alt, caption, onClose }: ImageLightboxProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Immagine segnale ingrandita"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-5 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-pop-in relative flex w-full max-w-sm flex-col items-center rounded-2xl bg-white p-5 shadow-2xl"
      >
        <button
          id="close-lightbox-btn"
          type="button"
          onClick={onClose}
          aria-label="Chiudi anteprima immagine"
          className="absolute top-3 right-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-700 transition hover:bg-slate-200 active:scale-95"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mt-6 flex aspect-square w-full max-w-[280px] items-center justify-center rounded-xl border border-slate-200 bg-white p-3">
          <img src={src} alt={alt} className="h-full w-full object-contain" />
        </div>

        {caption && (
          <p className="mt-4 text-center text-sm font-medium text-slate-600">{caption}</p>
        )}

        <button
          type="button"
          onClick={onClose}
          className="mt-5 flex min-h-[48px] w-full items-center justify-center rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white transition hover:bg-slate-800 active:scale-[0.98]"
        >
          Chiudi
        </button>
      </div>
    </div>
  )
}
