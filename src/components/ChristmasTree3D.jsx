import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { PerspectiveCamera, RoundedBox } from '@react-three/drei'
import * as THREE from 'three'
import { buildSpiralCards } from '../utils/treeMath.js'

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

function useGlowTexture(innerColor = 'rgba(255,250,235,1)', midColor = 'rgba(255,220,150,0.45)') {
  return useMemo(() => {
    const size = 128
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    g.addColorStop(0, innerColor)
    g.addColorStop(0.28, midColor)
    g.addColorStop(1, 'rgba(255, 220, 150, 0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
    return new THREE.CanvasTexture(canvas)
  }, [innerColor, midColor])
}

function useFlareTexture() {
  return useMemo(() => {
    const w = 256
    const h = 64
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    const gx = ctx.createLinearGradient(0, 0, w, 0)
    gx.addColorStop(0, 'rgba(255,244,210,0)')
    gx.addColorStop(0.35, 'rgba(255,240,196,0.28)')
    gx.addColorStop(0.5, 'rgba(255,252,240,0.92)')
    gx.addColorStop(0.65, 'rgba(255,240,196,0.28)')
    gx.addColorStop(1, 'rgba(255,244,210,0)')
    ctx.fillStyle = gx
    ctx.fillRect(0, 0, w, h)
    // Vertical soft falloff mask
    ctx.globalCompositeOperation = 'destination-in'
    const gy = ctx.createLinearGradient(0, 0, 0, h)
    gy.addColorStop(0, 'rgba(0,0,0,0)')
    gy.addColorStop(0.5, 'rgba(0,0,0,1)')
    gy.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = gy
    ctx.fillRect(0, 0, w, h)
    return new THREE.CanvasTexture(canvas)
  }, [])
}

// Rich 2-layer winter snow: crisp falling snowflakes + dreamy soft foreground bokeh orbs
function WinterSnow({ reducedMotion }) {
  const fineRef = useRef()
  const bokehRef = useRef()
  const fineCount = 460
  const bokehCount = 70
  const crispTex = useGlowTexture('rgba(255,255,255,1)', 'rgba(220,238,255,0.62)')
  const bokehTex = useGlowTexture('rgba(230,242,255,0.68)', 'rgba(185,215,255,0.34)')

  const fine = useMemo(() => {
    const pos = new Float32Array(fineCount * 3)
    const spd = new Float32Array(fineCount * 2)
    for (let i = 0; i < fineCount; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 19
      pos[i * 3 + 1] = (Math.random() - 0.5) * 13
      pos[i * 3 + 2] = (Math.random() - 0.5) * 14 - 1.5
      spd[i * 2] = 0.28 + Math.random() * 0.42
      spd[i * 2 + 1] = Math.random() * Math.PI * 2
    }
    return { pos, spd }
  }, [])

  const bokeh = useMemo(() => {
    const pos = new Float32Array(bokehCount * 3)
    const spd = new Float32Array(bokehCount * 2)
    for (let i = 0; i < bokehCount; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 17
      pos[i * 3 + 1] = (Math.random() - 0.5) * 12
      pos[i * 3 + 2] = (Math.random() - 0.5) * 10 + 1.5
      spd[i * 2] = 0.18 + Math.random() * 0.28
      spd[i * 2 + 1] = Math.random() * Math.PI * 2
    }
    return { pos, spd }
  }, [])

  useFrame((state, delta) => {
    if (reducedMotion) return
    const t = state.clock.elapsedTime
    const stepLayer = (ref, count, spd, sway) => {
      if (!ref.current) return
      const attr = ref.current.geometry.attributes.position
      const arr = attr.array
      for (let i = 0; i < count; i++) {
        arr[i * 3 + 1] -= spd[i * 2] * delta
        arr[i * 3] += Math.sin(t * 0.75 + spd[i * 2 + 1]) * sway * delta
        if (arr[i * 3 + 1] < -5.8) {
          arr[i * 3 + 1] = 6.5
          arr[i * 3] = (Math.random() - 0.5) * 18
        }
      }
      attr.needsUpdate = true
    }
    stepLayer(fineRef, fineCount, fine.spd, 0.16)
    stepLayer(bokehRef, bokehCount, bokeh.spd, 0.22)
  })

  return (
    <group>
      <points ref={fineRef} frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[fine.pos, 3]} />
        </bufferGeometry>
        <pointsMaterial
          map={crispTex}
          size={0.23}
          transparent
          opacity={0.88}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
      <points ref={bokehRef} frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[bokeh.pos, 3]} />
        </bufferGeometry>
        <pointsMaterial
          map={bokehTex}
          size={0.62}
          transparent
          opacity={0.38}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </group>
  )
}

