import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { PerspectiveCamera, RoundedBox } from '@react-three/drei'
import * as THREE from 'three'
import { buildSpiralCards } from './treeMath.js'

const ATLAS_COLS = 10
const ATLAS_ROWS = 10
const TILE_W = 104
const TILE_H = 148
const PER_ATLAS = ATLAS_COLS * ATLAS_ROWS

const CARD_W = 0.46
const CARD_H = 0.60

const assetUrl = path => import.meta.env.BASE_URL + path

const GIFT_ORBS = [
  '#ea9d20', '#db3a75', '#2d98da', '#7f3ec7',
  '#2ea05b', '#ea6828', '#1d2c47', '#1d8c80',
  '#2085ba', '#3058cc', '#cc2c4e', '#4da13f',
]

const MONTH_NAMES = [
  'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE',
  'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER',
]

function monthTitle(monthKey) {
  const num = Number(monthKey.includes('-') ? monthKey.split('-')[1] : monthKey)
  return MONTH_NAMES[num - 1] || monthKey
}

function loadImg(src) {
  return new Promise(resolve => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

function useMemoryAtlases(memories) {
  const [textures, setTextures] = useState([])

  useEffect(() => {
    let alive = true
    const created = []

    async function build() {
      for (let start = 0; start < memories.length && alive; start += PER_ATLAS) {
        const slice = memories.slice(start, start + PER_ATLAS)
        const loaded = await Promise.all(slice.map(m => loadImg(assetUrl(m.thumb))))
        if (!alive) return

        const canvas = document.createElement('canvas')
        canvas.width = ATLAS_COLS * TILE_W
        canvas.height = ATLAS_ROWS * TILE_H
        const ctx = canvas.getContext('2d')

        loaded.forEach((img, idx) => {
          const x = (idx % ATLAS_COLS) * TILE_W
          const y = Math.floor(idx / ATLAS_COLS) * TILE_H

          ctx.fillStyle = '#ffffff'
          ctx.fillRect(x, y, TILE_W, TILE_H)
          ctx.strokeStyle = '#e7e7e4'
          ctx.lineWidth = 1.5
          ctx.strokeRect(x + 0.75, y + 0.75, TILE_W - 1.5, TILE_H - 1.5)

          const padX = 5
          const padTop = 5
          const padBottom = 16
          const drawW = TILE_W - padX * 2
          const drawH = TILE_H - padTop - padBottom

          ctx.fillStyle = '#e2e2de'
          ctx.fillRect(x + padX, y + padTop, drawW, drawH)

          if (img) {
            const scale = Math.max(drawW / img.width, drawH / img.height)
            const sw = drawW / scale
            const sh = drawH / scale
            ctx.drawImage(
              img,
              (img.width - sw) / 2,
              (img.height - sh) / 2,
              sw,
              sh,
              x + padX,
              y + padTop,
              drawW,
              drawH,
            )
          }

          ctx.fillStyle = '#a8a8a2'
          ctx.fillRect(x + TILE_W - 26, y + TILE_H - 9, 18, 1.5)
        })

        const tex = new THREE.CanvasTexture(canvas)
        tex.colorSpace = THREE.SRGBColorSpace
        tex.generateMipmaps = true
        tex.minFilter = THREE.LinearMipmapLinearFilter
        tex.anisotropy = 4
        created.push(tex)
        setTextures([...created])
      }
    }

    setTextures([])
    build()
    return () => {
      alive = false
      created.forEach(t => t.dispose())
    }
  }, [memories])

  return textures
}

function useShadowDisc() {
  return useMemo(() => {
    const size = 128
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2)
    grad.addColorStop(0, 'rgba(20, 22, 26, 0.22)')
    grad.addColorStop(0.5, 'rgba(20, 22, 26, 0.08)')
    grad.addColorStop(1, 'rgba(20, 22, 26, 0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
    return new THREE.CanvasTexture(canvas)
  }, [])
}

function PhotoSpiralBatch({ cards, texture, ctrlRef, hoveredCardIdxRef, treeRotRef, onPick, onHover }) {
  const meshRef = useRef()
  const geometry = useMemo(() => new THREE.PlaneGeometry(CARD_W, CARD_H), [])
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const popStates = useRef(new Float32Array(cards.length))

  useLayoutEffect(() => {
    popStates.current = new Float32Array(cards.length)
    const uvOffsets = new Float32Array(cards.length * 2)
    cards.forEach((card, i) => {
      uvOffsets.set([card.tile % ATLAS_COLS, Math.floor(card.tile / ATLAS_COLS)], i * 2)
    })
    geometry.setAttribute('tileOffset', new THREE.InstancedBufferAttribute(uvOffsets, 2))
    return () => geometry.dispose()
  }, [cards, geometry])

  // Smoothly animate BOTH spiral summon build-up (0 -> 1) and fingertip 3D card pop-out!
  useFrame((_, delta) => {
    const mesh = meshRef.current
    if (!mesh) return
    const progress = ctrlRef.current.smoothBuild ?? 1
    const activeGlobalIdx = hoveredCardIdxRef.current
    const treeRot = treeRotRef.current
    const pops = popStates.current

    for (let i = 0; i < cards.length; i++) {
      const card = cards[i]
      // Smooth reveal threshold for spiral summon animation
      const reveal = THREE.MathUtils.clamp((progress * 1.08 - card.order * 0.92) / 0.14, 0, 1)
      const easedReveal = reveal * reveal * (3 - 2 * reveal)

      const isPopped = activeGlobalIdx === card.index && easedReveal > 0.9
      pops[i] = THREE.MathUtils.damp(pops[i], isPopped ? 1 : 0, 11, delta)
      const pop = pops[i]

      if (easedReveal <= 0.001) {
        dummy.position.set(0, -10, 0)
        dummy.scale.set(0.0001, 0.0001, 0.0001)
      } else {
        const radialPush = pop * 0.72
        const r = card.radius * (0.45 + 0.55 * easedReveal) + radialPush
        const y = card.y - (1 - easedReveal) * 0.45 + pop * 0.06
        dummy.position.set(Math.sin(card.angle) * r, y, Math.cos(card.angle) * r)

        // When popped out, smoothly rotate card to face straight toward the camera!
        const baseRotY = card.angle + 0.92
        const faceCamRotY = -treeRot
        // Shortest angular interpolation
        let diff = faceCamRotY - baseRotY
        while (diff > Math.PI) diff -= Math.PI * 2
        while (diff < -Math.PI) diff += Math.PI * 2
        dummy.rotation.set(0, baseRotY + diff * pop, 0, 'YXZ')

        const sc = easedReveal * (1 + pop * 0.62)
        dummy.scale.set(sc, sc, sc)
      }
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
  })

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, undefined, cards.length]}
      frustumCulled={false}
      onClick={e => {
        if (e.delta > 5) return
        e.stopPropagation()
        onPick(cards[e.instanceId])
      }}
      onPointerMove={e => {
        e.stopPropagation()
        const card = cards[e.instanceId]
        if (card) hoveredCardIdxRef.current = card.index
        onHover({ type: 'card' })
      }}
      onPointerOut={() => {
        hoveredCardIdxRef.current = -1
        onHover(null)
      }}
    >
      <meshBasicMaterial
        key={texture ? 'tex' : 'blank'}
        color={texture ? '#ffffff' : '#efefeb'}
        map={texture || null}
        side={THREE.DoubleSide}
        toneMapped={false}
        onBeforeCompile={shader => {
          shader.vertexShader =
            'attribute vec2 tileOffset;\n' +
            shader.vertexShader.replace(
              '#include <uv_vertex>',
              `
              #include <uv_vertex>
              #ifdef USE_MAP
              vMapUv = (vec2(tileOffset.x, ${ATLAS_ROWS}.0 - 1.0 - tileOffset.y) + vMapUv) / vec2(${ATLAS_COLS}.0, ${ATLAS_ROWS}.0);
              #endif
            `,
            )
        }}
      />
    </instancedMesh>
  )
}

