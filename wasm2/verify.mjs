// Checks web2/klectr.wasm and writes WAV files, spectrograms and simulation frames.
// Usage: node wasm2/verify.mjs [outDir]   (or bun). Plays no audio.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { deflateSync, crc32 } from 'node:zlib'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'

const here = dirname(fileURLToPath(import.meta.url))
const out = process.argv[2] ?? join(tmpdir(), 'abduct-wasm2-check')
mkdirSync(out, { recursive: true })
const bytes = readFileSync(join(here, '../web2/klectr.wasm'))
const mod = new WebAssembly.Module(bytes)
let failed = 0
const check = (ok, text) => { if (!ok) { failed++; if (failed < 40) console.log('FAIL ' + text) } }

const imports = WebAssembly.Module.imports(mod)
check(imports.length === 0, 'imports: ' + JSON.stringify(imports))
const make = () => new WebAssembly.Instance(mod, {}).exports
const e = make()
for (const name of ['memory', 'sfx_render', 'sfx_ptr', 'goo_init', 'goo_step', 'goo_poke', 'goo_ptr', 'goo_count',
  'dust_init', 'dust_step', 'dust_burst', 'dust_ptr'])
  check(name in e, 'missing export ' + name)
console.log(`size ${bytes.length} B, imports ${imports.length}, memory ${e.memory.buffer.byteLength / 1048576} MiB`)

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