function useRibbonGlowTexture() {
  return useMemo(() => {
    const w = 128
    const h = 64
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    // Soft glowing ribbon cross-section (bright core in center Y, soft bloom falloff to top/bottom)
    const gy = ctx.createLinearGradient(0, 0, 0, h)
    gy.addColorStop(0, 'rgba(180, 220, 255, 0)')
    gy.addColorStop(0.25, 'rgba(205, 232, 255, 0.35)')
    gy.addColorStop(0.5, 'rgba(255, 253, 244, 1)')
    gy.addColorStop(0.75, 'rgba(205, 232, 255, 0.35)')
    gy.addColorStop(1, 'rgba(180, 220, 255, 0)')
    ctx.fillStyle = gy
    ctx.fillRect(0, 0, w, h)
    // Taper alpha smoothly from tail (left=0) to blazing head (right=1)
    ctx.globalCompositeOperation = 'destination-in'
    const gx = ctx.createLinearGradient(0, 0, w, 0)
    gx.addColorStop(0, 'rgba(0,0,0,0)')
    gx.addColorStop(0.35, 'rgba(0,0,0,0.45)')
    gx.addColorStop(0.88, 'rgba(0,0,0,1)')
    gx.addColorStop(1, 'rgba(0,0,0,0.95)')
    ctx.fillStyle = gx
    ctx.fillRect(0, 0, w, h)
    return new THREE.CanvasTexture(canvas)
  }, [])
}

