// Checks web/blood.wasm and writes WAV files and halftone frames.
// Usage: node wasm/verify.mjs [outDir]   (or bun). Plays no audio.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { deflateSync, crc32 } from 'node:zlib'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'

const here = dirname(fileURLToPath(import.meta.url))
const out = process.argv[2] ?? join(tmpdir(), 'factory-wasm-check')
mkdirSync(out, { recursive: true })
const bytes = readFileSync(join(here, '../web/blood.wasm'))
const mod = new WebAssembly.Module(bytes)
let failed = 0
const check = (ok, text) => { if (!ok) { failed++; console.log('FAIL ' + text) } }

const imports = WebAssembly.Module.imports(mod)
check(imports.length === 0, 'imports: ' + JSON.stringify(imports))
const make = () => new WebAssembly.Instance(mod, {}).exports
const e = make()
for (const name of ['memory', 'sfx_render', 'sfx_ptr', 'fluid_init', 'fluid_step', 'fluid_splash', 'fluid_ptr'])
  check(name in e, 'missing export ' + name)
console.log(`size ${bytes.length} B, imports ${imports.length}`)

// ---- PNG ----
function png(path, w, h, rgb) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data])
    const len = Buffer.alloc(4), crc = Buffer.alloc(4)
    len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(body) >>> 0)
    return Buffer.concat([len, body, crc])
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2
  const raw = Buffer.alloc((w * 3 + 1) * h)
  for (let y = 0; y < h; y++) rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3)
  writeFileSync(path, Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]))
}

// ---- Sound ----
const NAMES = ['tick', 'drop', 'pop', 'stamp', 'call', 'done', 'fail', 'press']
const FRAMES = [960, 8640, 2880, 5760, 21600, 33600, 16800, 1920]
const render = (x, kind, variant) => {
  const n = x.sfx_render(kind, variant)
  return new Float32Array(x.memory.buffer, x.sfx_ptr(), n * 2).slice()
}
function wav(path, s) {
  const b = Buffer.alloc(44 + s.length * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + s.length * 2, 4); b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22)
  b.writeUInt32LE(48000, 24); b.writeUInt32LE(192000, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34)
  b.write('data', 36); b.writeUInt32LE(s.length * 2, 40)
  s.forEach((v, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2))
  writeFileSync(path, b)
}
// Spectrogram: 0..6 kHz, one row per cue, waveform above it. Width is proportional to time.
const SW = 700, SH = 150, sheet = Buffer.alloc(SW * SH * 8 * 3, 10)
function plot(kind, s) {
  const n = s.length / 2, width = Math.max(1, Math.round(n / 48)), N = 512
  const px = (x, y, r, g, b) => { if (x < SW) sheet.set([r, g, b], ((kind * SH + y) * SW + x) * 3) }
  for (let x = 0; x < width; x++) {
    const at = x * 48
    let peak = 0
    for (let i = at; i < Math.min(n, at + 48); i++) peak = Math.max(peak, Math.abs(s[i * 2]))
    for (let y = -Math.round(peak * 55); y <= Math.round(peak * 55); y++) px(x, 25 + y, 242, 242, 242)
    for (let row = 0; row < 90; row++) {
      const hz = (89 - row) / 90 * 6000 + 40
      let re = 0, im = 0
      for (let i = 0; i < N; i++) {
        const j = at + i - N / 2
        if (j < 0 || j >= n) continue
        const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)
        re += s[j * 2] * w * Math.cos(2 * Math.PI * hz * i / 48000)
        im += s[j * 2] * w * Math.sin(2 * Math.PI * hz * i / 48000)
      }
      const v = Math.max(0, Math.min(1, (20 * Math.log10(Math.hypot(re, im) / 128 + 1e-9) + 70) / 60))
      px(x, 55 + row, Math.round(10 + 245 * v), Math.round(10 + 180 * v * v), Math.round(10 + 80 * v * v * v))
    }
  }
}
console.log('cue     frames    ms   peak    rms   start     end       dc     width  centroidHz')
for (let kind = 0; kind < 8; kind++) {
  for (let v = 0; v < 8; v++) {
    const s = render(e, kind, v), n = s.length / 2, id = `${NAMES[kind]} v${v}`
    check(n === FRAMES[kind], `${id} frames ${n}`)
    let peak = 0, dl = 0, dr = 0, sq = 0, side = 0, diff = 0
    for (let i = 0; i < n; i++) {
      const l = s[i * 2], r = s[i * 2 + 1]
      check(Number.isFinite(l) && Number.isFinite(r), id + ' not finite')
      peak = Math.max(peak, Math.abs(l), Math.abs(r)); dl += l; dr += r; sq += l * l
      side += (l - r) ** 2; if (i) diff += (l - s[i * 2 - 2]) ** 2
    }
    const edge = (i) => Math.max(Math.abs(s[i * 2]), Math.abs(s[i * 2 + 1]))
    check(peak <= 0.45 && peak > 0.05, `${id} peak ${peak}`)
    check(edge(0) < 1e-3 && edge(n - 1) < 1e-3, `${id} edges ${edge(0)} ${edge(n - 1)}`)
    check(Math.abs(dl / n) < 1e-3 && Math.abs(dr / n) < 1e-3, `${id} dc ${dl / n}`)
    const twice = render(e, kind, v)
    check(twice.every((x, i) => x === s[i]), id + ' not deterministic')
    if (v === 0) {
      // Spectral centroid from the RMS of the first difference.
      const centroid = 48000 / Math.PI * Math.asin(Math.min(1, Math.sqrt(diff / sq) / 2))
      console.log([NAMES[kind].padEnd(6), String(n).padStart(7), (n / 48).toFixed(0).padStart(5), peak.toFixed(3),
        Math.sqrt(sq / n).toFixed(3), edge(0).toExponential(0), edge(n - 1).toExponential(0), (dl / n).toExponential(1),
        Math.sqrt(side / 4 / sq).toFixed(3), centroid.toFixed(0)].join('  '))
      plot(kind, s)
    }
    wav(join(out, `${NAMES[kind]}-${v}.wav`), s)
  }
}
check(e.sfx_render(8, 0) === 0 && e.sfx_render(0xffffffff, 0xffffffff) === 0, 'unknown kind')
check(e.sfx_render(0, 0xffffffff) === 960, 'large variant')
png(join(out, 'sfx.png'), SW, SH * 8, sheet)