function FrostedGiftBox({
  month,
  index,
  total,
  position,
  rotY,
  size,
  orbColor,
  shadowTex,
  ctrlRef,
  hoveredGiftMonthRef,
  dwellBarRef,
  paused,
  onOpenMonth,
  onHover,
}) {
  const outerRef = useRef()
  const boxRef = useRef()
  const dwellRef = useRef(0)
  const triggeredRef = useRef(false)
  const [hovered, setHovered] = useState(false)
  const baseY = position[1]
  const edges = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(size, size, size)), [size])
  useEffect(() => () => edges.dispose(), [edges])

  useFrame((_, delta) => {
    const progress = ctrlRef.current.smoothBuild ?? 1
    // Gifts pop in sequentially during the last 30% of the summon spiral
    const threshold = 0.68 + (index / Math.max(1, total)) * 0.28
    const reveal = THREE.MathUtils.clamp((progress - threshold) / 0.12, 0, 1)
    const bounce = reveal < 1 ? reveal * reveal * (3 - 2 * reveal) : 1

    if (outerRef.current) {
      outerRef.current.visible = bounce > 0.01
      outerRef.current.scale.setScalar(Math.max(0.001, bounce))
    }

    const isHandHover = hoveredGiftMonthRef.current === month
    const isActiveHover = !paused && progress > 0.85 && (hovered || isHandHover)

    if (boxRef.current) {
      const target = isActiveHover ? baseY + 0.14 : baseY
      boxRef.current.position.y = THREE.MathUtils.damp(boxRef.current.position.y, target, 10, delta)
    }

    // 2-second hover dwell auto-open (works for both mouse & hand fingertip!)
    if (isActiveHover) {
      dwellRef.current += delta
      const ratio = Math.min(1, dwellRef.current / 2.0)
      if (dwellBarRef.current) {
        dwellBarRef.current.style.transform = `scaleX(${ratio})`
      }
      if (dwellRef.current >= 2.0 && !triggeredRef.current) {
        triggeredRef.current = true
        dwellRef.current = 0
        if (dwellBarRef.current) dwellBarRef.current.style.transform = 'scaleX(0)'
        setHovered(false)
        hoveredGiftMonthRef.current = null
        onHover(null)
        onOpenMonth(month)
      }
    } else {
      if (dwellRef.current > 0) {
        dwellRef.current = 0
        if (dwellBarRef.current) dwellBarRef.current.style.transform = 'scaleX(0)'
      }
      triggeredRef.current = false
    }
  })

  const ribbonColor = '#c4121b'
  const ribbonW = size * 0.11
  const pad = 0.008

  return (
    <group ref={outerRef}>
      <mesh position={[position[0], -2.47, position[2]]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={0}>
        <planeGeometry args={[size * 2.2, size * 2.2]} />
        <meshBasicMaterial map={shadowTex} transparent opacity={0.85} depthWrite={false} />
      </mesh>

      <group
        ref={boxRef}
        position={position}
        rotation={[0, rotY, 0]}
        onClick={e => {
          if (e.delta > 5) return
          e.stopPropagation()
          onOpenMonth(month)
        }}
        onPointerOver={e => {
          e.stopPropagation()
          setHovered(true)
          onHover({ type: 'gift', label: monthTitle(month) })
        }}
        onPointerOut={() => {
          setHovered(false)
          onHover(null)
        }}
      >
        <mesh renderOrder={1}>
          <sphereGeometry args={[size * 0.23, 24, 24]} />
          <meshBasicMaterial color={orbColor} transparent opacity={0.62} depthWrite={false} toneMapped={false} />
        </mesh>
        <mesh renderOrder={2}>
          <sphereGeometry args={[size * 0.30, 24, 24]} />
          <meshBasicMaterial color={orbColor} transparent opacity={0.40} depthWrite={false} toneMapped={false} />
        </mesh>
        <mesh renderOrder={2}>
          <sphereGeometry args={[size * 0.365, 24, 24]} />
          <meshBasicMaterial color={orbColor} transparent opacity={0.22} depthWrite={false} toneMapped={false} />
        </mesh>
        <mesh renderOrder={2}>
          <sphereGeometry args={[size * 0.42, 24, 24]} />
          <meshBasicMaterial color={orbColor} transparent opacity={0.10} depthWrite={false} toneMapped={false} />
        </mesh>

        <RoundedBox renderOrder={3} args={[size, size, size]} radius={0.025} smoothness={3}>
          <meshPhysicalMaterial
            color="#ebf0f6"
            transparent
            opacity={0.56}
            roughness={0.5}
            metalness={0.02}
            clearcoat={0.25}
            clearcoatRoughness={0.4}
            depthWrite={false}
          />
        </RoundedBox>

        <lineSegments geometry={edges} renderOrder={4}>
          <lineBasicMaterial color="#ffffff" transparent opacity={0.75} />
        </lineSegments>

        {[0, Math.PI / 2].map(a => (
          <group key={a} rotation={[0, a, 0]}>
            <mesh position={[0, size / 2 + pad, 0]} renderOrder={5}>
              <boxGeometry args={[ribbonW, 0.008, size + pad]} />
              <meshStandardMaterial color={ribbonColor} roughness={0.32} />
            </mesh>
            {[-1, 1].map(side => (
              <mesh key={side} position={[0, 0, side * (size / 2 + 0.004)]} renderOrder={5}>
                <boxGeometry args={[ribbonW, size + pad, 0.008]} />
                <meshStandardMaterial color={ribbonColor} roughness={0.32} />
              </mesh>
            ))}
          </group>
        ))}

        <group position={[0, size * 0.5 + 0.012, 0]}>
          <mesh renderOrder={6}>
            <sphereGeometry args={[size * 0.068, 12, 12]} />
            <meshStandardMaterial color={ribbonColor} roughness={0.3} />
          </mesh>
          {[
            { pos: [-size * 0.125, size * 0.042, 0], rot: [0.16, 0.24, 0.58] },
            { pos: [size * 0.125, size * 0.042, 0], rot: [0.16, -0.24, -0.58] },
            { pos: [0, size * 0.038, -size * 0.115], rot: [-0.58, 0.2, 0.16] },
            { pos: [0, size * 0.038, size * 0.115], rot: [0.58, -0.2, -0.16] },
          ].map((loop, idx) => (
            <mesh key={idx} position={loop.pos} rotation={loop.rot} renderOrder={6}>
              <torusGeometry args={[size * 0.115, size * 0.032, 8, 18]} />
              <meshStandardMaterial color={ribbonColor} roughness={0.3} />
            </mesh>
          ))}
        </group>
      </group>
    </group>
  )
}