// Volumetric glowing magic spiral ribbon + dense luminous stardust that rises with the tree
// and gracefully fades away once the top star ignites
function MagicSummonEffect({ ctrlRef }) {
  const dustRef = useRef()
  const tipCoreRef = useRef()
  const tipHaloRef = useRef()
  const outerRibbonRef = useRef()
  const innerRibbonRef = useRef()
  const fadeRef = useRef(0)

  const dustCount = 240
  const segs = 90
  const glowTex = useGlowTexture('rgba(255,254,248,1)', 'rgba(195,228,255,0.58)')
  const ribbonTex = useRibbonGlowTexture()

  const { outerGeo, innerGeo, dustPositions, dustSeeds } = useMemo(() => {
    const makeStripGeo = () => {
      const geo = new THREE.BufferGeometry()
      const pos = new Float32Array(segs * 2 * 3)
      const uvs = new Float32Array(segs * 2 * 2)
      const indices = []
      for (let i = 0; i < segs; i++) {
        const u = i / (segs - 1)
        uvs[i * 4] = u
        uvs[i * 4 + 1] = 0
        uvs[i * 4 + 2] = u
        uvs[i * 4 + 3] = 1
        if (i < segs - 1) {
          const a = i * 2
          const b = a + 1
          const c = a + 2
          const d = a + 3
          indices.push(a, b, c, b, d, c)
        }
      }
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
      geo.setIndex(indices)
      return geo
    }

    const dp = new Float32Array(dustCount * 3)
    const ds = new Float32Array(dustCount * 3)
    for (let i = 0; i < dustCount; i++) {
      ds[i * 3] = Math.random()                     // trail lag 0..1
      ds[i * 3 + 1] = (Math.random() - 0.5) * 0.58  // radial spread
      ds[i * 3 + 2] = (Math.random() - 0.5) * 0.42  // vertical spread
    }
    return { outerGeo: makeStripGeo(), innerGeo: makeStripGeo(), dustPositions: dp, dustSeeds: ds }
  }, [])

  useEffect(() => () => {
    outerGeo.dispose()
    innerGeo.dispose()
  }, [outerGeo, innerGeo])

  const spiralPoint = progress => {
    const p = THREE.MathUtils.clamp(progress, 0, 1)
    const h = (1 - Math.sqrt(1 - 0.94 * p)) / (1 - Math.sqrt(0.06))
    const angle = h * 8.6 * Math.PI * 2
    const radius = 1.68 * (1 - h) + 0.16 + 0.34 // wraps clearly outside photo cards
    const y = -2.18 + 4.92 * h
    return [Math.sin(angle) * radius, y, Math.cos(angle) * radius]
  }

  const updateRibbonStrip = (geo, progress, span, halfWidth) => {
    const attr = geo.attributes.position
    const arr = attr.array
    for (let i = 0; i < segs; i++) {
      const frac = i / (segs - 1)
      const p = Math.max(0, progress - (1 - frac) * span)
      const [x, y, z] = spiralPoint(p)
      // Taper width smoothly from thin tail to bold luminous head
      const w = halfWidth * (0.2 + 0.8 * Math.pow(frac, 0.7))
      // Radial outward + vertical tilt so ribbon is visible from every angle
      const len = Math.max(0.001, Math.hypot(x, z))
      const rx = (x / len) * w * 0.55
      const rz = (z / len) * w * 0.55
      const ry = w * 0.85

      arr[i * 6] = x - rx
      arr[i * 6 + 1] = y - ry
      arr[i * 6 + 2] = z - rz
      arr[i * 6 + 3] = x + rx
      arr[i * 6 + 4] = y + ry
      arr[i * 6 + 5] = z + rz
    }
    attr.needsUpdate = true
  }

  useFrame((state, delta) => {
    const progress = ctrlRef.current.smoothBuild ?? 1
    // Visible while summoning (0.01 .. 0.985), gracefully fades away once star lights up!
    const targetVis = progress > 0.01 && progress < 0.985 ? 1 : 0
    fadeRef.current = THREE.MathUtils.damp(fadeRef.current, targetVis, targetVis ? 8 : 3.0, delta)
    const vis = fadeRef.current

    if (outerRibbonRef.current && innerRibbonRef.current) {
      outerRibbonRef.current.visible = vis > 0.01
      innerRibbonRef.current.visible = vis > 0.01
      outerRibbonRef.current.material.opacity = vis * 0.82
      innerRibbonRef.current.material.opacity = vis * 0.98
      if (vis > 0.01) {
        updateRibbonStrip(outerGeo, progress, 0.34, 0.24)
        updateRibbonStrip(innerGeo, progress, 0.32, 0.065)
      }
    }

    if (dustRef.current) {
      dustRef.current.visible = vis > 0.01
      dustRef.current.material.opacity = vis * 0.92
      if (vis > 0.01) {
        const attr = dustRef.current.geometry.attributes.position
        const arr = attr.array
        const t = state.clock.elapsedTime
        for (let i = 0; i < dustCount; i++) {
          const lag = dustSeeds[i * 3] * 0.38
          const rJit = dustSeeds[i * 3 + 1]
          const yJit = dustSeeds[i * 3 + 2]
          const p = Math.max(0, progress - lag)
          const [x, y, z] = spiralPoint(p)
          const drift = Math.sin(t * 2.6 + i) * 0.08
          arr[i * 3] = x + rJit + drift
          arr[i * 3 + 1] = y + yJit - lag * 0.35
          arr[i * 3 + 2] = z + rJit * 0.8 - drift
        }
        attr.needsUpdate = true
      }
    }

    if (tipCoreRef.current && tipHaloRef.current) {
      tipCoreRef.current.visible = vis > 0.01
      tipHaloRef.current.visible = vis > 0.01
      tipCoreRef.current.material.opacity = vis * 1.0
      tipHaloRef.current.material.opacity = vis * 0.72
      if (vis > 0.01) {
        const [x, y, z] = spiralPoint(progress)
        tipCoreRef.current.position.set(x, y, z)
        tipHaloRef.current.position.set(x, y, z)
        const pulse = 1 + Math.sin(state.clock.elapsedTime * 8) * 0.14
        tipCoreRef.current.scale.set(0.65 * pulse, 0.65 * pulse, 1)
        tipHaloRef.current.scale.set(1.85 * pulse, 1.85 * pulse, 1)
      }
    }
  })

  return (
    <group>
      {/* Wide soft volumetric bloom ribbon */}
      <mesh ref={outerRibbonRef} geometry={outerGeo} frustumCulled={false} renderOrder={12}>
        <meshBasicMaterial
          map={ribbonTex}
          color="#d8ecff"
          transparent
          opacity={0}
          side={THREE.DoubleSide}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* Blazing bright core ribbon */}
      <mesh ref={innerRibbonRef} geometry={innerGeo} frustumCulled={false} renderOrder={13}>
        <meshBasicMaterial
          map={ribbonTex}
          color="#ffffff"
          transparent
          opacity={0}
          side={THREE.DoubleSide}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* Dense shimmering stardust trail */}
      <points ref={dustRef} frustumCulled={false} renderOrder={14}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[dustPositions, 3]} />
        </bufferGeometry>
        <pointsMaterial
          map={glowTex}
          color="#eef6ff"
          size={0.28}
          transparent
          opacity={0}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>

      {/* Comet head bright core + outer bloom halo */}
      <sprite ref={tipHaloRef} renderOrder={14}>
        <spriteMaterial
          map={glowTex}
          color="#bfe0ff"
          transparent
          opacity={0}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </sprite>
      <sprite ref={tipCoreRef} renderOrder={15}>
        <spriteMaterial
          map={glowTex}
          color="#ffffff"
          transparent
          opacity={0}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </sprite>
    </group>
  )
}

