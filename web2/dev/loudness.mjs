// Measures the sounds as the page plays them, without a speaker.
//   bun web2/dev/loudness.mjs           loudness and harshness of each cue
//   bun web2/dev/loudness.mjs hour      one hour of a busy agent: cues per minute, loudness over time
// Loudness is K-weighted as in ITU-R BS.1770, at 48 kHz, both channels. "Momentary" is the loudest 400 ms.
// Cues are short, so a cue counts with the silence around it, as the ear hears it. "Tight" is the loudest 100 ms.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NAMES, GAIN, GAP, MASTER, LEVEL, VARIANTS, Mixer } from "../mix.js";

const FS = 48000, ex = (await WebAssembly.instantiate(readFileSync(join(import.meta.dir, "../klectr.wasm")), {})).instance.exports;
const memo = new Map();
export function cue(kind, variant) {
  const key = kind * 64 + variant; if (memo.has(key)) return memo.get(key);
  const n = ex.sfx_render(kind, variant), all = new Float32Array(ex.memory.buffer, ex.sfx_ptr(), n * 2), l = new Float32Array(n), r = new Float32Array(n);
  for (let i = 0; i < n; i++) { l[i] = all[i * 2]; r[i] = all[i * 2 + 1]; }
  memo.set(key, [l, r]); return [l, r];
}

// ---- K-weighting: the shelf of the head, then the high-pass

const biquad = (x, [b0, b1, b2, a1, a2]) => { const y = new Float64Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; } return y; };
const K1 = [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, .73248077421585], K2 = [1, -2, 1, -1.99004745483398, .99007225036621];
const weigh = (x) => biquad(biquad(x, K1), K2);
const lufs = (p) => -.691 + 10 * Math.log10(Math.max(p, 1e-12));
// Loudest window of `ms`, and the energy of the whole.
function loudest(ch, ms) {
  const w = Math.round(FS * ms / 1000), n = ch[0].length; let sum = 0, best = 0;
  for (let i = 0; i < n + w; i++) { if (i < n) for (const c of ch) sum += c[i] * c[i]; if (i >= w && i - w < n) for (const c of ch) sum -= c[i - w] * c[i - w]; if (sum > best) best = sum; }
  return best / w;
}

// ---- parts of the spectrum: DFT of the whole cue, in blocks

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) { const a = -2 * Math.PI / len; for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) { const c = Math.cos(a * k), s = Math.sin(a * k), p = i + k, q = p + len / 2, x = re[q] * c - im[q] * s, y = re[q] * s + im[q] * c; re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y; } }
}
function bands(x) {
  let n = 1; while (n < x.length) n <<= 1; const re = new Float64Array(n), im = new Float64Array(n); re.set(x); fft(re, im);
  let all = 0, mid = 0, high = 0, sum = 0;
  for (let i = 1; i < n / 2; i++) { const f = i * FS / n, p = re[i] ** 2 + im[i] ** 2; all += p; sum += p * f; if (f >= 2000 && f < 4000) mid += p; if (f >= 5000) high += p; }
  return { mid: mid / all, high: high / all, centre: sum / all };
}

export function measure(kind, variant, gain) {
  const ch = cue(kind, variant), k = ch.map((c) => weigh(c.map((v) => v * gain))), b = bands(ch[0]);
  let peak = 0; for (const c of ch) for (const v of c) peak = Math.max(peak, Math.abs(v * gain));
  return { m: lufs(loudest(k, 400)), t: lufs(loudest(k, 100)), peak: 20 * Math.log10(peak), ...b };
}
const max = (a, f) => Math.max(...a.map(f)), avg = (a, f) => a.reduce((s, x) => s + f(x), 0) / a.length;

function table() {
  console.log("K-weighted, as played (cue level x mix gain x master), loud = 1\ncue       momentary LUFS   spread  tight   peak dB   2-4 kHz  >5 kHz   centre");
  const rows = NAMES.map((name, k) => { const all = Array.from({ length: VARIANTS }, (_, v) => measure(k, v, LEVEL(k, v) * MASTER)); return { name, all, m: max(all, (x) => x.m) }; });
  for (const { name, all, m } of rows.sort((a, b) => b.m - a.m)) console.log(name.padEnd(9), m.toFixed(1).padStart(8), (m - Math.min(...all.map((x) => x.m))).toFixed(1).padStart(14), max(all, (x) => x.t).toFixed(1).padStart(8), max(all, (x) => x.peak).toFixed(1).padStart(8), (max(all, (x) => x.mid) * 100).toFixed(1).padStart(8) + "%", (max(all, (x) => x.high) * 100).toFixed(2).padStart(7) + "%", avg(all, (x) => x.centre).toFixed(0).padStart(7) + " Hz");
}

