import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

const url = p => import.meta.env.BASE_URL + p

const MONTH_UPPER = [
  'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE',
  'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER',
]

function formatMonthHeading(monthKey) {
  const num = Number(monthKey.includes('-') ? monthKey.split('-')[1] : monthKey)
  return MONTH_UPPER[num - 1] || monthKey
}

function NotebookPageFace({ item, side, interactive, liveVideo = false, onSelect }) {
  if (!item) return <div className="nb-blank" />
  const content = (
    <>
      <div className="nb-photo-box">
        {liveVideo && item.playback ? (
          <video
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
            poster={url(item.src)}
            src={url(item.playback)}
          />
        ) : (
          <img draggable={false} src={url(item.src)} alt={item.date} />
        )}
      </div>
      <span className={`nb-date nb-date-${side}`}>{item.date}</span>
    </>
  )
  if (!interactive) {
    return <div className="nb-card-btn">{content}</div>
  }
  return (
    <button
      type="button"
      className="nb-card-btn"
      onClick={e => {
        const r = e.currentTarget.getBoundingClientRect()
        onSelect(item, { x: r.x + r.width / 2, y: r.y + r.height / 2, width: r.width })
      }}
    >
      {content}
    </button>
  )
}

export function MonthlyNotebook({ month, items, spreadIndex, onSpread, onSelect, onClose }) {
  const totalSpreads = Math.max(1, Math.ceil(items.length / 2))
  const [flip, setFlip] = useState(null)
  const flipTimer = useRef()
  const prevSpread = useRef(spreadIndex)

  const itemAt = idx => (items.length ? items[((idx % items.length) + items.length) % items.length] : null)
  const spreadLeft = s => itemAt(s * 2)
  const spreadRight = s => (items.length > 1 ? itemAt(s * 2 + 1) : itemAt(0))

  function turn(dir) {
    if (totalSpreads <= 1) return
    const next = (spreadIndex + dir + totalSpreads) % totalSpreads
    clearTimeout(flipTimer.current)
    prevSpread.current = next
    setFlip({ from: spreadIndex, to: next, dir })
    flipTimer.current = setTimeout(() => setFlip(null), 620)
    onSpread(next)
  }

  useEffect(() => {
    if (spreadIndex !== prevSpread.current) {
      const from = prevSpread.current
      const to = spreadIndex
      let dir = to > from ? 1 : -1
      if (from === totalSpreads - 1 && to === 0) dir = 1
      if (from === 0 && to === totalSpreads - 1) dir = -1
      prevSpread.current = to
      clearTimeout(flipTimer.current)
      setFlip({ from, to, dir })
      flipTimer.current = setTimeout(() => setFlip(null), 620)
    }
  }, [spreadIndex, totalSpreads])

  useEffect(() => () => clearTimeout(flipTimer.current), [])

  const baseLeftItem = flip
    ? spreadLeft(flip.dir === 1 ? flip.from : flip.to)
    : spreadLeft(spreadIndex)
  const baseRightItem = flip
    ? spreadRight(flip.dir === 1 ? flip.to : flip.from)
    : spreadRight(spreadIndex)

  const flipFrontItem = flip
    ? flip.dir === 1
      ? spreadRight(flip.from)
      : spreadLeft(flip.from)
    : null
  const flipBackItem = flip
    ? flip.dir === 1
      ? spreadLeft(flip.to)
      : spreadRight(flip.to)
    : null

  const sideDepth = totalSpreads > 1 ? Math.min(4, totalSpreads - 1) : 0

  return (
    <section
      className="notebook-overlay"
      aria-label={formatMonthHeading(month)}
      onClick={e => {
        if (e.currentTarget === e.target) onClose()
      }}
    >
      <header className="notebook-title">
        <h2>{formatMonthHeading(month)}</h2>
        <p>{items.length} memories</p>
      </header>

      <div className="notebook-row">
        <button
          type="button"
          className="nb-arrow"
          disabled={totalSpreads <= 1}
          onClick={() => turn(-1)}
          aria-label="上一页"
        >
          <ChevronLeft size={20} />
        </button>

        <div className="nb-book">
          {Array.from({ length: sideDepth }, (_, i) => {
            const depth = sideDepth - i
            const peek = spreadLeft((spreadIndex - depth + totalSpreads) % totalSpreads)
            return (
              <div
                key={`l-${depth}`}
                className="nb-leaf nb-leaf-left"
                style={{ '--d': depth, zIndex: 10 - depth }}
                onClick={() => turn(-1)}
              >
                {peek && <img draggable={false} src={url(peek.thumb)} alt="" />}
              </div>
            )
          })}

          {Array.from({ length: sideDepth }, (_, i) => {
            const depth = sideDepth - i
            const peek = spreadRight((spreadIndex + depth) % totalSpreads)
            return (
              <div
                key={`r-${depth}`}
                className="nb-leaf nb-leaf-right"
                style={{ '--d': depth, zIndex: 10 - depth }}
                onClick={() => turn(1)}
              >
                {peek && <img draggable={false} src={url(peek.thumb)} alt="" />}
              </div>
            )
          })}

          <div className="nb-page nb-page-left">
            <NotebookPageFace item={baseLeftItem} side="left" interactive={!flip} liveVideo={!flip} onSelect={onSelect} />
          </div>

          <div className="nb-spine" aria-hidden="true" />

          <div className="nb-page nb-page-right">
            <NotebookPageFace item={baseRightItem} side="right" interactive={!flip} liveVideo={!flip} onSelect={onSelect} />
          </div>

          {flip && (
            <div
              key={`${flip.from}-${flip.to}-${flip.dir}`}
              className={`nb-turning-sheet ${flip.dir === 1 ? 'flip-next' : 'flip-prev'}`}
              aria-hidden="true"
            >
              <div className={`nb-sheet-face nb-sheet-front ${flip.dir === 1 ? 'nb-page-right' : 'nb-page-left'}`}>
                <NotebookPageFace
                  item={flipFrontItem}
                  side={flip.dir === 1 ? 'right' : 'left'}
                  interactive={false}
                />
                <div className="nb-sheet-shade" />
              </div>
              <div className={`nb-sheet-face nb-sheet-back ${flip.dir === 1 ? 'nb-page-left' : 'nb-page-right'}`}>
                <NotebookPageFace
                  item={flipBackItem}
                  side={flip.dir === 1 ? 'left' : 'right'}
                  interactive={false}
                />
                <div className="nb-sheet-shade" />
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          className="nb-arrow"
          disabled={totalSpreads <= 1}
          onClick={() => turn(1)}
          aria-label="下一页"
        >
          <ChevronRight size={20} />
        </button>
      </div>

      <button type="button" className="nb-back-link" onClick={onClose}>
        Back to tree
      </button>
    </section>
  )
}
