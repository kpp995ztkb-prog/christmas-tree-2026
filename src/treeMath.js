// Spiral geometry, natural-language search, and stabilized 3D MediaPipe gesture interpreter
// Anti-false-trigger protections:
// - 3D pinch distance (avoids sideways-hand false overlaps)
// - 110ms continuous hold confirmation + 650ms cooldown for pinch click
// - Open-hand-first arming (relaxed hands never click)
// - Horizontal-dominant swipe filter + 900ms cooldown
// - Steady still open-palm hold (650ms) for back/close

export function buildSpiralCards(memories) {
  if (!memories.length) return []
  const targetCount = Math.min(560, Math.max(320, memories.length))
  const turns = 8.6
  const baseRadius = 1.68
  const tipRadius = 0.16
  const baseY = -2.18
  const totalHeight = 4.92

  return Array.from({ length: targetCount }, (_, i) => {
    const progress = i / (targetCount - 1)
    const h = (1 - Math.sqrt(1 - 0.94 * progress)) / (1 - Math.sqrt(0.06))
    const angle = h * turns * Math.PI * 2
    const radius = baseRadius * (1 - h) + tipRadius
    const y = baseY + totalHeight * h

    return {
      index: i,
      order: progress,
      memory: memories[i % memories.length],
      angle,
      radius,
      y,
      h,
    }
  })
}

const dist2D = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const dist3D = (a, b) =>
  Math.hypot(a.x - b.x, a.y - b.y, ((a.z ?? 0) - (b.z ?? 0)) * 0.65)

export function interpretHands(handsList, prevPinched = false) {
  if (!handsList || !handsList.length) {
    return {
      present: false,
      twoHands: false,
      pinch: false,
      openPalm: false,
      pointing: false,
      turnSpeed: 0,
      palmX: 0.5,
      palmY: 0.5,
      cursor: null,
      circleTip: null,
    }
  }

  let pointer = handsList[0]
  const twoHands = handsList.length >= 2
  if (twoHands) {
    pointer = handsList[0][8].y < handsList[1][8].y ? handsList[0] : handsList[1]
  }

  const wrist = pointer[0]
  const middleMcp = pointer[9]
  const palmScale = Math.max(0.001, dist2D(wrist, middleMcp))

  // Use 3D distance between thumb tip (4) and index tip (8) so turning hand sideways doesn't fake a pinch
  const pinchRatio = dist3D(pointer[4], pointer[8]) / palmScale
  const pinch = pinchRatio < (prevPinched ? 0.44 : 0.29)

  const indexExt = dist2D(wrist, pointer[8]) > 1.2 * dist2D(wrist, pointer[6])
  const middleExt = dist2D(wrist, pointer[12]) > 1.2 * dist2D(wrist, pointer[10])
  const ringExt = dist2D(wrist, pointer[16]) > 1.18 * dist2D(wrist, pointer[14])
  const pinkyExt = dist2D(wrist, pointer[20]) > 1.16 * dist2D(wrist, pointer[18])

  const openPalm = !pinch && pinchRatio > 0.52 && indexExt && middleExt && ringExt && pinkyExt
  const pointing = !pinch && indexExt && (!ringExt || !pinkyExt || twoHands)

  const mirroredPalmX = 1 - middleMcp.x
  const mirroredPalmY = middleMcp.y
  const deltaFromCenter = mirroredPalmX - 0.5
  const deadzone = 0.11
  const turnSpeed =
    openPalm && Math.abs(deltaFromCenter) > deadzone
      ? Math.sign(deltaFromCenter) * Math.min(1, (Math.abs(deltaFromCenter) - deadzone) * 2.5)
      : 0

  const cursor = {
    x: 1 - pointer[8].x,
    y: pointer[8].y,
  }

  return {
    present: true,
    twoHands,
    pinch,
    openPalm,
    pointing,
    turnSpeed,
    palmX: mirroredPalmX,
    palmY: mirroredPalmY,
    cursor,
    circleTip: pointing || openPalm ? cursor : null,
  }
}