function computeGiftLayouts(months) {
  const count = months.length
  return months.map((month, idx) => {
    const angle = -2.02 + (idx / Math.max(1, count - 1)) * 4.04
    const radialJitter = idx % 3 === 0 ? 0.34 : idx % 3 === 1 ? -0.14 : 0.12
    const radius = 2.74 + radialJitter
    const size = 0.56 + (idx % 3) * 0.06
    return {
      month,
      index: idx,
      total: count,
      position: [Math.sin(angle) * radius, -2.47 + size / 2, Math.cos(angle) * radius * 1.06 + 0.22],
      rotY: angle * 0.55 + (idx % 2 ? 0.24 : -0.2),
      size,
      orbColor: GIFT_ORBS[idx % GIFT_ORBS.length],
    }
  })
}

function StudioScene({ memories, months, ctrlRef, dwellBarRef, paused, onPick, onOpenMonth, onHover, reducedMotion }) {
  const treeRef = useRef()
  const camRef = useRef()
  const shadowRef = useRef()
  const { gl, size } = useThree()
  const spinVel = useRef(0)
  const treeRotRef = useRef(-0.22)
  const hoveredCardIdxRef = useRef(-1)
  const hoveredGiftMonthRef = useRef(null)
  const lastHandGiftRef = useRef(null)
  const projVec = useMemo(() => new THREE.Vector3(), [])

  const atlases = useMemoryAtlases(memories)
  const shadowTex = useShadowDisc()
  const cards = useMemo(() => buildSpiralCards(memories), [memories])
  const gifts = useMemo(() => computeGiftLayouts(months), [months])

  const batches = useMemo(() => {
    const idToIdx = new Map(memories.map((m, i) => [m.id, i]))
    const pages = Array.from({ length: Math.ceil(memories.length / PER_ATLAS) }, () => [])
    for (const card of cards) {
      const idx = idToIdx.get(card.memory.id) ?? 0
      pages[Math.floor(idx / PER_ATLAS)].push({ ...card, tile: idx % PER_ATLAS })
    }
    return pages
  }, [memories, cards])

  function projectToScreen(card) {
    const v = new THREE.Vector3(
      Math.sin(card.angle) * card.radius,
      card.y,
      Math.cos(card.angle) * card.radius,
    )
    v.applyMatrix4(treeRef.current.matrixWorld).project(camRef.current)
    const rect = gl.domElement.getBoundingClientRect()
    return {
      x: rect.left + (v.x + 1) * (rect.width / 2),
      y: rect.top + (1 - v.y) * (rect.height / 2),
      width: 110,
    }
  }

  useLayoutEffect(() => {
    const ctrl = ctrlRef.current
    // Virtual mouse click from hand pinch right at the fingertip dot!
    ctrl.clickAtHand = () => {
      if (ctrl.smoothBuild < 0.85) return false
      if (hoveredGiftMonthRef.current) {
        onOpenMonth(hoveredGiftMonthRef.current)
        return true
      }
      if (hoveredCardIdxRef.current >= 0) {
        const card = cards[hoveredCardIdxRef.current]
        if (card) {
          onPick(card.memory, projectToScreen(card))
          return true
        }
      }
      // Fallback: pick front-most card
      const rot = treeRef.current.rotation.y
      const best = cards.reduce(
        (acc, card) => {
          const score = Math.cos(card.angle + rot) - Math.abs(card.y + 0.1) * 0.25
          return score > acc.score ? { card, score } : acc
        },
        { score: -Infinity, card: null },
      )
      if (best.card) {
        onPick(best.card.memory, projectToScreen(best.card))
        return true
      }
      return false
    }
    return () => {
      ctrl.clickAtHand = null
    }
  })

  useFrame((_, delta) => {
    const ctrl = ctrlRef.current

    // Smoothly interpolate spiral summon build progress (0 -> 1)
    ctrl.smoothBuild = THREE.MathUtils.damp(ctrl.smoothBuild ?? 1, ctrl.buildProgress ?? 1, 6, delta)
    if (shadowRef.current) {
      shadowRef.current.material.opacity = 0.62 * ctrl.smoothBuild
    }

    // Spin faster while summoning so the tree visibly winds up like a ribbon
    ctrl.summonSpinBoost = THREE.MathUtils.damp(ctrl.summonSpinBoost ?? 0, 0, 4, delta)
    const handTurn = ctrl.dragging ? null : ctrl.handTurn
    const idleSpeed = paused || ctrl.dragging || reducedMotion ? 0 : 0.15
    const targetSpeed = paused
      ? 0
      : (handTurn === null ? idleSpeed : handTurn * 1.55) + ctrl.summonSpinBoost

    spinVel.current = THREE.MathUtils.damp(spinVel.current, targetSpeed, 7, delta)
    treeRef.current.rotation.y += spinVel.current * delta

    if (!paused) {
      treeRef.current.rotation.y += ctrl.dragX
      ctrl.pitch = THREE.MathUtils.clamp(ctrl.pitch + ctrl.dragY, 0.12, 0.62)
      ctrl.dragX = 0
      ctrl.dragY = 0
    }
    treeRotRef.current = treeRef.current.rotation.y

    const aspect = size.width / Math.max(1, size.height)
    const baseDist = aspect < 1 ? 15.8 / Math.max(0.65, aspect) : 13.8
    const dist = baseDist / ctrl.zoom

    camRef.current.position.x = THREE.MathUtils.damp(camRef.current.position.x, 0, 10, delta)
    camRef.current.position.y = THREE.MathUtils.damp(camRef.current.position.y, Math.sin(ctrl.pitch) * dist, 10, delta)
    camRef.current.position.z = THREE.MathUtils.damp(camRef.current.position.z, Math.cos(ctrl.pitch) * dist, 10, delta)
    camRef.current.lookAt(0, -0.15, 0)

    // Hand fingertip hover detection -> pops nearest front-facing card OR highlights nearest gift box!
    if (!paused && ctrl.pointerScreen && ctrl.smoothBuild > 0.85) {
      const rect = gl.domElement.getBoundingClientRect()
      const px = ctrl.pointerScreen.x
      const py = ctrl.pointerScreen.y

      // 1. Check frosted gift boxes first
      let bestGift = null
      let bestGiftDist = 48
      for (const g of gifts) {
        projVec.set(g.position[0], g.position[1], g.position[2]).project(camRef.current)
        const sx = rect.left + (projVec.x + 1) * (rect.width / 2)
        const sy = rect.top + (1 - projVec.y) * (rect.height / 2)
        const d = Math.hypot(sx - px, sy - py)
        if (d < bestGiftDist) {
          bestGiftDist = d
          bestGift = g.month
        }
      }

      if (bestGift) {
        hoveredGiftMonthRef.current = bestGift
        hoveredCardIdxRef.current = -1
        if (lastHandGiftRef.current !== bestGift) {
          lastHandGiftRef.current = bestGift
          onHover({ type: 'gift', label: monthTitle(bestGift) })
        }
      } else {
        hoveredGiftMonthRef.current = null
        if (lastHandGiftRef.current !== null) {
          lastHandGiftRef.current = null
          onHover(null)
        }
        // 2. Find nearest front-facing card under the fingertip dot
        const rot = treeRef.current.rotation.y
        let bestCardIdx = -1
        let bestCardDist = 46
        for (let i = 0; i < cards.length; i++) {
          const c = cards[i]
          // Only pick cards on the front half of the tree
          if (Math.cos(c.angle + rot) < -0.05) continue
          projVec
            .set(Math.sin(c.angle) * c.radius, c.y, Math.cos(c.angle) * c.radius)
            .applyMatrix4(treeRef.current.matrixWorld)
            .project(camRef.current)
          const sx = rect.left + (projVec.x + 1) * (rect.width / 2)
          const sy = rect.top + (1 - projVec.y) * (rect.height / 2)
          const d = Math.hypot(sx - px, sy - py)
          if (d < bestCardDist) {
            bestCardDist = d
            bestCardIdx = c.index
          }
        }
        hoveredCardIdxRef.current = bestCardIdx
      }
    }
  })

  return (
    <>
      <PerspectiveCamera ref={camRef} makeDefault fov={31} position={[0, 4.2, 13.8]} near={0.1} far={80} />
      <ambientLight intensity={1.9} />
      <directionalLight position={[-4, 10, 7]} intensity={2.1} color="#ffffff" />
      <directionalLight position={[6, 5, -5]} intensity={0.85} color="#f5f7fc" />

      <group ref={treeRef} rotation={[0, -0.22, 0]}>
        <mesh ref={shadowRef} position={[0, -2.48, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={0}>
          <planeGeometry args={[6.2, 6.2]} />
          <meshBasicMaterial map={shadowTex} transparent opacity={0.62} depthWrite={false} />
        </mesh>

        {batches.map((batch, idx) => (
          <PhotoSpiralBatch
            key={idx}
            cards={batch}
            texture={atlases[idx]}
            ctrlRef={ctrlRef}
            hoveredCardIdxRef={hoveredCardIdxRef}
            treeRotRef={treeRotRef}
            onPick={card => onPick(card.memory, projectToScreen(card))}
            onHover={onHover}
          />
        ))}
      </group>

      {gifts.map(g => (
        <FrostedGiftBox
          key={g.month}
          {...g}
          shadowTex={shadowTex}
          ctrlRef={ctrlRef}
          hoveredGiftMonthRef={hoveredGiftMonthRef}
          dwellBarRef={dwellBarRef}
          paused={paused}
          onOpenMonth={onOpenMonth}
          onHover={onHover}
        />
      ))}
    </>
  )
}

export function ChristmasTree3D({ ctrlRef, ...props }) {
  const dragRef = useRef(null)
  const dwellBarRef = useRef(null)
  const [hover, setHover] = useState(null)

  const releaseDrag = () => {
    dragRef.current = null
    ctrlRef.current.dragging = false
  }

  return (
    <div
      className={`canvas-shell ${hover ? 'is-pointer' : ''}`}
      onPointerDown={e => {
        if (e.button !== 0) return
        dragRef.current = [e.clientX, e.clientY]
        ctrlRef.current.dragging = true
      }}
      onPointerMove={e => {
        if (!dragRef.current) return
        const [px, py] = dragRef.current
        const dx = e.clientX - px
        const dy = e.clientY - py
        // If in summon mode (< 1), dragging with mouse also winds up the tree!
        if (ctrlRef.current.buildProgress < 1) {
          ctrlRef.current.buildProgress = Math.min(1, ctrlRef.current.buildProgress + Math.hypot(dx, dy) * 0.0018)
          ctrlRef.current.summonSpinBoost = 1.2
        } else {
          ctrlRef.current.dragX += dx * 0.0085
          ctrlRef.current.dragY += dy * 0.0038
        }
        dragRef.current = [e.clientX, e.clientY]
      }}
      onPointerUp={releaseDrag}
      onPointerLeave={releaseDrag}
      onPointerCancel={releaseDrag}
      onWheel={e => {
        ctrlRef.current.zoom = THREE.MathUtils.clamp(
          ctrlRef.current.zoom * Math.exp(-e.deltaY * 0.0012),
          0.7,
          2.2,
        )
      }}
    >
      <Canvas dpr={[1, 2]} gl={{ antialias: true, alpha: true }}>
        <StudioScene ctrlRef={ctrlRef} dwellBarRef={dwellBarRef} onHover={setHover} {...props} />
      </Canvas>
      {hover?.type === 'gift' && (
        <div className="gift-label-pill">
          <span>{hover.label}</span>
          <div className="gift-dwell-track">
            <div ref={dwellBarRef} className="gift-dwell-fill" />
          </div>
        </div>
      )}
    </div>
  )
}