// ---- one hour. Jobs come one after another. The user looks at the job. All cues pass the real `Mixer`.

export function hour(seed = 7) {
  let s = seed; const rnd = () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296), ex_ = (mean) => -Math.log(1 - rnd()) * mean;
  const mix = new Mixer(rnd), got = [], ask = { n: 0 };
  const say = (t, name, loud = 1) => { ask.n++; const kind = NAMES.indexOf(name), p = mix.ask(kind, t * 1000, { loud }); if (p) got.push({ t, kind, ...p }); };
  let t = 0;
  while (t < 3600) {
    say(t, "take"); t += 4; say(t, "pass"); t += 30; say(t, "pass");
    for (const end = t + 420 + rnd() * 300; t < end;) { // tools come in groups
      const group = 1 + Math.floor(rnd() * 6);
      for (let i = 0; i < group; i++) { say(t, "pop"); if (rnd() < .22) say(t + .2, "blub", .5); t += .3 + ex_(1.6); }
      t += ex_(7);
    }
    if (rnd() < .4) { say(t, "call"); t += 20; say(t, "press"); }
    say(t, "pass"); t += 12; if (rnd() < .3) { say(t, "fail", .5); t += 90; } say(t, "pass"); t += 15; say(t, "pass"); t += 60; say(t, "done"); say(t + .1, "chirp", .8); t += 8 + ex_(20);
  }
  return { got: got.filter((g) => g.t < 3600), asked: ask.n };
}
function report() {
  const { got, asked } = hour();
  const per = (k) => got.filter((g) => g.kind === k).length / 60;
  console.log(`one hour: ${asked} asked, ${got.length} played, ${(got.length / 60).toFixed(1)} each minute`);
  console.log(NAMES.map((n, k) => per(k) && `${n} ${per(k).toFixed(2)}/min`).filter(Boolean).join(", "));
  // The sum as K-weighted power, in minutes.
  const power = new Float64Array(60), peaks = new Float64Array(60).fill(-99);
  for (const g of got) { const v = g.gain * MASTER, key = `${g.kind}.${g.variant}`, one = (report.memo ??= new Map()).get(key) || (() => { const k = cue(g.kind, g.variant).map(weigh); let e = 0; for (const c of k) for (const x of c) e += x * x; const r = { e, m: loudest(k, 400) }; report.memo.set(key, r); return r; })(); const i = Math.min(59, g.t / 60 | 0); power[i] += one.e * v * v / (60 * FS); peaks[i] = Math.max(peaks[i], lufs(one.m * v * v)); }
  console.log("ten minutes at a time: average LUFS, loudest cue (momentary LUFS), cues each minute");
  for (let i = 0; i < 6; i++) console.log(`${String(i * 10).padStart(4)} min  ${lufs(power.slice(i * 10, i * 10 + 10).reduce((a, b) => a + b) / 10).toFixed(1)}   ${Math.max(...peaks.slice(i * 10, i * 10 + 10)).toFixed(1)}   ${(got.filter((g) => g.t >= i * 600 && g.t < i * 600 + 600).length / 10).toFixed(1)}`);
  let same = 0; const last = {}; for (const g of got) { if (last[g.kind] === g.variant) same++; last[g.kind] = g.variant; } console.log(`the same variant two times in a row: ${same}`);
  const pops = got.filter((g) => g.kind === 2).map((g) => 20 * Math.log10(g.gain / GAIN[2])).sort((a, b) => a - b); console.log(`pop level under load: median ${pops[pops.length >> 1].toFixed(1)} dB, quietest ${pops[0].toFixed(1)} dB; gaps: ${GAP[2]} ms at rest`);
}
if (import.meta.main) process.argv[2] === "hour" ? report() : table();
