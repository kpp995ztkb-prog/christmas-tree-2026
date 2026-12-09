import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Camera, ChevronLeft, ChevronRight, Mic, PanelTop, Play, X } from 'lucide-react'
import { ChristmasTree3D } from './ChristmasTree3D.jsx'
import { HandTracker } from './HandTracker.jsx'
import { filterMemories } from './treeMath.js'
import './App.css'

const url = p => import.meta.env.BASE_URL + p

const MONTH_UPPER = [
  'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE',
  'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER',
]

// Built-in 2026 demo album (36 memories across 12 months, including a playable video)
const DEMO_MEMORIES = Array.from({ length: 36 }, (_, i) => {
  const m = Math.floor(i / 3) + 1
  const mm = String(m).padStart(2, '0')
  const dd = String(5 + (i % 3) * 9).padStart(2, '0')
  const img = `demo/${String((i % 12) + 1).padStart(2, '0')}.jpg`
  const video = i === 33 ? 'demo/winter.mp4' : undefined
  return {
    id: `demo-${i}`,
    kind: video ? 'video' : 'photo',
    src: img,
    thumb: img,
    playback: video,
    date: `${dd}.${mm}.2026`,
    iso: `2026-${mm}-${dd}`,
  }
})

function formatMonthHeading(monthKey) {
  const num = Number(monthKey.includes('-') ? monthKey.split('-')[1] : monthKey)
  return MONTH_UPPER[num - 1] || monthKey
}