export function stepGestureState(state, hand, now) {
  let event = null
  let summonDelta = 0

  if (!hand.present) {
    return {
      pinch: false,
      pinchStart: null,
      pinchFired: false,
      lastClickAt: state.lastClickAt ?? 0,
      openPalmStart: null,
      armedUntil: 0,
      backStart: null,
      backFired: false,
      lastBackAt: state.lastBackAt ?? 0,
      lastPalmX: 0.5,
      lastPalmY: 0.5,
      swipeAnchorX: 0.5,
      swipeAnchorY: 0.5,
      swipeAnchorTime: now,
      lastSwipeAt: state.lastSwipeAt ?? 0,
      trail: [],
      summonDelta: 0,
      event: null,
    }
  }

  // 1. Open-hand-first arming (must hold open palm cleanly for 110ms to arm pinch)
  const openPalmStart = hand.openPalm ? (state.openPalmStart ?? now) : null
  const openConfirmed = openPalmStart !== null && now - openPalmStart >= 110
  const armedUntil = openConfirmed ? now + 2600 : (state.armedUntil ?? 0)
  const isArmed = now <= armedUntil

  // 2. Stabilized pinch-click: must hold pinch for 110ms + 650ms cooldown
  const pinchStart = hand.pinch ? (state.pinchStart ?? now) : null
  let pinchFired = hand.pinch ? Boolean(state.pinchFired) : false
  let lastClickAt = state.lastClickAt ?? 0

  if (
    hand.pinch &&
    !pinchFired &&
    isArmed &&
    pinchStart !== null &&
    now - pinchStart >= 110 &&
    now - lastClickAt >= 650
  ) {
    event = 'click'
    pinchFired = true
    lastClickAt = now
  }

  // 3. Steady still open-palm hold (650ms) -> back/close (won't fire while moving/rotating)
  const frameMove = Math.hypot(
    hand.palmX - (state.lastPalmX ?? hand.palmX),
    hand.palmY - (state.lastPalmY ?? hand.palmY),
  )
  const isStillOpen = hand.openPalm && frameMove < 0.018 && Math.abs(hand.turnSpeed) < 0.18
  const backStart = isStillOpen ? (state.backStart ?? now) : null
  let backFired = isStillOpen ? Boolean(state.backFired) : false
  let lastBackAt = state.lastBackAt ?? 0

  if (
    !event &&
    isStillOpen &&
    !backFired &&
    backStart !== null &&
    now - backStart >= 650 &&
    now - lastBackAt >= 900
  ) {
    event = 'back'
    backFired = true
    lastBackAt = now
  }

  // 4. Horizontal-dominant open-palm swipe (for flipping notebook pages)
  let swipeAnchorX = state.swipeAnchorX ?? hand.palmX
  let swipeAnchorY = state.swipeAnchorY ?? hand.palmY
  let swipeAnchorTime = state.swipeAnchorTime ?? now
  let lastSwipeAt = state.lastSwipeAt ?? 0

  if (!event && hand.openPalm && now - lastSwipeAt > 900) {
    const dx = hand.palmX - swipeAnchorX
    const dy = hand.palmY - swipeAnchorY
    const dt = now - swipeAnchorTime
    if (dt < 360 && Math.abs(dx) > 0.26 && Math.abs(dx) > Math.abs(dy) * 2.0) {
      event = dx > 0 ? 'swipe-right' : 'swipe-left'
      lastSwipeAt = now
      swipeAnchorX = hand.palmX
      swipeAnchorY = hand.palmY
      swipeAnchorTime = now
    } else if (dt >= 360) {
      swipeAnchorX = hand.palmX
      swipeAnchorY = hand.palmY
      swipeAnchorTime = now
    }
  } else if (!hand.openPalm) {
    swipeAnchorX = hand.palmX
    swipeAnchorY = hand.palmY
    swipeAnchorTime = now
  }

  // 5. Circular motion tracking for "Summon"
  let trail = state.trail ? [...state.trail] : []
  if (hand.circleTip) {
    trail.push({ x: hand.circleTip.x, y: hand.circleTip.y, t: now })
    if (trail.length > 14) trail = trail.slice(-14)
    if (trail.length >= 6) {
      let cx = 0
      let cy = 0
      for (const p of trail) {
        cx += p.x
        cy += p.y
      }
      cx /= trail.length
      cy /= trail.length
      const p1 = trail[trail.length - 2]
      const p2 = trail[trail.length - 1]
      const r = Math.hypot(p2.x - cx, p2.y - cy)
      if (r > 0.025) {
        let dAngle = Math.atan2(p2.y - cy, p2.x - cx) - Math.atan2(p1.y - cy, p1.x - cx)
        if (dAngle > Math.PI) dAngle -= Math.PI * 2
        if (dAngle < -Math.PI) dAngle += Math.PI * 2
        if (Math.abs(dAngle) > 0.04 && Math.abs(dAngle) < 1.2) {
          summonDelta = Math.abs(dAngle) / (Math.PI * 4.2)
        }
      }
    }
  } else {
    trail = []
  }

  return {
    pinch: hand.pinch,
    pinchStart,
    pinchFired,
    lastClickAt,
    openPalmStart,
    armedUntil,
    backStart,
    backFired,
    lastBackAt,
    lastPalmX: hand.palmX,
    lastPalmY: hand.palmY,
    swipeAnchorX,
    swipeAnchorY,
    swipeAnchorTime,
    lastSwipeAt,
    trail,
    summonDelta,
    event,
  }
}