// Radiant faceted warm-gold 5-pointed star that lights up at the tree apex once summon finishes
function TopStar({ ctrlRef }) {
  const groupRef = useRef()
  const starMeshRef = useRef()
  const haloRef = useRef()
  const flareRef = useRef()
  const litRef = useRef(0)
  const flashRef = useRef(0)
  const hasIgnitedRef = useRef(false)

  const glowTex = useGlowTexture('rgba(255,248,215,1)', 'rgba(255,205,105,0.48)')
  const flareTex = useFlareTexture()

  const starGeo = useMemo(() => {
    const shape = new THREE.Shape()
    const outerR = 0.34
    const innerR = 0.145
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outerR : innerR
      const a = Math.PI / 2 + (i * Math.PI) / 5
      const x = Math.cos(a) * r
      const y = Math.sin(a) * r
      if (i === 0) shape.moveTo(x, y)
      else shape.lineTo(x, y)
    }
    shape.closePath()
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.08,
      bevelEnabled: true,
      bevelSize: 0.025,
      bevelThickness: 0.03,
      bevelSegments: 2,
    })
    geo.center()
    return geo
  }, [])

  useEffect(() => () => starGeo.dispose(), [starGeo])

  useFrame((state, delta) => {
    const progress = ctrlRef.current.smoothBuild ?? 1
    const ready = progress >= 0.94

    if (ready && !hasIgnitedRef.current) {
      hasIgnitedRef.current = true
      flashRef.current = 1.0 // Trigger golden ignition flare burst
    } else if (progress < 0.5) {
      hasIgnitedRef.current = false
    }

    litRef.current = THREE.MathUtils.damp(litRef.current, ready ? 1 : 0, 5.5, delta)
    flashRef.current = THREE.MathUtils.damp(flashRef.current, 0, 2.4, delta)

    const lit = litRef.current
    const flash = flashRef.current

    if (groupRef.current) {
      groupRef.current.visible = lit > 0.01
      const scale = lit * (1 + flash * 0.25)
      groupRef.current.scale.setScalar(Math.max(0.001, scale))
    }

    if (starMeshRef.current) {
      starMeshRef.current.rotation.y = Math.sin(state.clock.elapsedTime * 0.8) * 0.22
      starMeshRef.current.material.emissiveIntensity = 0.65 + flash * 1.4 + Math.sin(state.clock.elapsedTime * 2.4) * 0.12
    }

    if (haloRef.current) {
      const haloScale = 1.45 + flash * 1.4 + Math.sin(state.clock.elapsedTime * 2.1) * 0.08
      haloRef.current.scale.set(haloScale, haloScale, 1)
      haloRef.current.material.opacity = lit * (0.58 + flash * 0.35)
    }

    if (flareRef.current) {
      const fw = 2.6 + flash * 2.4
      const fh = 0.32 + flash * 0.22
      flareRef.current.scale.set(fw, fh, 1)
      flareRef.current.material.opacity = lit * (0.42 + flash * 0.48)
    }
  })

  return (
    <group ref={groupRef} position={[0, 3.16, 0]}>
      <mesh ref={starMeshRef} geometry={starGeo}>
        <meshStandardMaterial
          color="#f7d274"
          emissive="#ffca5c"
          emissiveIntensity={0.65}
          metalness={0.55}
          roughness={0.22}
        />
      </mesh>
      <sprite ref={haloRef}>
        <spriteMaterial
          map={glowTex}
          transparent
          opacity={0}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </sprite>
      <sprite ref={flareRef}>
        <spriteMaterial
          map={flareTex}
          transparent
          opacity={0}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </sprite>
    </group>
  )
}