// ---- Fluid ----
const pixels = (x, w, h) => new Uint8Array(x.memory.buffer, x.fluid_ptr(), w * h).slice()
function frame(name, x, w, h, pitch = 4) {
  const src = pixels(x, w, h), W = w * pitch, H = h * pitch
  const rgb = Buffer.alloc(W * H * 3, 10)
  for (let y = 0; y < h; y++) for (let cx = 0; cx < w; cx++) {
    const r = Math.sqrt(src[y * w + cx] / 255) * pitch * 0.64
    for (let j = 0; j < pitch; j++) for (let i = 0; i < pitch; i++) {
      const a = Math.max(0, Math.min(1, r - Math.hypot(i + 0.5 - pitch / 2, j + 0.5 - pitch / 2) + 0.5))
      const o = ((y * pitch + j) * W + cx * pitch + i) * 3
      rgb[o] = 10 + a * 210; rgb[o + 1] = 10 + a * 21; rgb[o + 2] = 10 + a * 48
    }
  }
  png(join(out, name + '.png'), W, H, rgb)
}
const run = (x, ms, px, py, pull, level) => { for (let t = 0; t < ms; t += 16) x.fluid_step(16, px, py, pull, level) }
const scene = (name, script, w = 160, h = 160) => {
  const x = make(); x.fluid_init(w, h, 7); run(x, 1500, 0.5, 0.5, 0, 1); script(x); frame(name, x, w, h)
}
scene('idle', () => {})
scene('pull-left', (x) => run(x, 900, 0.05, 0.55, 1, 1))
scene('pull-right', (x) => run(x, 900, 0.93, 0.25, 1, 1))
scene('splash', (x) => { x.fluid_splash(0.5, 0.6, 1); run(x, 224, 0.5, 0.5, 0, 1) })
scene('splash-1s', (x) => { x.fluid_splash(0.5, 0.6, 1); run(x, 1000, 0.5, 0.5, 0, 1) })
scene('splash-3s', (x) => { x.fluid_splash(0.5, 0.6, 1); run(x, 3000, 0.5, 0.5, 0, 1) })
for (const [name, level] of [['level-0', 0], ['level-half', 0.5], ['level-1', 1]]) scene(name, (x) => run(x, 1500, 0.5, 0.5, 0, level))
scene('wide', (x) => run(x, 900, 0.9, 0.5, 1, 1), 320, 200)

