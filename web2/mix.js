// How loud each cue is, and when it may sound. No Web Audio here, so dev/loudness.mjs can measure the same rules.
export const NAMES = ["tick", "take", "pop", "pass", "call", "done", "fail", "press", "chirp", "whoosh", "blub", "sleep", "beam", "hum", "hatch", "break", "freeze"];
const TICK = 0, POP = 2, CALL = 4, DONE = 5, FAIL = 6, CHIRP = 8, WHOOSH = 9, BLUB = 10, SLEEP = 11, HATCH = 14, BREAK = 15, FREEZE = 16;

// The gain that brings each cue to its place, measured with dev/loudness.mjs (K-weighted, loudest 400 ms):
// call -20, done -20.5 | take -25, break -25, fail -26, pass -26.5 | hatch -28, chirp -30, freeze -31 | whoosh -35, beam -38, press -39, blub -42, pop -45, sleep -46, tick -49 | hum -56 LUFS.
export const GAIN = [.412, .439, .417, .639, .447, .480, .314, .417, .238, .163, .163, .088, .113, .031, .361, .409, .223];
// The eight voices are not equally loud by themselves.
const VOICE = [1, 1.02, 1.06, 1.65, .95, .79, .94, 1.06];
export const LEVEL = (kind, variant) => GAIN[kind] * (kind === CHIRP ? VOICE[variant % 8] : 1);
export const MASTER = 1;

// No sound comes two times in the same form, so the ear does not get tired. klectr.wasm makes the variants: each layer of a cue has
// its own timing, length and color. On top of that, each play gets its own pitch and brightness.
// A variant of chirp is one of eight voices + 8 x one of eight pitches.
export const VARIANTS = 16;
const PITCH = [1, .955, 1.045, .925, 1.075, .975, 1.025, 1.10];       // as in wasm2/sfx.blood
export const pitchOf = (kind, variant) => PITCH[(kind === CHIRP ? variant >> 3 : variant) % 8];
// How far the pitch of a play may go: small sounds far, melodies less, so they stay themselves.
const FREE = [.12, .06, .12, .06, .05, .04, .05, .12, .07, .10, .14, .06, 0, 0, .09, .10, .09], STEP = .03, SHINE = 3;

// Least time between two cues of one kind in ms.
export const GAP = [110, 200, 420, 200, 900, 900, 900, 60, 160, 420, 260, 3000, 0, 0, 900, 900, 900];
// Nobody needs these when the window is hidden, or right after something important.
const SOFT = new Set([TICK, POP, BLUB, SLEEP, WHOOSH]);
const BIG = new Set([CALL, DONE, FAIL, HATCH, BREAK, FREEZE]);
// A sound that comes again and again gets quieter and rarer: [dB for each repeat, most dB, part of GAP for each repeat].
// After a minute with no such sound it is fresh again.
const TIRED = { [TICK]: [.5, 6, .1], [POP]: [1, 9, .55], [BLUB]: [1, 8, .7], [WHOOSH]: [1, 6, .5], [CHIRP]: [.7, 5, .3] };
const REST = 40000;
// The constant sounds of the UFO are a greeting, not a drone: the hum, and the soft light over a pod or a result.
// They fade in when the UFO wakes, hold, then fade out. Only sleep makes them fresh again, a short pause of the user does not.
// Hold and fade are in seconds of audio time.
export const HUM_HOLD = 8, HUM_FADE = 4;
export class Hum {
  constructor() { this.at = null; }
  // 0..1: how much of the greeting is left.
  level(asleep, t) {
    if (asleep) { this.at = null; return 0; }
    if (this.at === null) this.at = t;
    const age = Math.max(0, t - this.at);
    return age <= HUM_HOLD ? 1 : Math.max(0, 1 - (age - HUM_HOLD) / HUM_FADE);
  }
  // The levels of the two loops. `here`: the user is here, else the hum is silent. `soft`: the beam is only the soft light.
  // The beam that takes a link always sounds.
  loops(beam, here, asleep, soft, t) {
    const left = this.level(asleep, t);
    return { beam: soft ? beam * left : beam, hum: here ? left : 0 };
  }
}

export class Mixer {
  constructor(random = Math.random) { this.random = random; this.last = NAMES.map(() => -1e9); this.any = this.big = -1e9; this.heat = NAMES.map(() => 0); this.bags = new Map(); this.was = []; }

  // A bag of variants, for chirp of voices. Each comes one time before any comes again, and never two times in a row.
  pick(kind) {
    let bag = this.bags.get(kind); if (!bag) this.bags.set(kind, (bag = { left: [], was: -1 }));
    if (!bag.left.length) bag.left = Array.from({ length: kind === CHIRP ? 8 : VARIANTS }, (_, i) => i);
    let i = Math.floor(this.random() * bag.left.length); if (bag.left[i] === bag.was) i = (i + 1) % bag.left.length;
    return (bag.was = bag.left.splice(i, 1)[0]);
  }

  // One play of a cue: {variant, rate, shine in dB}. Its pitch is always at least STEP away from the play before.
  vary(kind, variant = null) {
    let v = variant ?? this.pick(kind); if (kind === CHIRP) v = v % 8 + 8 * Math.floor(this.random() * 8);
    const free = FREE[kind], base = pitchOf(kind, v), was = this.was[kind]; let rate = 1 - free + this.random() * 2 * free;
    if (was && Math.abs(base * rate / was - 1) < STEP) { const up = was * (1 + STEP * 1.1) / base, down = was * (1 - STEP * 1.1) / base; rate = Math.abs(up - 1) < Math.abs(down - 1) ? up : down; }
    this.was[kind] = base * rate;
    return { variant: v, rate, shine: (this.random() * 2 - 1) * SHINE };
  }

  // null: stay silent. Else {variant, gain, rate, shine}.
  ask(kind, now, { loud = 1, variant = null, hidden = false } = {}) {
    const since = now - this.last[kind], [step, most, wait] = TIRED[kind] || [0, 0, 0], heat = this.heat[kind] * Math.exp(-Math.max(0, since) / REST);
    if (since < GAP[kind] * (1 + Math.min(heat, 10) * wait)) return null;
    if (SOFT.has(kind) && (hidden || now - this.any < 80 || now - this.big < 800)) return null;
    this.last[kind] = this.any = now; this.heat[kind] = heat + 1; if (BIG.has(kind)) this.big = now;
    const one = this.vary(kind, variant), db = Math.min(most, heat * step) + this.random() * 1.2;
    return { ...one, gain: LEVEL(kind, one.variant) * loud * 10 ** (-db / 20) };
  }
}
