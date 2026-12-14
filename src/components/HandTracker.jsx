import { useEffect, useRef, useState } from 'react'
import { VideoOff, X } from 'lucide-react'
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision'
import simdLoader from '../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url'
import simdBinary from '../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url'
import baseLoader from '../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.js?url'
import baseBinary from '../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.wasm?url'
import { interpretHands, stepGestureState } from '../utils/treeMath.js'

async function initHandModel() {
  const simd = await FilesetResolver.isSimdSupported()
  return HandLandmarker.createFromOptions(
    {
      wasmLoaderPath: simd ? simdLoader : baseLoader,
      wasmBinaryPath: simd ? simdBinary : baseBinary,
    },
    {
      baseOptions: { modelAssetPath: import.meta.env.BASE_URL + 'hand_landmarker.task' },
      runningMode: 'VIDEO',
      numHands: 2, // Supports both 1-hand and 2-hand ("flat palm + circling finger") summon!
    },
  )
}

function renderCameraFrame(canvas, video) {
  if (!canvas || !video || !video.videoWidth || !video.videoHeight) return
  const rect = canvas.getBoundingClientRect()
  if (!rect.width || !rect.height) return

  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const w = Math.max(1, Math.round(rect.width * dpr))
  const h = Math.max(1, Math.round(rect.height * dpr))
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }

  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, w, h)

  const videoAspect = video.videoWidth / video.videoHeight
  const boxAspect = w / h
  let drawW = w
  let drawH = h
  let offsetX = 0
  let offsetY = 0
  if (videoAspect > boxAspect) {
    drawW = h * videoAspect
    offsetX = (w - drawW) / 2
  } else {
    drawH = w / videoAspect
    offsetY = (h - drawH) / 2
  }

  ctx.save()
  ctx.translate(w, 0)
  ctx.scale(-1, 1)
  ctx.drawImage(video, offsetX, offsetY, drawW, drawH)
  ctx.restore()
}

export function HandTracker({ active, splitMode = false, ctrlRef, onGesture, onClose }) {
  const videoRef = useRef()
  const canvasRef = useRef()
  const cursorRef = useRef()
  const gestureCb = useRef(onGesture)
  const [status, setStatus] = useState({ text: '', preview: false })

  useEffect(() => {
    gestureCb.current = onGesture
  }, [onGesture])

  useEffect(() => {
    if (!active) return
    const videoEl = videoRef.current
    const ctrl = ctrlRef.current
    let cancelled = false
    let stream
    let model
    let rafId
    let gState = {}
    let lastDetectTs = -Infinity
    let lastVideoTime = -1
    let latestHands = []
    let cx = 0.5
    let cy = 0.5

    const hideCursor = () => {
      if (cursorRef.current) cursorRef.current.style.opacity = '0'
      ctrl.pointerScreen = null
    }

    const cleanup = () => {
      cancelAnimationFrame(rafId)
      stream?.getTracks().forEach(t => t.stop())
      if (videoEl) videoEl.srcObject = null
      model?.close()
      model = null
      ctrl.handTurn = null
      hideCursor()
    }

    const loop = now => {
      if (videoEl && videoEl.readyState >= 2) {
        if (model && videoEl.currentTime !== lastVideoTime && now - lastDetectTs >= 33) {
          lastDetectTs = now
          lastVideoTime = videoEl.currentTime
          try {
            latestHands = model.detectForVideo(videoEl, now).landmarks || []
            const hand = interpretHands(latestHands, gState.pinch)
            gState = stepGestureState(gState, hand, now)
            ctrl.handTurn = hand.present ? hand.turnSpeed : null

            // Advance spiral summon progress when user circles finger in the air
            if (gState.summonDelta > 0 && ctrl.buildProgress < 1) {
              ctrl.buildProgress = Math.min(1, ctrl.buildProgress + gState.summonDelta)
              ctrl.summonSpinBoost = 1.6
            }

            // Map fingertip cursor into the active stage rect (works in both fullscreen & 9:16 split mode!)
            if (hand.cursor && cursorRef.current) {
              cx += (hand.cursor.x - cx) * 0.35
              cy += (hand.cursor.y - cy) * 0.35

              const stageEl = document.querySelector('.stage-surface')
              const rect = stageEl
                ? stageEl.getBoundingClientRect()
                : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }
              const screenX = rect.left + cx * rect.width
              const screenY = rect.top + cy * rect.height

              ctrl.pointerScreen = { x: screenX, y: screenY }
              cursorRef.current.style.opacity = '1'
              cursorRef.current.style.transform = `translate3d(${screenX}px, ${screenY}px, 0) scale(${hand.pinch ? 1.55 : 1})`
            } else {
              hideCursor()
            }

            if (gState.event) {
              gestureCb.current(gState.event, ctrl.pointerScreen)
            }
          } catch (err) {
            console.error(err)
            cleanup()
            setStatus({ text: '手势识别中断', preview: false })
            return
          }
        }
        renderCameraFrame(canvasRef.current, videoEl)
      }
      rafId = requestAnimationFrame(loop)
    }

    async function boot() {
      setStatus({ text: '请求摄像头权限…', preview: false })
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setStatus({ text: '需在 localhost 或 HTTPS 下使用', preview: false })
          return
        }
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { width: { ideal: 720 }, height: { ideal: 480 }, facingMode: 'user' },
        })
        if (cancelled) {
          stream.getTracks().forEach(t => t.stop())
          return
        }
        videoEl.srcObject = stream
        await videoEl.play()
        if (cancelled) return

        setStatus({ text: '加载手势模型…', preview: true })
        rafId = requestAnimationFrame(loop)

        model = await initHandModel()
        if (cancelled) {
          model.close()
          return
        }
        setStatus({ text: '', preview: true })
      } catch (err) {
        if (cancelled) return
        setStatus({
          text: err.name === 'NotAllowedError' ? '摄像头权限未开启' : '无法启动摄像头',
          preview: false,
        })
      }
    }

    boot()
    return () => {
      cancelled = true
      cleanup()
    }
  }, [active, ctrlRef])

  if (!active) return null

  return (
    <>
      <div ref={cursorRef} className="hand-dot" aria-hidden="true" />
      <aside className={`${splitMode ? 'cam-split-pane' : 'cam-pip'} ${status.preview ? 'is-live' : ''}`} aria-live="polite">
        <video ref={videoRef} className="cam-source-video" muted playsInline autoPlay aria-hidden="true" />
        <canvas ref={canvasRef} className="skeleton-canvas" aria-label="镜像摄像头与手势骨骼" />
        {!status.preview && (
          <div className="cam-placeholder">
            <VideoOff size={18} />
            <span>{status.text}</span>
          </div>
        )}
        {status.preview && status.text && <div className="cam-status">{status.text}</div>}
        {!splitMode && (
          <button type="button" className="cam-close" onClick={onClose} aria-label="关闭手势摄像头">
            <X size={13} />
          </button>
        )}
      </aside>
    </>
  )
}