// ---- WAV ----
function wav(path, s) {
  const b = Buffer.alloc(44 + s.length * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + s.length * 2, 4); b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22)
  b.writeUInt32LE(48000, 24); b.writeUInt32LE(192000, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34)
  b.write('data', 36); b.writeUInt32LE(s.length * 2, 40)
  s.forEach((v, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2))
  writeFileSync(path, b)
}
// ---- Sound ----
const NAMES = ['tick', 'take', 'pop', 'pass', 'call', 'done', 'fail', 'press', 'chirp', 'whoosh', 'blub', 'sleep', 'beam', 'hum', 'hatch', 'break', 'freeze']
const MS = [20, 700, 70, 220, 650, 1200, 500, 45, 0, 500, 120, 1400, 2000, 4000, 600, 1100, 900]
const PEAK = [0.12, 0.45, 0.12, 0.45, 0.45, 0.45, 0.45, 0.45, 0.45, 0.45, 0.45, 0.45, 0.2, 0.08, 0.45, 0.45, 0.45]
const loop = (k) => k === 12 || k === 13
const render = (x, kind, variant) => {
  const n = x.sfx_render(kind, variant)
  return new Float32Array(x.memory.buffer, x.sfx_ptr(), n * 2).slice()
}
// Spectrogram: 0..6 kHz, waveform above it (scaled to the cue peak). One panel per cue.
const SW = 500, SH = 180, COLS = 3
const sheet = (count) => Buffer.alloc(SW * COLS * SH * Math.ceil(count / COLS) * 3, 10)
function plot(buf, slot, s) {
  const n = s.length / 2, N = 1024
  let top = 1e-6
  for (const v of s) top = Math.max(top, Math.abs(v))
  const ox = (slot % COLS) * SW, oy = Math.floor(slot / COLS) * SH
  const px = (x, y, r, g, b) => buf.set([r, g, b], ((oy + y) * SW * COLS + ox + x) * 3)
  for (let x = 0; x < SW - 6; x++) {
    const at = Math.floor(x * n / (SW - 6)), to = Math.max(at + 1, Math.floor((x + 1) * n / (SW - 6)))
    let peak = 0
    for (let i = at; i < to; i++) peak = Math.max(peak, Math.abs(s[i * 2]))
    for (let y = -Math.round(peak / top * 24); y <= Math.round(peak / top * 24); y++) px(x, 26 + y, 134, 227, 166)
    for (let row = 0; row < 120; row++) {
      const hz = (119 - row) / 120 * 6000 + 30
      let re = 0, im = 0
      for (let i = 0; i < N; i += 2) {
        const j = at + i - N / 2
        if (j < 0 || j >= n) continue
        const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)
        re += s[j * 2] / top * w * Math.cos(2 * Math.PI * hz * i / 48000)
        im += s[j * 2] / top * w * Math.sin(2 * Math.PI * hz * i / 48000)
      }
      const v = Math.max(0, Math.min(1, (20 * Math.log10(Math.hypot(re, im) / 128 + 1e-9) + 60) / 58))
      px(x, 55 + row, Math.round(10 + 245 * v), Math.round(10 + 180 * v * v), Math.round(10 + 80 * v * v * v))
    }
  }
}
function measure(s) {
  const n = s.length / 2
  let peak = 0, dl = 0, dr = 0, sq = 0, diff = 0, jump = 0, finite = true
  for (let i = 0; i < n; i++) {
    const l = s[i * 2], r = s[i * 2 + 1]
    if (!Number.isFinite(l) || !Number.isFinite(r)) finite = false
    peak = Math.max(peak, Math.abs(l), Math.abs(r)); dl += l; dr += r; sq += l * l
    if (i) { const d = l - s[i * 2 - 2]; diff += d * d; jump = Math.max(jump, Math.abs(d)) }
  }
  const centroid = 48000 / Math.PI * Math.asin(Math.min(1, Math.sqrt(diff / sq) / 2))
  return { n, peak, dl: dl / n, dr: dr / n, rms: Math.sqrt(sq / n), jump, finite, centroid }
}
console.log('cue        ms   peak    rms     dc        centroidHz  renderMs')
const main = sheet(NAMES.length), chirps = sheet(16)
for (let kind = 0; kind < NAMES.length; kind++) {
  for (let v = 0; v < 16; v++) {
    const t0 = performance.now()
    const s = render(e, kind, v)
    const ms = performance.now() - t0
    const m = measure(s), id = `${NAMES[kind]} v${v}`
    check(m.finite, id + ' not finite')
    if (MS[kind]) check(Math.abs(m.n / 48 - MS[kind]) < 1, `${id} length ${m.n / 48}`)
    else check(m.n / 48 >= 120 && m.n / 48 <= 300, `${id} length ${m.n / 48}`)
    check(m.peak <= PEAK[kind] + 1e-6 && m.peak > 0.05, `${id} peak ${m.peak}`)
    check(Math.abs(m.dl) < 1e-3 && Math.abs(m.dr) < 1e-3, `${id} dc ${m.dl} ${m.dr}`)
    for (const ch of [0, 1]) {
      const a = s[ch], b = s[s.length - 2 + ch]
      if (loop(kind)) {
        // The wrap step and its change of slope must be no larger than inside the loop.
        let step = 0, bend = 0
        for (let i = 2; i < m.n; i++) {
          step = Math.max(step, Math.abs(s[i * 2 + ch] - s[i * 2 - 2 + ch]))
          bend = Math.max(bend, Math.abs(s[i * 2 + ch] - 2 * s[i * 2 - 2 + ch] + s[i * 2 - 4 + ch]))
        }
        const wrap = Math.abs(a - b), before = b - s[s.length - 4 + ch], after = s[2 + ch] - a
        const kink = Math.max(Math.abs((a - b) - before), Math.abs(after - (a - b)))
        check(wrap <= step && kink <= bend, `${id} seam step ${wrap}/${step} bend ${kink}/${bend}`)
        if (v === 0 && ch === 0) console.log(`  ${NAMES[kind]} seam: step ${wrap.toExponential(1)} (max inside ${step.toExponential(1)}), bend ${kink.toExponential(1)} (max ${bend.toExponential(1)})`)
      } else check(Math.abs(a) < 1e-3 && Math.abs(b) < 1e-3, `${id} edges ${a} ${b}`)
    }
    const twice = render(e, kind, v)
    check(twice.every((x, i) => x === s[i]), id + ' not deterministic')
    if (v === 0) {
      console.log([NAMES[kind].padEnd(7), (m.n / 48).toFixed(0).padStart(5), m.peak.toFixed(3), m.rms.toFixed(4),
        m.dl.toExponential(1).padStart(8), m.centroid.toFixed(0).padStart(6), ms.toFixed(1).padStart(8)].join('  '))
      plot(main, kind, s)
    }
    if (kind === 8) plot(chirps, v, s)
    wav(join(out, `${NAMES[kind]}-${v}.wav`), s)
  }
}
const distinct = new Set([...Array(8)].map((_, v) => Buffer.from(render(e, 8, v).buffer).toString('base64')))
check(distinct.size === 8, 'chirp variants not distinct')
for (const k of [0, 1, 3, 13]) check(!Buffer.from(render(e, k, 0).buffer).equals(Buffer.from(render(e, k, 1).buffer)), `variant has no effect on ${NAMES[k]}`)
check(e.sfx_render(NAMES.length, 0) === 0 && e.sfx_render(0xffffffff, 0xffffffff) === 0, 'unknown kind')
check(e.sfx_render(0, 0xffffffff) === 960 && e.sfx_render(8, 0xffffffff) > 0, 'large variant')
png(join(out, 'sfx.png'), SW * COLS, SH * Math.ceil(NAMES.length / COLS), main)
png(join(out, 'chirps.png'), SW * COLS, SH * Math.ceil(16 / COLS), chirps)