function FocusPolaroid({ memory, origin, closing }) {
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

function MonthlyNotebook({ month, items, spreadIndex, onSpread, onSelect, onClose }) {
  const totalSpreads = Math.max(1, Math.ceil(items.length / 2))
  const [flip, setFlip] = useState(null) // { from, to, dir: 1 | -1 }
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

  // Sync if spreadIndex was changed externally (e.g. keyboard arrow or hand swipe)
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

  // Always show rich stacked leaves on both sides for infinite-loop feel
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

          {/* Real 3D double-sided turning sheet */}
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

function SearchOverlay({ query, matches, onSelect, onClose }) {
  return (
    <section
      className="search-overlay"
      aria-label="搜索结果"
      onClick={e => {
        if (e.currentTarget === e.target) onClose()
      }}
    >
      {matches.length ? (
        <div className="search-polaroid-grid">
          {matches.slice(0, 8).map(item => (
            <button
              key={item.id}
              type="button"
              className="grid-polaroid"
              onClick={e => {
                const r = e.currentTarget.getBoundingClientRect()
                onSelect(item, { x: r.x + r.width / 2, y: r.y + r.height / 2, width: r.width })
              }}
            >
              <div className="grid-polaroid-media">
                <img draggable={false} src={url(item.src)} alt={item.date} />
                {item.kind === 'video' && (
                  <span className="play-badge">
                    <Play size={12} fill="currentColor" />
                  </span>
                )}
              </div>
              <span className="grid-polaroid-date">{item.date}</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="search-empty-pill">
          No memories matched “{query}”. Try “find Summer”, “April”, or “video”.
        </div>
      )}
    </section>
  )
}

function App() {
  const [memories, setMemories] = useState(DEMO_MEMORIES)
  const [activeMonth, setActiveMonth] = useState(null)
  const [spreadIndex, setSpreadIndex] = useState(0)
  const [focused, setFocused] = useState(null)
  const [closing, setClosing] = useState(false)
  const closeTimer = useRef()

  const [cameraOn, setCameraOn] = useState(false)
  const [splitMode, setSplitMode] = useState(false)
  const [searchEditing, setSearchEditing] = useState(false)
  const [draftQuery, setDraftQuery] = useState('')
  const [activeQuery, setActiveQuery] = useState('')
  const [listening, setListening] = useState(false)
  const inputRef = useRef()
  const recRef = useRef(null)

  const [reducedMotion, setReducedMotion] = useState(() =>
    matchMedia('(prefers-reduced-motion: reduce)').matches,
  )

  const ctrlRef = useRef({
    handTurn: null,
    zoom: 1,
    dragX: 0,
    dragY: 0,
    pitch: 0.30,
    buildProgress: 0,
    smoothBuild: 0,
    summonSpinBoost: 0,
    pointerScreen: null,
  })
  const [summoningHint, setSummoningHint] = useState(true)

  const byMonth = useMemo(() => {
    const map = new Map()
    for (const m of memories) {
      const mm = m.iso.slice(5, 7)
      if (!map.has(mm)) map.set(mm, [])
      map.get(mm).push(m)
    }
    return new Map([...map.entries()].sort((a, b) => a[0].localeCompare(b[0])))
  }, [memories])

  const months = useMemo(() => [...byMonth.keys()], [byMonth])
  const monthItems = activeMonth ? byMonth.get(activeMonth) ?? [] : []
  const totalSpreads = Math.max(1, Math.ceil(monthItems.length / 2))
  const searchMatches = useMemo(
    () => (activeQuery ? filterMemories(memories, activeQuery) : []),
    [memories, activeQuery],
  )
  const focusedMemory = focused ? memories.find(m => m.id === focused.id) : null

  useEffect(() => {
    const ac = new AbortController()
    fetch(url('memories.json'), { signal: ac.signal, cache: 'no-cache' })
      .then(r => r.json())
      .then(data => {
        if (Array.isArray(data) && data.length) setMemories(data)
      })
      .catch(() => {})

    const mq = matchMedia('(prefers-reduced-motion: reduce)')
    const onMq = e => setReducedMotion(e.matches)
    mq.addEventListener('change', onMq)
    return () => {
      ac.abort()
      clearTimeout(closeTimer.current)
      mq.removeEventListener('change', onMq)
      recRef.current?.stop?.()
    }
  }, [])

  function openFocus(memory, origin) {
    clearTimeout(closeTimer.current)
    setClosing(false)
    setFocused({ id: memory.id, origin })
  }

  function closeFocus(resetAll = false) {
    if (!focused || reducedMotion) {
      setFocused(null)
      if (resetAll) {
        setActiveMonth(null)
        setActiveQuery('')
      }
      return
    }
    if (closing) return
    setClosing(true)
    closeTimer.current = setTimeout(() => {
      setFocused(null)
      setClosing(false)
      if (resetAll) {
        setActiveMonth(null)
        setActiveQuery('')
      }
    }, 260)
  }

  function openMonth(ym) {
    clearTimeout(closeTimer.current)
    setClosing(false)
    setFocused(null)
    setActiveQuery('')
    setSearchEditing(false)
    setActiveMonth(ym)
    setSpreadIndex(0)
  }

  function clearSearch() {
    setActiveQuery('')
    setDraftQuery('')
    setSearchEditing(false)
    setListening(false)
    recRef.current?.stop?.()
  }

  function submitSearch(text) {
    const q = text.trim()
    if (!q) {
      clearSearch()
      return
    }
    setActiveMonth(null)
    setFocused(null)
    setActiveQuery(q)
    setDraftQuery(q)
    setSearchEditing(false)
  }

  function triggerTalk() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition
    if (SpeechRec && !listening) {
      try {
        const rec = new SpeechRec()
        rec.lang = navigator.language?.startsWith('zh') ? 'zh-CN' : 'en-US'
        rec.interimResults = true
        rec.onstart = () => setListening(true)
        rec.onresult = e => {
          const text = Array.from(e.results).map(r => r[0].transcript).join('')
          setDraftQuery(text)
          if (e.results[0]?.isFinal) submitSearch(text)
        }
        rec.onerror = () => {
          setListening(false)
          setSearchEditing(true)
          setTimeout(() => inputRef.current?.focus(), 0)
        }
        rec.onend = () => setListening(false)
        recRef.current = rec
        rec.start()
        setSearchEditing(true)
        return
      } catch {
        // Fallback to keyboard input
      }
    }
    setSearchEditing(true)
    setTimeout(() => inputRef.current?.focus(), 0)
  }

  function stepItem(dir) {
    if (closing) return
    if (focused) {
      const pool = activeQuery ? searchMatches : activeMonth ? monthItems : memories
      if (!pool.length) return
      const cur = pool.findIndex(m => m.id === focused.id)
      const next = (cur + dir + pool.length) % pool.length
      if (activeMonth) setSpreadIndex(Math.floor(next / 2))
      openFocus(pool[next])
    } else if (activeMonth) {
      setSpreadIndex(i => (i + dir + totalSpreads) % totalSpreads)
    }
  }

  useEffect(() => {
    const onKey = e => {
      if (e.target instanceof HTMLInputElement) {
        if (e.key === 'Escape') {
          e.preventDefault()
          setSearchEditing(false)
        }
        return
      }
      if (e.target instanceof HTMLVideoElement && e.key !== 'Escape') return
      if (e.key === 'Escape' && (focused || activeMonth || activeQuery)) {
        e.preventDefault()
        if (focused) closeFocus()
        else if (activeMonth) openMonth(null)
        else if (activeQuery) clearSearch()
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        if (!focused && !activeMonth) return
        e.preventDefault()
        stepItem(e.key === 'ArrowLeft' ? -1 : 1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  function handleGesture(evt, pointer) {
    if (evt === 'back') {
      if (focused) closeFocus(true)
      else if (activeMonth) openMonth(null)
      else if (activeQuery) clearSearch()
    } else if (evt === 'click') {
      // 1. On main 3D tree: pinch clicks hovered card or hovered gift box
      if (!focused && !activeMonth && !activeQuery) {
        ctrlRef.current.clickAtHand?.()
        return
      }
      // 2. Inside Monthly Notebook (after clicking a gift box):
      //    Pinching ALWAYS opens/plays the photo or video cleanly, never accidentally closes the book!
      if (activeMonth && !focused) {
        if (pointer) {
          const el = document.elementFromPoint(pointer.x, pointer.y)
          const btn = el?.closest?.('.nb-card-btn, .nb-arrow')
          if (btn instanceof HTMLElement) {
            btn.click()
            return
          }
        }
        // Fallback: open left or right page of current spread based on cursor X (or whichever page exists)
        const leftItem = monthItems[spreadIndex * 2]
        const rightItem = monthItems[spreadIndex * 2 + 1]
        const stageEl = document.querySelector('.stage-surface')
        const midX = stageEl ? stageEl.getBoundingClientRect().left + stageEl.getBoundingClientRect().width / 2 : window.innerWidth / 2
        const preferRight = pointer ? pointer.x > midX : false
        const chosen = preferRight ? (rightItem || leftItem) : (leftItem || rightItem)
        if (chosen) openFocus(chosen)
        return
      }
      // 3. Inside Search Grid: pinch opens hovered card (or first result)
      if (activeQuery && !focused) {
        if (pointer) {
          const el = document.elementFromPoint(pointer.x, pointer.y)
          const card = el?.closest?.('.grid-polaroid')
          if (card instanceof HTMLElement) {
            card.click()
            return
          }
        }
        if (searchMatches[0]) openFocus(searchMatches[0])
        return
      }
      // 4. Inside Focused Polaroid Video: pinch toggles play / pause
      if (focused) {
        const vid = document.querySelector('.focus-media video')
        if (vid instanceof HTMLVideoElement) {
          if (vid.paused) vid.play().catch(() => {})
          else vid.pause()
        }
      }
    } else if (evt === 'swipe-left' && (activeMonth || focused)) {
      stepItem(1)
    } else if (evt === 'swipe-right' && (activeMonth || focused)) {
      stepItem(-1)
    }
  }

  useEffect(() => {
    if (!summoningHint) return
    const timer = setInterval(() => {
      if (ctrlRef.current.buildProgress >= 0.99) {
        setSummoningHint(false)
      }
    }, 250)
    return () => clearInterval(timer)
  }, [summoningHint])

  function toggleSplitMode() {
    setSplitMode(prev => {
      const next = !prev
      if (next) {
        setCameraOn(true)
        ctrlRef.current.buildProgress = 0
        ctrlRef.current.smoothBuild = 0
        setSummoningHint(true)
      }
      return next
    })
  }

  const sceneBlur = Boolean((focused && !closing) || activeQuery)
  const sceneHide = Boolean(activeMonth)

  const treeStageContent = (
    <div className="stage-surface">
      {/* Top-Left Editorial Header & Talk Anything */}
      <header className="top-left-header">
        <h1 className="title-block" onClick={() => { openMonth(null); clearSearch() }}>
          <span className="t-sans">i vibecoded a</span>
          <span className="t-sans">christmas tree</span>
          <span className="t-serif">from my 2026 stories</span>
        </h1>

        <div className="talk-area">
          {searchEditing ? (
            <form
              className="talk-form"
              onSubmit={e => {
                e.preventDefault()
                submitSearch(draftQuery)
              }}
            >
              <span className={`crimson-dot ${listening ? 'is-pulsing' : ''}`} />
              <input
                ref={inputRef}
                type="text"
                className="talk-input"
                value={draftQuery}
                placeholder='Try "find Summer", "April", "video"...'
                onChange={e => setDraftQuery(e.target.value)}
                onBlur={() => {
                  if (!draftQuery.trim()) setSearchEditing(false)
                }}
              />
              {draftQuery && (
                <button type="button" className="mini-clear" onClick={clearSearch} aria-label="清除搜索">
                  <X size={13} />
                </button>
              )}
            </form>
          ) : (
            <div className="talk-row">
              <button type="button" className="talk-btn" onClick={triggerTalk}>
                <span className={`crimson-dot ${listening ? 'is-pulsing' : ''}`} />
                <span>{activeQuery ? `"${activeQuery}"` : 'Talk anything'}</span>
                {listening && <Mic size={12} className="mic-icon" />}
              </button>
              {activeQuery && (
                <button type="button" className="mini-clear" onClick={clearSearch} aria-label="退出搜索">
                  <X size={13} />
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Top-Right Toolbar (Normal Mode Only) */}
      {!splitMode && (
        <div className="top-right-tools">
          <button type="button" className="cam-toggle-btn" onClick={toggleSplitMode}>
            <PanelTop size={15} />
            <span>9:16 上下分屏</span>
          </button>
          {!cameraOn && (
            <button type="button" className="cam-toggle-btn" onClick={() => setCameraOn(true)}>
              <Camera size={15} />
              <span>Hand Camera</span>
            </button>
          )}
        </div>
      )}

      {!splitMode && (
        <HandTracker
          active={cameraOn}
          splitMode={false}
          ctrlRef={ctrlRef}
          onGesture={handleGesture}
          onClose={() => setCameraOn(false)}
        />
      )}

      {/* Subtle Gesture Legend when Camera is Active in Normal Mode */}
      {cameraOn && !splitMode && (
        <div className="gesture-legend" aria-label="手势说明">
          <span>☝️ 画圈：召唤生长</span>
          <span>✋ 张掌左右移：旋转</span>
          <span>👉 指尖悬停：卡片弹出</span>
          <span>👌 先张手再捏合：点击</span>
        </div>
      )}

      {summoningHint && (
        <div className="summon-prompt">
          ☝️ 伸出食指在空中画圈（或鼠标拖拽画圈），把圣诞树慢慢转出来
        </div>
      )}

      {/* Stage 1: Full-Bleed 3D Photo Tree + 12 Frosted Glass Gifts */}
      <div className={`scene-layer ${sceneHide ? 'is-hidden' : ''} ${sceneBlur ? 'is-blurred' : ''}`}>
        <ChristmasTree3D
          memories={memories}
          months={months}
          ctrlRef={ctrlRef}
          paused={Boolean(focused || activeMonth || activeQuery)}
          onPick={openFocus}
          onOpenMonth={openMonth}
          reducedMotion={reducedMotion}
        />
      </div>

      {/* Stage 2: 3D Stacked-Page Monthly Notebook */}
      {activeMonth && (
        <div className={focused ? 'is-dimmed' : ''}>
          <MonthlyNotebook
            month={activeMonth}
            items={monthItems}
            spreadIndex={spreadIndex}
            onSpread={setSpreadIndex}
            onSelect={openFocus}
            onClose={() => openMonth(null)}
          />
        </div>
      )}

      {/* Stage 3: Voice / Text Search Floating 4x2 Polaroid Grid */}
      {activeQuery && !activeMonth && (
        <div className={focused ? 'is-dimmed' : ''}>
          <SearchOverlay
            query={activeQuery}
            matches={searchMatches}
            onSelect={openFocus}
            onClose={clearSearch}
          />
        </div>
      )}

      {/* Stage 4: Focused Tall Polaroid Card (Photo + Video) */}
      {focusedMemory && (
        <section
          className="focus-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="回忆详情"
          onClick={e => {
            if (e.currentTarget === e.target) closeFocus()
          }}
        >
          <div className="focus-frame-wrap">
            <button type="button" className="focus-close-btn" onClick={() => closeFocus()} aria-label="关闭">
              <X size={16} />
            </button>
            <FocusPolaroid
              key={focusedMemory.id}
              memory={focusedMemory}
              origin={focused.origin}
              closing={closing}
            />
          </div>
        </section>
      )}
    </div>
  )

  if (splitMode) {
    return (
      <main className="split-studio-backdrop">
        <div className="split-outer-bar">
          <button type="button" className="split-ctrl-btn" onClick={toggleSplitMode}>
            <X size={14} />
            <span>退出分屏</span>
          </button>
        </div>

        <div className="split-phone-frame">
          <div className="split-top-cam">
            <HandTracker
              active={cameraOn}
              splitMode
              ctrlRef={ctrlRef}
              onGesture={handleGesture}
              onClose={() => setCameraOn(false)}
            />
          </div>
          <div className="split-bottom-tree">{treeStageContent}</div>
        </div>

        <div className="split-tip">
          Mac 录屏：按 Shift + ⌘ + 5 框选中间 9:16 画面即可一镜到底直出成片
        </div>
      </main>
    )
  }

  return <main className="gallery-root">{treeStageContent}</main>
}

createRoot(document.getElementById('root')).render(<App />)
