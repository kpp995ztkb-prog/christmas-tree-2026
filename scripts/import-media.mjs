import { createHash } from 'node:crypto'
import { mkdir, readdir, rename, stat, writeFile } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { basename, dirname, extname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import exifr from 'exifr'
import sharp from 'sharp'

const exec = promisify(execFile)
const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif', '.tif', '.tiff', '.heic', '.heif'])
const VIDEO_EXTS = new Set(['.mp4', '.mov', '.m4v'])

const toWebPath = (root, file) =>
  relative(root, file)
    .split(/[/\\]/)
    .map(encodeURIComponent)
    .join('/')

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true })
  const out = []
  for (const e of entries) {
    if (e.name.startsWith('.')) continue
    const full = join(dir, e.name)
    if (e.isDirectory()) out.push(...(await walk(full)))
    else if (e.isFile()) out.push(full)
  }
  return out
}

function fmtDate(d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return { date: `${day}.${m}.${y}`, iso: `${y}-${m}-${day}` }
}

const ORIENT_DEG = { 3: 180, 6: 90, 8: 270 }

const publicDir = fileURLToPath(new URL('../public/', import.meta.url))
const srcDir = join(publicDir, 'memories')
const cacheDir = join(publicDir, '_cache')

await mkdir(srcDir, { recursive: true })
await mkdir(cacheDir, { recursive: true })

const files = (await walk(srcDir)).sort()
const memories = []

for (const file of files) {
  const ext = extname(file).toLowerCase()
  const isVideo = VIDEO_EXTS.has(ext)
  if (!isVideo && !IMAGE_EXTS.has(ext)) continue

  try {
    const info = await stat(file)
    const id = createHash('sha256')
      .update(`${relative(srcDir, file)}|${info.mtimeMs}|${info.size}`)
      .digest('hex')
      .slice(0, 20)

    const previewPath = join(cacheDir, `${id}.jpg`)
    const thumbPath = join(cacheDir, `${id}.webp`)
    let capturedAt = info.mtime
    let playback

    if (isVideo) {
      const { stderr } = await exec('ffmpeg', [
        '-hide_banner', '-y', '-i', file,
        '-map', '0:v:0', '-vf', "scale='min(iw,1600)':-2",
        '-frames:v', '1', '-q:v', '3', previewPath,
      ])
      const match = stderr.match(/creation_time\s*:\s*(\S+)/)
      if (match && Number.isFinite(Date.parse(match[1]))) capturedAt = new Date(match[1])

      if (ext === '.mp4') {
        playback = toWebPath(publicDir, file)
      } else {
        const mp4Path = join(cacheDir, `${id}.mp4`)
        if (!(await stat(mp4Path).catch(() => null))) {
          const tmp = join(cacheDir, `${id}.tmp.mp4`)
          await exec('ffmpeg', [
            '-v', 'error', '-y', '-i', file,
            '-map', '0:v:0', '-map', '0:a:0?',
            '-vf', "scale='min(iw,1080)':-2",
            '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
            '-preset', 'fast', '-crf', '22',
            '-c:a', 'aac', '-movflags', '+faststart', tmp,
          ])
          await rename(tmp, mp4Path)
        }
        playback = toWebPath(publicDir, mp4Path)
      }
    } else {
      const meta = await exifr.parse(file, ['DateTimeOriginal', 'CreateDate', 'Orientation']).catch(() => null)
      const dt = meta?.DateTimeOriginal ?? meta?.CreateDate
      if (dt instanceof Date && Number.isFinite(+dt)) capturedAt = dt

      if (['.heic', '.heif'].includes(ext)) {
        const stem = basename(file, extname(file))
        const decodedJpg = join(publicDir, '_heic_decoded', `${stem}.jpg`)
        if (await stat(decodedJpg).catch(() => null)) {
          await sharp(decodedJpg)
            .rotate()
            .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
            .jpeg({ quality: 88 })
            .toFile(previewPath)
        } else {
          const tmpJpg = join(cacheDir, `${id}.raw.jpg`)
          await exec('ffmpeg', [
            '-v', 'error', '-y', '-i', file,
            '-vf', "scale='min(iw,1600)':-2",
            '-frames:v', '1', '-q:v', '3', tmpJpg,
          ])
          const rawMeta = await sharp(tmpJpg).metadata()
          const deg = ORIENT_DEG[meta?.Orientation] || 0
          if (deg && rawMeta.width > rawMeta.height && (deg === 90 || deg === 270)) {
            await sharp(tmpJpg).rotate(deg).jpeg({ quality: 88 }).toFile(previewPath)
          } else {
            await rename(tmpJpg, previewPath)
          }
          await stat(tmpJpg).then(() => import('node:fs/promises').then(fs => fs.rm(tmpJpg, { force: true }))).catch(() => {})
        }
      } else {
        await sharp(file)
          .rotate()
          .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
          .flatten({ background: '#ffffff' })
          .jpeg({ quality: 88 })
          .toFile(previewPath)
      }
    }

    // Skip landscape photos & videos (keep vertical portrait & square memories only)
    const outMeta = await sharp(previewPath).metadata()
    if (outMeta.width > outMeta.height) {
      continue
    }

    await sharp(previewPath).resize(120, 168, { fit: 'cover' }).webp({ quality: 76 }).toFile(thumbPath)

    memories.push({
      id,
      kind: isVideo ? 'video' : 'photo',
      src: toWebPath(publicDir, previewPath),
      thumb: toWebPath(publicDir, thumbPath),
      original: toWebPath(publicDir, file),
      playback,
      ...fmtDate(capturedAt),
    })
  } catch (err) {
    console.warn('跳过素材:', relative(srcDir, file), err.message.split('\n')[0])
  }
}

memories.sort((a, b) => a.iso.localeCompare(b.iso))
const outFile = join(publicDir, 'memories.json')
const tmpFile = join(dirname(outFile), 'memories.json.tmp')
await writeFile(tmpFile, JSON.stringify(memories, null, 2) + '\n')
await rename(tmpFile, outFile)
console.log(`已生成 memories.json，共 ${memories.length} 段回忆。`)