// ---- Goo ----
const COUNT = e.goo_count()
check(COUNT >= 24 && COUNT <= 40, 'count ' + COUNT)
const balls = (x, slot) => new Float32Array(x.memory.buffer, x.goo_ptr(slot), COUNT * 4).slice()
const S = 200
function metaballs(x, slot) {
  const b = balls(x, slot), rgb = Buffer.alloc(S * S * 3)
  for (let y = 0; y < S; y++) for (let cx = 0; cx < S; cx++) {
    const u = (cx + 0.5) / S, v = (y + 0.5) / S
    let f = 0, g = 0
    for (let k = 0; k < COUNT; k++) {
      const dx = u - b[k * 4], dy = v - b[k * 4 + 1], r = b[k * 4 + 2]
      if (r <= 0) continue
      const w = (r * r) / (dx * dx + dy * dy + 1e-5)
      const w2 = w * w
      f += w2; g += w2 * b[k * 4 + 3]
    }
    const a = Math.max(0, Math.min(1, (f - 0.8) * 2.5))
    const glow = f > 0 ? g / f : 0
    const rim = Math.max(0, 1 - Math.abs(f - 1.4) * 1.4)
    const o = (y * S + cx) * 3
    rgb[o] = 19 + a * (20 + 120 * glow + 40 * rim)
    rgb[o + 1] = 19 + a * (120 + 110 * glow + 20 * rim)
    rgb[o + 2] = 27 + a * (60 + 80 * glow + 30 * rim)
  }
  return rgb
}
function strip(name, frames, w, h, cols) {
  const rows = Math.ceil(frames.length / cols), W = cols * (w + 4), img = Buffer.alloc(W * rows * (h + 4) * 3, 90)
  frames.forEach((f, n) => {
    for (let y = 0; y < h; y++) f.copy(img, ((Math.floor(n / cols) * (h + 4) + y) * W + (n % cols) * (w + 4)) * 3, y * w * 3, (y + 1) * w * 3)
  })
  png(join(out, name + '.png'), W, rows * (h + 4), img)
}
const goo = (x, slot, ms, px, py, pull, level, heat) => { for (let t = 0; t < ms; t += 16) x.goo_step(slot, 16, px, py, pull, level, heat) }
const scene = (script) => { const x = make(); x.goo_init(0, 7); goo(x, 0, 2000, 0.5, 0.5, 0, 0.55, 0); script(x); return metaballs(x, 0) }
strip('goo-levels', [0, 0.25, 0.5, 0.75, 1].map((l) => scene((x) => goo(x, 0, 3000, 0.5, 0.5, 0, l, 0))), S, S, 5)
strip('goo-actions', [
  scene((x) => goo(x, 0, 900, 0.1, 0.25, 1, 0.55, 0)),
  scene((x) => goo(x, 0, 900, 0.9, 0.35, 1, 0.55, 0)),
  scene((x) => goo(x, 0, 900, 0.5, 0.05, 1, 0.3, 0)),
  scene((x) => { goo(x, 0, 900, 0.9, 0.2, 1, 0.55, 0); goo(x, 0, 250, 0.9, 0.2, 0, 0.55, 0) }),
  scene((x) => goo(x, 0, 3000, 0.5, 0.5, 0, 0.55, 1)),
  scene((x) => goo(x, 0, 3700, 0.5, 0.5, 0, 0.55, 1)),
  scene((x) => { x.goo_poke(0, 0.3, 0.7, 1); goo(x, 0, 96, 0.5, 0.5, 0, 0.55, 0) }),
  scene((x) => { x.goo_poke(0, 0.3, 0.7, 1); goo(x, 0, 208, 0.5, 0.5, 0, 0.55, 0) }),
  scene((x) => { x.goo_poke(0, 0.3, 0.7, 1); goo(x, 0, 352, 0.5, 0.5, 0, 0.55, 0) }),
  scene((x) => { x.goo_poke(0, 0.3, 0.7, 1); goo(x, 0, 3000, 0.5, 0.5, 0, 0.55, 0) }),
], S, S, 5)