function useShadowDisc() {
  return useMemo(() => {
    const size = 128
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2)
    grad.addColorStop(0, 'rgba(130, 170, 240, 0.18)')
    grad.addColorStop(0.5, 'rgba(70, 110, 190, 0.07)')
    grad.addColorStop(1, 'rgba(20, 40, 80, 0)')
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

  useEffect(() => () => geometry.dispose(), [geometry])

  useLayoutEffect(() => {
    popStates.current = new Float32Array(cards.length)
    const uvOffsets = new Float32Array(cards.length * 2)
    cards.forEach((card, i) => {
      uvOffsets.set([card.tile % ATLAS_COLS, Math.floor(card.tile / ATLAS_COLS)], i * 2)
    })
    geometry.setAttribute('tileOffset', new THREE.InstancedBufferAttribute(uvOffsets, 2))
    // Fixed generous bounding sphere so InstancedMesh raycasting NEVER early-outs after summon growth!
    if (meshRef.current) {
      meshRef.current.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.2, 0), 10)
    }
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
        if (e.delta > 12) return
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

  const ribbonColor = '#d41a24'
  const ribbonW = size * 0.115
  const pad = 0.008

  return (
    <group ref={outerRef}>
      {/* Soft glowing colored reflection pool on the dark studio floor (matching preview!) */}
      <mesh position={[position[0], -2.47, position[2]]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={0}>
        <planeGeometry args={[size * 2.55, size * 2.55]} />
        <meshBasicMaterial
          map={shadowTex}
          color={orbColor}
          transparent
          opacity={0.55}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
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
        {/* Warm luminous lantern core + soft colored frosted diffusion shells */}
        <mesh renderOrder={1}>
          <sphereGeometry args={[size * 0.16, 20, 20]} />
          <meshBasicMaterial color="#fffaf0" transparent opacity={0.92} depthWrite={false} toneMapped={false} />
        </mesh>
        <mesh renderOrder={2}>
          <sphereGeometry args={[size * 0.25, 24, 24]} />
          <meshBasicMaterial color={orbColor} transparent opacity={0.78} depthWrite={false} toneMapped={false} />
        </mesh>
        <mesh renderOrder={2}>
          <sphereGeometry args={[size * 0.34, 24, 24]} />
          <meshBasicMaterial color={orbColor} transparent opacity={0.44} depthWrite={false} toneMapped={false} />
        </mesh>
        <mesh renderOrder={2}>
          <sphereGeometry args={[size * 0.43, 24, 24]} />
          <meshBasicMaterial color={orbColor} transparent opacity={0.22} depthWrite={false} toneMapped={false} />
        </mesh>

        {/* Illuminated frosted-glass lantern cube */}
        <RoundedBox renderOrder={3} args={[size, size, size]} radius={0.032} smoothness={3}>
          <meshPhysicalMaterial
            color="#ffffff"
            emissive={orbColor}
            emissiveIntensity={0.34}
            transparent
            opacity={0.44}
            roughness={0.38}
            metalness={0.04}
            clearcoat={0.45}
            clearcoatRoughness={0.28}
            depthWrite={false}
          />
        </RoundedBox>

        <lineSegments geometry={edges} renderOrder={4}>
          <lineBasicMaterial color="#ffffff" transparent opacity={0.55} />
        </lineSegments>

        {[0, Math.PI / 2].map(a => (
          <group key={a} rotation={[0, a, 0]}>
            <mesh position={[0, size / 2 + pad, 0]} renderOrder={5}>
              <boxGeometry args={[ribbonW, 0.008, size + pad]} />
              <meshStandardMaterial color={ribbonColor} emissive="#54060b" emissiveIntensity={0.45} roughness={0.26} metalness={0.12} />
            </mesh>
            {[-1, 1].map(side => (
              <mesh key={side} position={[0, 0, side * (size / 2 + 0.004)]} renderOrder={5}>
                <boxGeometry args={[ribbonW, size + pad, 0.008]} />
                <meshStandardMaterial color={ribbonColor} emissive="#54060b" emissiveIntensity={0.45} roughness={0.26} metalness={0.12} />
              </mesh>
            ))}
          </group>
        ))}

        <group position={[0, size * 0.5 + 0.012, 0]}>
          <mesh renderOrder={6}>
            <sphereGeometry args={[size * 0.068, 12, 12]} />
            <meshStandardMaterial color={ribbonColor} emissive="#54060b" emissiveIntensity={0.45} roughness={0.25} />
          </mesh>
          {[
            { pos: [-size * 0.125, size * 0.042, 0], rot: [0.16, 0.24, 0.58] },
            { pos: [size * 0.125, size * 0.042, 0], rot: [0.16, -0.24, -0.58] },
            { pos: [0, size * 0.038, -size * 0.115], rot: [-0.58, 0.2, 0.16] },
            { pos: [0, size * 0.038, size * 0.115], rot: [0.58, -0.2, -0.16] },
          ].map((loop, idx) => (
            <mesh key={idx} position={loop.pos} rotation={loop.rot} renderOrder={6}>
              <torusGeometry args={[size * 0.115, size * 0.032, 8, 18]} />
              <meshStandardMaterial color={ribbonColor} emissive="#54060b" emissiveIntensity={0.45} roughness={0.25} />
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

    // Support smooth auto-summon when user clicks the prompt pill
    if (ctrl.autoSummon && ctrl.buildProgress < 1) {
      ctrl.buildProgress = Math.min(1, ctrl.buildProgress + delta * 0.36)
      ctrl.summonSpinBoost = 1.4
      if (ctrl.buildProgress >= 1) ctrl.autoSummon = false
    }

    // Smoothly interpolate spiral summon build progress (0 -> 1)
    ctrl.smoothBuild = THREE.MathUtils.damp(ctrl.smoothBuild ?? 1, ctrl.buildProgress ?? 1, 6, delta)
    if (shadowRef.current) {
      shadowRef.current.material.opacity = 0.62 * ctrl.smoothBuild
    }

    // Spin faster while summoning; gently slow down when hovering a card so it's effortless to click/pinch!
    ctrl.summonSpinBoost = THREE.MathUtils.damp(ctrl.summonSpinBoost ?? 0, 0, 4, delta)
    const handTurn = ctrl.dragging ? null : ctrl.handTurn
    const isHoveringTarget = hoveredCardIdxRef.current >= 0 || hoveredGiftMonthRef.current !== null
    const idleSpeed = paused || ctrl.dragging || reducedMotion ? 0 : isHoveringTarget ? 0.025 : 0.15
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
    const isPortrait = aspect < 0.78
    const baseDist = isPortrait ? 20.4 : aspect < 1 ? 15.8 / Math.max(0.65, aspect) : 13.8
    const dist = baseDist / ctrl.zoom
    const lookY = isPortrait ? 0.92 : -0.15

    camRef.current.position.x = THREE.MathUtils.damp(camRef.current.position.x, 0, 10, delta)
    camRef.current.position.y = THREE.MathUtils.damp(camRef.current.position.y, Math.sin(ctrl.pitch) * dist, 10, delta)
    camRef.current.position.z = THREE.MathUtils.damp(camRef.current.position.z, Math.cos(ctrl.pitch) * dist, 10, delta)
    camRef.current.lookAt(0, lookY, 0)

    // Hand fingertip hover detection -> pops nearest front-facing card OR highlights nearest gift box!
    if (!paused && ctrl.pointerScreen && ctrl.smoothBuild > 0.85) {
      const rect = gl.domElement.getBoundingClientRect()
      const px = ctrl.pointerScreen.x
      const py = ctrl.pointerScreen.y

      // 1. Check frosted gift boxes first
      let bestGift = null
      let bestGiftDist = 60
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
        // 2. Find nearest front-facing card under the fingertip dot (generous magnetic catch radius!)
        const rot = treeRef.current.rotation.y
        let bestCardIdx = -1
        let bestCardDist = 78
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
      <ambientLight intensity={1.75} color="#dce7ff" />
      <directionalLight position={[-4, 10, 7]} intensity={2.1} color="#fffaf0" />
      <directionalLight position={[6, 5, -5]} intensity={0.95} color="#9bc0ff" />

      <WinterSnow reducedMotion={reducedMotion} />

      <group ref={treeRef} rotation={[0, -0.22, 0]}>
        <mesh ref={shadowRef} position={[0, -2.48, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={0}>
          <planeGeometry args={[6.8, 6.8]} />
          <meshBasicMaterial map={shadowTex} transparent opacity={0.62} depthWrite={false} blending={THREE.AdditiveBlending} />
        </mesh>

        {batches.map((batch, idx) => (
          <PhotoSpiralBatch
            key={`${memories.length}-${idx}-${batch.length}`}
            cards={batch}
            texture={atlases[idx]}
            ctrlRef={ctrlRef}
            hoveredCardIdxRef={hoveredCardIdxRef}
            treeRotRef={treeRotRef}
            onPick={card => onPick(card.memory, projectToScreen(card))}
            onHover={onHover}
          />
        ))}

        <MagicSummonEffect ctrlRef={ctrlRef} />
        <TopStar ctrlRef={ctrlRef} />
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
        // If in summon mode (< 1), dragging with mouse/touch winds up the tree smoothly!
        if (ctrlRef.current.buildProgress < 1) {
          ctrlRef.current.buildProgress = Math.min(1, ctrlRef.current.buildProgress + Math.hypot(dx, dy) * 0.0042)
          ctrlRef.current.summonSpinBoost = 1.35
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