// Determinism: same seed and inputs give the same bytes.
const trace = (seed) => {
  const x = make(); x.fluid_init(160, 160, seed)
  for (let i = 0; i < 400; i++) {
    if (i % 90 === 10) x.fluid_splash(0.3, 0.4, 0.8)
    x.fluid_step(5 + i % 30, (i % 97) / 97, (i % 53) / 53, (i % 200) / 200, 0.7)
  }
  return Buffer.from(pixels(x, 160, 160))
}
check(trace(1).equals(trace(1)), 'fluid not deterministic')
check(!trace(1).equals(trace(2)), 'seed has no effect')

// Random and hostile input.
let state = 12345
const rnd = () => (state = (state * 48271) % 2147483647) / 2147483647
const ODD = [NaN, Infinity, -Infinity, -1e30, 1e30, -5, 7, -0]
const arg = (a, b) => rnd() < 0.06 ? ODD[Math.floor(rnd() * ODD.length)] : a + rnd() * (b - a)
const times = []
const x = make()
x.fluid_step(16, 0, 0, 0, 0); x.fluid_splash(0.5, 0.5, 1) // before init
x.fluid_init(160, 160, 3)
let blank = 0, worst = 0
for (let i = 0; i < 10000; i++) {
  if (rnd() < 0.02) x.fluid_splash(arg(0, 1), arg(0, 1), arg(0, 1.5))
  const a = [arg(0, 100), arg(0, 1), arg(0, 1), arg(0, 1), arg(0, 1)]
  const t = performance.now()
  x.fluid_step(...a)
  times.push(performance.now() - t)
  if (i % 100 === 99) {
    const lit = pixels(x, 160, 160).filter((v) => v > 0).length
    if (lit === 0) blank++
    worst = Math.max(worst, lit / 25600)
  }
}
check(blank === 0, `blank frames ${blank}`)
check(worst < 0.8, `field covers ${worst}`)
// The drop must recover its idle shape afterwards.
run(x, 6000, 0.5, 0.5, 0, 1)
const calm = pixels(x, 160, 160).filter((v) => v > 0).length
const ref = make(); ref.fluid_init(160, 160, 3); run(ref, 1000, 0.5, 0.5, 0, 1)
const want = pixels(ref, 160, 160).filter((v) => v > 0).length
check(Math.abs(calm - want) / want < 0.12, `no recovery: ${calm} vs ${want}`)
times.sort((a, b) => a - b)
const stat = (l, t) => console.log(`${l}: median ${t[t.length >> 1].toFixed(3)} ms, p99 ${t[Math.floor(t.length * 0.99)].toFixed(3)} ms, max ${t.at(-1).toFixed(3)} ms`)
stat('fluid_step 160x160, 10000 random steps', times)
check(times[Math.floor(times.length * 0.99)] < 3, 'fluid_step too slow')
for (const [w, h] of [[160, 160], [320, 200], [1, 1], [0, 0], [100000, 100000]]) {
  const y = make(); y.fluid_init(w, h, 0)
  const t = []
  for (let i = 0; i < 300; i++) {
    if (i === 50) y.fluid_splash(0.5, 0.5, 1)
    const s = performance.now(); y.fluid_step(16.7, 0.9, 0.2, 0.8, 0.6); t.push(performance.now() - s)
  }
  t.sort((a, b) => a - b)
  stat(`fluid_step ${w}x${h} at 16.7 ms`, t)
}
console.log(failed ? `${failed} checks FAILED` : 'all checks passed')
console.log('output: ' + out)
process.exit(failed ? 1 : 0)