// Random and hostile input.
let state = 12345
const rnd = () => (state = (state * 48271) % 2147483647) / 2147483647
const ODD = [NaN, Infinity, -Infinity, -1e30, 1e30, -5, 7, -0, 0]
const arg = (a, b) => rnd() < 0.08 ? ODD[Math.floor(rnd() * ODD.length)] : a + rnd() * (b - a)
const median = (t) => { t.sort((a, b) => a - b); return t[t.length >> 1] }
const finite = (a) => a.every(Number.isFinite)
const inPod = (b) => finite(b) && b.every((v, i) => i % 4 === 2 ? v >= 0 && v <= 0.2 : v >= 0 && v <= 1)
{
  const x = make()
  x.goo_step(0, 16, 0, 0, 0, 0, 0); x.goo_poke(0, 0.5, 0.5, 1) // before init
  for (let k = 0; k < 16; k++) x.goo_init(k, k)
  x.goo_init(16, 1); x.goo_init(0xffffffff, 1); x.goo_step(99, 16, 0, 0, 0, 0, 0); x.goo_poke(99, 0, 0, 1); x.goo_ptr(99)
  for (let i = 0; i < 20000; i++) {
    const k = i % 16
    if (rnd() < 0.03) x.goo_poke(k, arg(0, 1), arg(0, 1), arg(0, 2))
    x.goo_step(k, arg(0, 100), arg(0, 1), arg(0, 1), arg(0, 1), arg(0, 1), arg(0, 1))
    if (i % 50 === 0) check(inPod(balls(x, k)), 'goo out of range at ' + i)
  }
  // It must settle again after abuse.
  goo(x, 3, 8000, 0.5, 0.5, 0, 0.5, 0)
  const a = balls(x, 3); goo(x, 3, 200, 0.5, 0.5, 0, 0.5, 0); const b = balls(x, 3)
  const moved = Math.max(...[...a].map((v, i) => i % 4 < 2 ? Math.abs(v - b[i]) : 0))
  check(moved < 0.02, 'goo does not settle: ' + moved)
  console.log('goo: largest move in 200 ms after calm', moved.toFixed(4))
  for (let k = 0; k < 16; k++) x.goo_init(k, k)
  const t = []
  for (let i = 0; i < 2000; i++) {
    const s = performance.now()
    for (let k = 0; k < 16; k++) x.goo_step(k, 16.7, 0.8, 0.2, 0.7, 0.6, 0.8)
    t.push((performance.now() - s) / 16)
  }
  const m = median(t); check(m < 0.15, 'goo_step too slow ' + m)
  console.log(`goo_step: median ${(m * 1000).toFixed(1)} us per slot`)
}
const gooTrace = (seed) => {
  const x = make(); x.goo_init(2, seed)
  for (let i = 0; i < 600; i++) {
    if (i % 90 === 10) x.goo_poke(2, 0.3, 0.7, 0.8)
    x.goo_step(2, 5 + i % 30, (i % 97) / 97, (i % 53) / 53, (i % 200) / 200, 0.6, 0.9)
  }
  return Buffer.from(balls(x, 2).buffer)
}
check(gooTrace(1).equals(gooTrace(1)), 'goo not deterministic')
check(!gooTrace(1).equals(gooTrace(2)), 'goo seed has no effect')

