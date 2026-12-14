import { useEffect, useMemo, useRef, useState } from 'react'
import { Camera, PanelTop, X } from 'lucide-react'
import { ChristmasTree3D } from './components/ChristmasTree3D.jsx'
import { HandTracker } from './components/HandTracker.jsx'
import { MonthlyNotebook } from './components/MonthlyNotebook.jsx'
import { FocusPolaroid } from './components/FocusPolaroid.jsx'

const url = p => import.meta.env.BASE_URL + p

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

export default function App() {
  const [memories, setMemories] = useState(DEMO_MEMORIES)
  const [activeMonth, setActiveMonth] = useState(null)
  const [spreadIndex, setSpreadIndex] = useState(0)
  const [focused, setFocused] = useState(null)
  const [closing, setClosing] = useState(false)
  const closeTimer = useRef()

  const [cameraOn, setCameraOn] = useState(false)
  const [xhsMode, setXhsMode] = useState(true)
  const [summoningHint, setSummoningHint] = useState(true)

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
      if (resetAll) setActiveMonth(null)
      return
    }
    if (closing) return
    setClosing(true)
    closeTimer.current = setTimeout(() => {
      setFocused(null)
      setClosing(false)
      if (resetAll) setActiveMonth(null)
    }, 260)
  }

  function openMonth(ym) {
    clearTimeout(closeTimer.current)
    setClosing(false)
    setFocused(null)
    setActiveMonth(ym)
    setSpreadIndex(0)
  }

  function stepItem(dir) {
    if (closing) return
    if (focused) {
      const pool = activeMonth ? monthItems : memories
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
      if (e.target instanceof HTMLVideoElement && e.key !== 'Escape') return
      if (e.key === 'Escape' && (focused || activeMonth)) {
        e.preventDefault()
        if (focused) closeFocus()
        else if (activeMonth) openMonth(null)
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
    } else if (evt === 'click') {
      if (!focused && !activeMonth) {
        ctrlRef.current.clickAtHand?.()
        return
      }
      if (activeMonth && !focused) {
        if (pointer) {
          const el = document.elementFromPoint(pointer.x, pointer.y)
          const btn = el?.closest?.('.nb-card-btn, .nb-arrow')
          if (btn instanceof HTMLElement) {
            btn.click()
            return
          }
        }
        const leftItem = monthItems[spreadIndex * 2]
        const rightItem = monthItems[spreadIndex * 2 + 1]
        const stageEl = document.querySelector('.stage-surface')
        const midX = stageEl
          ? stageEl.getBoundingClientRect().left + stageEl.getBoundingClientRect().width / 2
          : window.innerWidth / 2
        const preferRight = pointer ? pointer.x > midX : false
        const chosen = preferRight ? (rightItem || leftItem) : (leftItem || rightItem)
        if (chosen) openFocus(chosen)
        return
      }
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
      if (ctrlRef.current.buildProgress >= 0.99) setSummoningHint(false)
    }, 250)
    return () => clearInterval(timer)
  }, [summoningHint])

  const sceneBlur = Boolean(focused && !closing)
  const sceneHide = Boolean(activeMonth)

  const stageContent = (
    <div className="stage-surface">
      <header className="top-left-header">
        <h1 className="title-block" onClick={() => openMonth(null)}>
          <span className="t-sans">Bunny’s</span>
          <span className="t-sans">christmas tree</span>
          <span className="t-serif">of 2026 moments</span>
        </h1>
      </header>

      {!xhsMode && (
        <div className="top-right-tools">
          <button type="button" className="cam-toggle-btn" onClick={() => setXhsMode(true)}>
            <PanelTop size={15} />
            <span>9:16 小红书</span>
          </button>
          {!cameraOn && (
            <button type="button" className="cam-toggle-btn" onClick={() => setCameraOn(true)}>
              <Camera size={15} />
              <span>Hand Camera</span>
            </button>
          )}
        </div>
      )}

      <HandTracker
        active={cameraOn}
        splitMode={false}
        ctrlRef={ctrlRef}
        onGesture={handleGesture}
        onClose={() => setCameraOn(false)}
      />

      {summoningHint && (
        <button
          type="button"
          className="summon-prompt"
          onClick={() => {
            ctrlRef.current.autoSummon = true
          }}
        >
          ☝️ 画圈或拖拽转出圣诞树 · 点此直接召唤
        </button>
      )}

      <div className={`scene-layer ${sceneHide ? 'is-hidden' : ''} ${sceneBlur ? 'is-blurred' : ''}`}>
        <ChristmasTree3D
          memories={memories}
          months={months}
          ctrlRef={ctrlRef}
          paused={Boolean(focused || activeMonth)}
          onPick={openFocus}
          onOpenMonth={openMonth}
          reducedMotion={reducedMotion}
        />
      </div>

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

  if (xhsMode) {
    return (
      <main className="xhs-studio-backdrop">
        <div className="split-outer-bar">
          <button type="button" className="split-ctrl-btn" onClick={() => setCameraOn(v => !v)}>
            <Camera size={14} />
            <span>{cameraOn ? '关闭摄像头' : '开启手势摄像头'}</span>
          </button>
          <button type="button" className="split-ctrl-btn" onClick={() => setXhsMode(false)}>
            <PanelTop size={14} />
            <span>切换宽屏</span>
          </button>
        </div>

        <div className="xhs-frame">{stageContent}</div>

        <div className="split-tip">
          小红书 9:16 竖屏录屏：Shift + ⌘ + 5 框选中间画框即可直出
        </div>
      </main>
    )
  }

  return <main className="gallery-root">{stageContent}</main>
}
