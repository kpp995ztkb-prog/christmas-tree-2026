import { useLayoutEffect, useRef } from 'react'

const url = p => import.meta.env.BASE_URL + p

export function FocusPolaroid({ memory, origin, closing }) {
  const figRef = useRef()

  useLayoutEffect(() => {
    const el = figRef.current
    if (!el?.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const rect = el.getBoundingClientRect()
    const fromTransform = origin
      ? `translate(${origin.x - rect.left - rect.width / 2}px, ${origin.y - rect.top - rect.height / 2}px) scale(${Math.max(0.08, origin.width / rect.width)}) rotate(-4deg)`
      : 'translateY(18px) scale(0.95)'
    const start = { opacity: origin ? 0.55 : 0, transform: fromTransform }
    const end = { opacity: 1, transform: 'none' }
    const anim = el.animate(closing ? [end, start] : [start, end], {
      duration: closing ? 260 : 460,
      easing: 'cubic-bezier(.22, .72, .18, 1)',
      fill: 'both',
    })
    return () => anim.cancel()
  }, [memory.id, origin, closing])

  return (
    <figure ref={figRef} className="focus-polaroid">
      <div className="focus-media">
        {memory.playback ? (
          <video
            controls
            autoPlay
            playsInline
            preload="metadata"
            poster={url(memory.src)}
            src={url(memory.playback)}
            aria-label={`${memory.date} 的视频`}
          />
        ) : (
          <img draggable={false} src={url(memory.src)} alt={`${memory.date} 的回忆`} />
        )}
      </div>
      <figcaption className="focus-caption">
        <time dateTime={memory.iso}>{memory.date}</time>
      </figcaption>
    </figure>
  )
}