const SEASONS = {
  spring: ['03', '04', '05'],
  '春': ['03', '04', '05'],
  '春天': ['03', '04', '05'],
  summer: ['06', '07', '08'],
  '夏': ['06', '07', '08'],
  '夏天': ['06', '07', '08'],
  autumn: ['09', '10', '11'],
  fall: ['09', '10', '11'],
  '秋': ['09', '10', '11'],
  '秋天': ['09', '10', '11'],
  winter: ['12', '01', '02'],
  '冬': ['12', '01', '02'],
  '冬天': ['12', '01', '02'],
}

const MONTHS = [
  ['01', ['january', 'jan', '1月', '一月']],
  ['02', ['february', 'feb', '2月', '二月']],
  ['03', ['march', 'mar', '3月', '三月']],
  ['04', ['april', 'apr', '4月', '四月']],
  ['05', ['may', '5月', '五月']],
  ['06', ['june', 'jun', '6月', '六月']],
  ['07', ['july', 'jul', '7月', '七月']],
  ['08', ['august', 'aug', '8月', '八月']],
  ['09', ['september', 'sep', 'sept', '9月', '九月']],
  ['10', ['october', 'oct', '10月', '十月']],
  ['11', ['november', 'nov', '11月', '十一月']],
  ['12', ['december', 'dec', '12月', '十二月']],
]

export function filterMemories(memories, rawQuery) {
  const q = (rawQuery || '').trim().toLowerCase()
  if (!q) return []
  const cleaned = q.replace(/^(find|show|search|找|查找|搜索|看看)\s*/i, '').trim()
  if (!cleaned) return memories

  if (/^(video|videos|motion|clip|movie|视频|影片)$/.test(cleaned)) {
    return memories.filter(m => m.kind === 'video')
  }
  if (/^(photo|photos|image|still|照片|图片)$/.test(cleaned)) {
    return memories.filter(m => m.kind !== 'video')
  }

  for (const [season, monthList] of Object.entries(SEASONS)) {
    if (cleaned.includes(season)) {
      return memories.filter(m => monthList.includes(m.iso.slice(5, 7)))
    }
  }

  for (const [monthCode, aliases] of MONTHS) {
    if (aliases.some(a => cleaned.includes(a))) {
      return memories.filter(m => m.iso.slice(5, 7) === monthCode)
    }
  }

  const tokens = cleaned.split(/\s+/).filter(Boolean)
  return memories.filter(m => {
    const text = [m.date, m.iso, decodeURIComponent(m.original || ''), m.kind, ...(m.tags || [])]
      .join(' ')
      .toLowerCase()
    return tokens.every(tok => text.includes(tok))
  })
}