// ---- Dust ----
const dust = (x, n) => new Float32Array(x.memory.buffer, x.dust_ptr(), n * 4).slice()
const W = 640, H = 400, AR = W / H
function sky(x, n, marks = []) {
  const d = dust(x, n), rgb = Buffer.alloc(W * H * 3, 13)
  const put = (cx, y, c) => { if (cx >= 0 && y >= 0 && cx < W && y < H) for (let i = 0; i < 3; i++) rgb[(y * W + cx) * 3 + i] = Math.max(rgb[(y * W + cx) * 3 + i], c[i]) }
  for (let i = 0; i < n; i++) {
    const cx = Math.floor(d[i * 4] * H), y = Math.floor(d[i * 4 + 1] * H), z = d[i * 4 + 2], g = d[i * 4 + 3]
    const c = [40 + 200 * g, 60 + 195 * g, 55 + 190 * g]
    put(cx, y, c)
    if (z > 0.55) { put(cx + 1, y, c); put(cx, y + 1, c); put(cx + 1, y + 1, c) }
  }
  for (const [mx, my] of marks) for (let i = -5; i <= 5; i++) { put(Math.floor(mx * H) + i, Math.floor(my * H), [255, 90, 200]); put(Math.floor(mx * H), Math.floor(my * H) + i, [255, 90, 200]) }
  return rgb
}
const drift = (x, ms, p = [-9, -9, 0, 0], b = [0, 0, 0]) => { for (let t = 0; t < ms; t += 16) x.dust_step(16, ...p, ...b) }
{
  const N = 2500
  const start = () => { const x = make(); x.dust_init(N, AR, 5); drift(x, 3000); return x }
  let x = start()
  const calm = sky(x, N)
  // Pointer moves left to right through the middle.
  for (let i = 0; i < 50; i++) x.dust_step(16, 0.2 + i * 0.024, 0.5, 1.5, 0, 0, 0, 0)
  const wake = sky(x, N, [[1.38, 0.5]])
  x = start(); drift(x, 700, undefined, [1.1, 0.4, 1]); const beam = sky(x, N, [[1.1, 0.4]])
  drift(x, 2500, undefined, [1.1, 0.4, 1]); const beamLong = sky(x, N, [[1.1, 0.4]])
  drift(x, 8000); const after = sky(x, N)
  x = start(); x.dust_burst(0.8, 0.5, 500, 1); drift(x, 200); const burst = sky(x, N)
  drift(x, 700); const burst1 = sky(x, N)
  drift(x, 5000); const burst6 = sky(x, N)
  strip('dust', [calm, wake, beam, beamLong, after, burst, burst1, burst6], W, H, 2)
}
{
  const x = make()
  x.dust_step(16, 0, 0, 0, 0, 0, 0, 1); x.dust_burst(0, 0, 10, 1) // before init
  x.dust_init(0, 1, 1); x.dust_step(16, 0, 0, 0, 0, 0, 0, 1); x.dust_burst(0, 0, 10, 1)
  x.dust_init(0xffffffff, NaN, 1)
  const N = 4000
  const bad = () => dust(x, N).some((v, i) => !Number.isFinite(v) || (i % 4 === 0 ? v < -0.1 || v > 10.1 : v < -0.1 || v > 1.1))
  check(!bad(), 'dust init out of range')
  for (let i = 0; i < 3000; i++) {
    if (rnd() < 0.03) x.dust_burst(arg(0, 1.6), arg(0, 1), rnd() < 0.1 ? 0xffffffff : Math.floor(rnd() * 600), arg(0, 3))
    x.dust_step(arg(0, 100), arg(0, 1.6), arg(0, 1), arg(-8, 8), arg(-8, 8), arg(0, 1.6), arg(0, 1), arg(0, 1))
    if (i % 100 === 0) check(!bad(), 'dust out of range at ' + i)
  }
  for (const a of [NaN, -1, 1e30, Infinity, 0.001]) { x.dust_init(100, a, 2); drift(x, 500); check(finite(dust(x, 100)), 'aspect ' + a) }
  x.dust_init(N, 1.6, 3)
  const steady = [], beaming = []
  for (let i = 0; i < 600; i++) {
    let s = performance.now(); x.dust_step(16.7, 0.8, 0.5, 2, 1, 0, 0, 0); steady.push(performance.now() - s)
    s = performance.now(); x.dust_step(16.7, 0.8, 0.5, 2, 1, 0.8, 0.3, 1); beaming.push(performance.now() - s)
  }
  const a = median(steady), b = median(beaming)
  check(a < 1.5 && b < 1.5, `dust_step too slow ${a} ${b}`)
  console.log(`dust_step 4000: median ${a.toFixed(3)} ms, with beam ${b.toFixed(3)} ms`)
}
const dustTrace = (seed) => {
  const x = make(); x.dust_init(1000, 1.6, seed)
  for (let i = 0; i < 300; i++) {
    if (i % 70 === 5) x.dust_burst(0.5, 0.5, 100, 1)
    x.dust_step(5 + i % 30, (i % 97) / 60, (i % 53) / 53, 1, -1, 0.8, 0.3, (i % 200) / 200)
  }
  return Buffer.from(dust(x, 1000).buffer)
}
check(dustTrace(1).equals(dustTrace(1)), 'dust not deterministic')
check(!dustTrace(1).equals(dustTrace(2)), 'dust seed has no effect')

console.log(failed ? `${failed} checks FAILED` : 'all checks passed')
console.log('output: ' + out)
process.exit(failed ? 1 : 0)
