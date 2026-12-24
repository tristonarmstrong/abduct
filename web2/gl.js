// The WebGL painter. It knows how to draw each member of the cast, not why it moves.
import { CAST } from "./cast.js";

const HEAD = "#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n";
// A quad in the pixels of the source picture. M puts it on the page.
const VERT = `attribute vec2 a; uniform vec4 box; uniform mat3 M; uniform vec2 view; varying vec2 p;
void main(){ p = mix(box.xy, box.zw, a); vec2 q = (M * vec3(p, 1.)).xy; gl_Position = vec4(q.x / view.x * 2. - 1., 1. - q.y / view.y * 2., 0., 1.); }`;
const TILE = `varying vec2 p; uniform sampler2D tex, maps; uniform vec4 at, part; uniform float fade;
uniform vec4 spot; uniform vec3 spotCol;
const vec2 ATLAS = vec2(${CAST.w}., ${CAST.h}.);
float within(vec2 q, vec4 b){ vec2 i = step(b.xy, q) * step(q, b.zw); return i.x * i.y; }
vec2 uvOf(vec2 q, vec4 t, vec4 b){ return (t.xy + (clamp(q, b.xy + .5, b.zw - .5) - b.xy) * t.zw / (b.zw - b.xy)) / ATLAS; }
vec4 look(vec2 q){ return texture2D(tex, uvOf(q, at, part)) * within(q, part); }
vec3 lit(vec3 c, vec2 q){ float d = length(q - spot.xy) / spot.z; return c + (c * 1.4 + .03) * spotCol * spot.w * exp(-d * d * 1.6); }
`;
const SMOOTH = "float sm(float a, float b, float x){ float t = clamp((x - a) / (b - a), 0., 1.); return t * t * (3. - 2. * t); }\n";
const NOISE = `float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
`;
const v2 = (a) => `vec2(${a[0].toFixed(2)}, ${a[1].toFixed(2)})`;
const I = CAST.iris, S = CAST.shine;

const FRAG = {
  body: TILE + SMOOTH + `uniform float breath, screen, key, happy; uniform vec3 tint;
void main(){
  float lift = texture2D(maps, uvOf(p, at, part)).r;
  vec2 q = p + vec2((p.x - 600.) * -.010 * lift * breath, lift * breath * 3.4);
  vec4 c = look(q); vec3 m = texture2D(maps, uvOf(q, at, part)).rgb;
  vec3 k = c.rgb;
  // The screen lights the front of the hoodie and the hand side of the keys.
  float d = length((p - vec2(520., 610.)) / vec2(150., 170.));
  k += (k * 1.25 + .012 * c.a) * tint * screen * exp(-d * d * 1.5) * sm(.05, .6, lift + .3 * step(560., p.x));
  k += vec3(.30, .38, 1.) * m.g * (.10 + .22 * key) * c.a;
  k = mix(k, (vec3(.62, 1., .76) + .12) * c.a, m.b * clamp(.12 + key * .85 + happy * .5, 0., 1.));
  float halo = length((p - vec2(385., 682.)) / vec2(105., 85.));
  k += tint * .10 * key * exp(-halo * halo * 2.) * c.a;
  gl_FragColor = vec4(lit(k, p), c.a) * fade;
}`,
  hand: TILE + `uniform vec3 fingers; uniform float slide, screen; uniform vec3 tint;
float g(vec2 q, vec2 c, float r){ vec2 d = (q - c) / r; return exp(-dot(d, d)); }
void main(){
  vec2 q = p; float free = clamp((655. - p.x) / 60., 0., 1.); free = free * free * (3. - 2. * free);
  q.x -= slide * free;
  q.y += free * (fingers.x * g(p, vec2(574., 752.), 15.) + fingers.y * g(p, vec2(560., 738.), 15.) + fingers.z * g(p, vec2(551., 718.), 13.));
  vec4 c = look(q); vec3 k = c.rgb * (1. + tint * .5 * screen * clamp((640. - p.x) / 90., 0., 1.));
  gl_FragColor = vec4(lit(k, p), c.a) * fade;
}`,
  ant: TILE + SMOOTH + `uniform vec2 root, tip; uniform float bend, glow;
void main(){
  vec2 r = p - root; float d = length(r), w = clamp((d - 5.) / (length(tip - root) - 38.), 0., 1.); w = 1.2 * pow(w, 1.35); // the ball at the end turns as one piece
  float t = -bend * w, c = cos(t), s = sin(t);
  vec2 q = root + vec2(c * r.x - s * r.y, s * r.x + c * r.y);
  vec4 k = look(q); float b = sm(46., 18., length(q - tip));
  k.rgb += (k.rgb * vec3(.55, .75, .5) + vec3(.10, .20, .06) * k.a) * b * glow;
  gl_FragColor = vec4(lit(k.rgb, p), k.a) * fade;
}`,
  head: TILE + SMOOTH + `uniform vec4 lidsAt, irisAt; uniform vec2 turn, gaze, lids; uniform float low, brow, sad, smile, wide, screen, tips; uniform vec3 tint;
float g(vec2 q, vec2 c, vec2 r){ vec2 d = (q - c) / r; return exp(-dot(d, d)); }
void main(){
  // Inside the outline the face lies on a ball: it slides when the head turns, the outline stays.
  vec2 r = p - vec2(533., 332.); vec2 e = vec2(r.x * .956 - r.y * .292, r.x * .292 + r.y * .956) / vec2(180., 150.);
  float k = max(0., 1. - dot(e, e)); k = 1. - (1. - k) * (1. - k);
  vec2 q = p - turn * k;
  float bl = g(q, vec2(412., 292.), vec2(44., 17.)), br = g(q, vec2(596., 238.), vec2(46., 17.));
  q.y += brow * (bl + br) - sad * (bl * (412. - q.x) + br * (q.x - 596.)) / 30.;
  q.y += smile * (g(q, vec2(499., 446.), vec2(24., 20.)) + g(q, vec2(599., 417.), vec2(24., 20.)) - .5 * g(q, vec2(548., 446.), vec2(30., 16.)));
  vec4 c = look(q); vec3 m = texture2D(maps, uvOf(q, at, part)).rgb * within(q, part);
  bool left = q.x < 530.;
  float shut = left ? lids.x : lids.y, t = m.g * 1.5 - .25;
  vec4 iris = left ? vec4(${I.l.map((n) => n.toFixed(2))}) : vec4(${I.r.map((n) => n.toFixed(2))});
  vec4 shine = left ? vec4(${S.l.map((n) => n.toFixed(2))}) : vec4(${S.r.map((n) => n.toFixed(2))});
  vec2 o = (q - iris.xy - gaze) / iris.zw; float l = length(o);
  float edge = .775, wd = clamp(edge + wide, .6, .9);
  float l2 = l < wd ? l * edge / wd : edge + (l - wd) * (1. - edge) / (1. - wd);
  vec2 n = l > 0. ? o / l * l2 : o;
  vec4 ir = texture2D(tex, (irisAt.xy + irisAt.zw * .5 + n * 74.) / ATLAS) * step(l, 1.03);
  vec3 eye = c.rgb * (1. - .16 * sm(1.22, .98, l));
  eye = eye * (1. - ir.a) + ir.rgb;
  float top = shut * .9;
  eye *= 1. - .42 * sm(.26, 0., t - top) * m.r;
  // The light on the eye belongs to the room, so it moves only a little with the pupil.
  vec2 h = (q - shine.xy - gaze * .30) / shine.zw; eye = mix(eye, vec3(.985, .99, 1.), sm(1.08, .88, length(h)));
  vec2 h2 = (q - iris.xy - gaze * .55 - vec2(-15., 21.)) / vec2(7., 4.6); eye += vec3(.30, .42, .55) * .5 * sm(1.3, .2, length(h2)) * step(l, .98);
  vec3 col = mix(c.rgb, eye, m.r * c.a);
  // Lids: skin comes down over the ball, and the lash rides on its edge.
  float on = sm(.0, .10, max(shut, low)), aa = .018;
  float cover = max(sm(top + aa, top - aa, t) * step(.001, shut), sm(1. - low - aa, 1. - low + aa, t) * step(.001, low));
  float skinOn = sm(0., .48, m.b), eyeOn = sm(.55, .95, m.b);
  float ringed = t < 0. ? sm(0., .10, shut) : t > 1. ? sm(0., .06, max(shut * .5, low)) : 1.;
  vec4 skin = texture2D(tex, uvOf(q, lidsAt, part));
  skin.rgb *= 1. - .20 * sm(top - .16, top, t) * step(t, top) ;
  col = mix(col, skin.rgb, cover * ringed * skinOn * on);
  float line = sm(.050, .022, abs(t - top + .028)) * step(.001, shut) * on * eyeOn;
  float side = step(-.02, t) * step(t, 1.04);
  col = mix(col, vec3(.055, .06, .08), line * side * .95);
  col += col * tint * .55 * screen * exp(-dot(p - vec2(480., 500.), p - vec2(480., 500.)) / 17000.);
  col += (col * .9) * vec3(.6, 1., .5) * tips * (g(p, vec2(400., 215.), vec2(80.)) + g(p, vec2(585., 160.), vec2(80.)));
  gl_FragColor = vec4(lit(col, p), 1.) * c.a * fade;
}`,
  ufo: TILE + SMOOTH + `uniform float time, power, alarm;
void main(){
  vec4 c = look(p); vec3 m = texture2D(maps, uvOf(p, at, part)).rgb;
  float x = (p.x - 150.) / 140., run = .5 + .5 * sin(x * 7. - time * 3.2);
  vec3 blue = vec3(.36, .80, 1.);
  float w = m.r * (.25 + .9 * run) * power, b = m.g * (.25 + .5 * (.5 + .5 * sin(x * 4. + time * 2.1))) * power;
  vec3 k = c.rgb * mix(1., .55, (m.r + m.g) * (1. - min(power, 1.)));
  k += (blue * w * .55 + mix(blue, vec3(.45, .5, 1.), .5) * b * .5) * c.a;
  k = mix(k, k.brg * vec3(1.25, .5, .6), alarm * max(m.r, m.g));
  // The glass is thin: the page shows through a little, and light runs over it.
  float glass = m.b; float sweep = exp(-pow((x + .8 - fract(time * .07) * 2.6) * 6. + (p.y - 40.) * .03, 2.));
  k += vec3(.5, .62, .8) * glass * sweep * .16;
  float a = c.a * (1. - .16 * glass);
  gl_FragColor = vec4(lit(k * (1. - .10 * glass), p), a) * fade;
}`,
  plain: TILE + "void main(){ vec4 c = look(p); gl_FragColor = vec4(lit(c.rgb, p), c.a) * fade; }",
  glow: "varying vec2 p; uniform vec4 col; uniform float hard; void main(){ float d = length(p); float a = pow(max(0., 1. - d), hard); gl_FragColor = vec4(col.rgb * a, col.a * a); }",
  item: `varying vec2 p; uniform sampler2D tex; uniform vec4 shade; void main(){ vec4 c = texture2D(tex, p); gl_FragColor = vec4(c.rgb * shade.x + vec3(.36, .8, 1.) * shade.y * c.a, c.a) * shade.z; }`,
  room: HEAD_ROOM(),
  beam: NOISE + SMOOTH + `varying vec2 p; uniform float time, power, len, mouth, foot; 
void main(){
  float v = p.y, wide = mix(mouth, foot, pow(v, .85)), u = p.x / wide, au = abs(u);
  float body = sm(1., .30, au), rim = exp(-pow((au - .93) * 11., 2.)) * .55;
  // Rings: a slice of a cone is an ellipse, so the front of each ring hangs lower.
  float bow = sqrt(max(0., 1. - min(u * u, 1.))) * (.028 + .05 * v);
  float r1 = fract((v - bow) * len / 58. + time * 1.15), r2 = fract((v + bow) * len / 58. + time * 1.15);
  float rings = (exp(-pow((r1 - .5) * 9., 2.)) + .35 * exp(-pow((r2 - .5) * 9., 2.))) * step(au, .97);
  float dust = noise(vec2(u * 5. + sin(v * 3. + time) * .4, v * len / 90. + time * 1.5)) * noise(vec2(u * 11. - time * .3, v * len / 36. + time * 2.6));
  float a = body * (.20 + .42 * dust) + rim * .5 + rings * .30 * (1. - .4 * au);
  a *= sm(0., .05, v) * (1. - .62 * v) * sm(1., .82, v) * step(au, 1.4);
  float core = exp(-u * u * 7.) * .22 * (1. - v);
  vec3 c = mix(vec3(.30, .72, 1.), vec3(.56, .58, 1.), au * .7 + .2 * v);
  gl_FragColor = vec4((c * a + vec3(.75, .93, 1.) * core * sm(0., .05, v) * sm(1., .7, v)) * power, 0.);
}`,
  goo: NOISE + SMOOTH + `varying vec2 p; uniform vec4 balls[32]; uniform float px, time, dim, alarm, need, glass, hot, lampOn, bare; uniform vec2 lamp;
uniform vec4 face, eyes; uniform vec2 gaze, roots; uniform float lid, wide, blue, hatch, broken, ice, grown, sway;
float box(vec2 q){ q -= vec2(.5, .5); float r = q.y < 0. ? .46 : .17; vec2 d = abs(q) - vec2(.485, .485) + r; return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - r; }
float ink(float d){ return clamp(-d * face.z / px + .5, 0., 1.); }
// The edge of the open glass: a smooth lip after it hatched, teeth when it is broken. Above it there is no glass.
float tri(float x){ return abs(fract(x) - .5) * 2.; }
float rimAt(float x){ return mix(-1., .60 + .030 * sqrt(max(0., 1. - pow((x - .5) / .485, 2.))), hatch) + broken * (1.12 + .40 * sm(.12, .80, x) + .12 * tri(x * 3.7 + .1) + .05 * tri(x * 9.3)); }
float line(vec2 q, vec2 a, vec2 b){ vec2 d = b - a; return length(q - a - d * clamp(dot(q - a, d) / dot(d, d), 0., 1.)); }
void main(){
  float f = 0., glow = 0., fs = 0.; vec2 gr = vec2(0.), gs = vec2(0.);
  for (int i = 0; i < 32; i++) {
    vec4 b = balls[i]; vec2 d = p - b.xy; float d2 = dot(d, d) + 1e-5, w = b.z * b.z / d2; w *= w;
    f += w; gr -= w * 4. * d / d2;
    // The same balls with a soft centre give the height and the slope, so no ball shows by itself.
    float r2 = b.z * b.z, s2 = d2 + r2 * 1.6 + .0012, q = r2 / s2; q *= q; fs += q; gs -= q * 4. * d / s2; glow += q * b.w;
  }
  glow = fs > 0. ? glow / fs : 0.; float L = log(max(f, 1e-6)); vec2 gl = gr / max(f, 1e-6);
  float dist = L / max(length(gl), 1.);                         // about the distance to the skin of the goo
  float a = clamp(dist / px + .5, 0., 1.);
  float deepIn = L / clamp(length(gl), 1., 34.), h = clamp(deepIn / .15, 0., 1.) * (.72 + .28 * clamp((sqrt(fs) - .35) * 1.2, 0., 1.)); float z = sqrt(max(0., 1. - (1. - h) * (1. - h)));
  vec2 sl = gs / max(fs, 1e-5), nn = sl / max(length(sl), 5.);
  vec3 n = normalize(vec3(-nn * (1. - h * .92), z + .12));
  vec3 deep = mix(vec3(.030, .17, .115), vec3(.06, .36, .22), z), bright = vec3(.525, .89, .65);
  deep = mix(deep, vec3(.21, .12, .36), need); bright = mix(bright, vec3(.80, .62, .98), need);
  deep = mix(deep, vec3(.20, .045, .05), alarm); bright = mix(bright, vec3(.95, .38, .36), alarm);
  deep = mix(deep, vec3(.03, .13, .24), blue); bright = mix(bright, vec3(.44, .80, 1.), blue);
  deep = mix(deep, vec3(.17, .25, .34), ice); bright = mix(bright, vec3(.62, .78, .92), ice);
  mat2 R = mat2(.80, .60, -.60, .80); vec2 sp = R * p * 4.2 + vec2(time * .10, -time * .17);
  float swirl = noise(sp + 1.6 * noise(R * sp * .9 - time * .06)); swirl = swirl * .62 + .38 * noise(R * sp * 2.1 + 3.7); swirl = sm(.25, .85, swirl) * .62;
  vec3 c = deep + bright * (swirl * .55 + glow * .62 + hot * .14) * (.35 + .65 * z);
  c += bright * .50 * pow(1. - z, 2.2);                          // thin edge: light goes through
  c += bright * .34 * sm(.2, 1., n.y) * (1. - z * .5);           // light that the goo bends to its far side
  float spec = pow(max(0., dot(n, normalize(vec3(-.42, -.62, .66)))), 46.), soft = pow(max(0., dot(n, normalize(vec3(-.3, -.75, .6)))), 7.);
  c += vec3(.95, 1., .97) * spec * .85 + bright * soft * .20;
  float near = exp(-dot(p - lamp, p - lamp) * 14.) * lampOn; c += bright * near * .28;
  // The antennae: they start at the skin of the goo and grow with the job.
  float ant = 0.; vec3 antC = vec3(0.);
  if (grown > .02) for (int i = 0; i < 2; i++) {
    float sd = i == 0 ? -1. : 1., len_ = face.z * (.35 + 1.35 * grown), y0 = (i == 0 ? roots.x : roots.y) + face.z * .5, room_ = y0 - face.z * .5 - .10; len_ = mix(min(len_, max(.03, room_)), len_, hatch); float t = clamp((y0 - p.y) / (len_ + face.z * .5), 0., 1.);
    float lean = sd * face.z * (.42 + .72 * t * t) + sway * face.z * .10 * t * t; vec2 tip = vec2(face.x + sd * face.z * 1.14 + sway * face.z * .10, y0 - len_ - face.z * .5);
    float stalk = max(abs(p.x - face.x - lean) * .8 - face.z * mix(.13, .075, t), max(p.y - y0, tip.y - p.y)), bulb = length(p - tip) - face.z * (.13 + .12 * grown), d = min(stalk, bulb);
    float k = clamp(-d / px + .5, 0., 1.), lit_ = sm(.9, .0, length((p - tip) / face.z + vec2(.08, .10)) / .34);
    antC = mix(antC, deep * 1.2 + bright * (bulb < stalk ? .55 + .55 * lit_ : .34), k); ant = max(ant, k);
    glow += 0.; antC += bright * exp(-max(bulb, 0.) / face.z * 5.) * .22 * hatch * (1. - k);
  }
  // The face.
  if (face.w > .01) {
    vec2 e0 = (p - face.xy) / face.z; float side = e0.x < 0. ? -1. : 1.; vec2 e = e0 - vec2(side * .62, 0.);
    vec3 dark = vec3(.035, .05, .065); float big = 1. + .16 * wide;
    vec2 o = e / vec2(.40 * big, .47 * big * lid); float white = ink((length(o) - 1.) * .40 * lid) * eyes.x;
    c = mix(c, dark, ink((length(e / vec2(.46 * big, .53 * big * lid)) - 1.) * .46 * lid) * eyes.x * face.w * .55);
    vec2 u = e - gaze * vec2(.13, .15) * lid; vec3 ball = mix(vec3(.96, .97, .93), dark, ink((length(u / vec2(.27, .32)) - 1.) * .27));
    ball = mix(ball, vec3(1.), ink(length(u - vec2(-.09, -.13)) - .085)); c = mix(c, ball * (.80 + .20 * sm(-.5, .1, e.y)), white * face.w * sm(.08, .30, lid));
    float arcUp = max(abs(length(e - vec2(0., .20)) - .36) - .085, e.y - .08), arcDn = max(abs(length(e + vec2(0., .24)) - .38) - .075, .02 - e.y);
    float x_ = min(line(e, vec2(-.25), vec2(.25)), line(e, vec2(-.25, .25), vec2(.25, -.25))) - .09;
    float m = ink(arcUp) * eyes.y; m = max(m, ink(x_) * eyes.z); m = max(m, ink(arcDn) * eyes.w);
    // The mouth: a smile, a small "o" for a question, a sad bow.
    vec2 q = e0 - vec2(0., .50); float smile = max(abs(length(q + vec2(0., .18)) - .30) - .06, .02 - q.y), grin = max(length(q / vec2(.34, .36)) - 1., -q.y) * .34, sad = max(abs(length(q - vec2(0., .34)) - .28) - .06, q.y - .12);
    m = max(m, ink(smile) * eyes.x * (1. - wide)); m = max(m, ink((length((q - vec2(0., .12)) / vec2(.13, .16)) - 1.) * .13) * wide); m = max(m, ink(grin) * eyes.y); m = max(m, ink(sad) * eyes.z);
    c = mix(c, dark, m * face.w * .92);
    c += bright * .10 * eyes.y * face.w * exp(-dot(vec2(abs(e0.x) - 1.12, e0.y - .38), vec2(abs(e0.x) - 1.12, e0.y - .38)) * 22.);
  }
  c *= dim;
  float out_ = exp(-max(0., -dist) * 17.) * (1. - a) * (.22 + .5 * glow + .2 * hot) * dim;
  vec4 col = vec4(c * a + bright * out_ * .42, a);
  // The jar in front of it.
  float s = box(p), in_ = clamp(-s / px + .5, 0., 1.), open_ = max(hatch, broken);
  float below = open_ > .01 ? clamp((p.y - rimAt(p.x)) / px * .5 + .5, 0., 1.) : 1.;
  col *= mix(1., mix(in_, 1., (1. - below) * open_), 1. - bare);
  col = mix(col, vec4(antC * dim, 1.), ant * (1. - col.a));
  col.rgb += antC * (1. - ant) * dim * (1. - col.a);
  if (broken > .01) {                                            // the goo that ran out, and the pieces of the glass
    vec2 w = vec2(p.x - 1.03, p.y - 1.0); w.x += .02 * sin(p.x * 40.); float d = max(length(w / vec2(.30, .055)) - 1., 0.) * .055, k = clamp((1. - length(w / vec2(.30, .055))) * .055 / px + .5, 0., 1.) * broken * step(p.y, 1.004);
    vec3 pool = deep * .9 + bright * (.18 + .55 * exp(-pow((p.y - .965) / .010, 2.)) * sm(.30, .05, abs(w.x)));
    col = mix(col, vec4(pool, 1.), k * (1. - col.a * in_));
    for (int i = 0; i < 3; i++) {
      float fi = float(i); vec2 g0 = vec2(-.20 + fi * .075 + (fi > 1. ? 1.30 : 0.), .999), z_ = p - g0; float hh = .045 + .030 * hash(vec2(fi, 9.)), ww = .026, tilt = (hash(vec2(fi, 4.)) - .5) * .9;
      z_.x += z_.y * tilt; float sh = max(abs(z_.x) - ww * (1. + z_.y / hh), max(z_.y, -z_.y - hh)), l = clamp(-sh / px + .5, 0., 1.);
      col = mix(col, vec4(vec3(.42, .43, .44), .5), l * .45 * broken); col.rgb += vec3(.8) * exp(-pow(sh / (px * .9), 2.)) * .40 * broken;
    }
  }
  float edge = exp(-pow(s / (px * 1.1), 2.)), up = sm(.95, .0, p.y), lt = sm(.75, .1, p.x + p.y * .35);
  float wall = sm(-.075, 0., s) * in_;
  if (hatch > .01) {                                             // the far side of the open glass, behind the goo
    float far = .60 - .030 * sqrt(max(0., 1. - pow((p.x - .5) / .485, 2.))), l = exp(-pow((p.y - far) / (px * 1.3), 2.)) * step(abs(p.x - .5), .485) * hatch * (1. - col.a);
    col += vec4(vec3(.95, .97, .95) * .34, .2) * l;
  }
  vec3 g = vec3(.93, .91, .87) * (edge * (.16 + .30 * lt * up) + wall * wall * (.035 + .09 * lt)) + bright * wall * wall * .12 * dim * sm(.2, 1., p.y);
  vec2 q = p - vec2(.5); float arc = exp(-pow((length(q - vec2(.03, .02)) - .405) / .011, 2.)) * sm(.35, .9, dot(normalize(q), normalize(vec2(-.78, -.62))));
  g += vec3(1.) * arc * .34 + vec3(.9, 1., .95) * near * edge * .6;
  if (open_ > .01) {
    float rim = rimAt(p.x), lip = exp(-pow((p.y - rim) / (px * mix(1.6, 1.3, broken) * (1. + broken * 1.6)), 2.)) * in_;
    g = g * below + vec3(.95, .97, .95) * lip * mix(.52, .62, broken);
    // The cracks go down from the teeth.
    float cr = min(min(line(p, vec2(.10, .34), vec2(.19, .47)), line(p, vec2(.19, .47), vec2(.15, .63))), min(line(p, vec2(.19, .47), vec2(.31, .53)), line(p, vec2(.86, .66), vec2(.79, .80))));
    g += vec3(.95) * exp(-pow(cr / (px * .8), 2.)) * .42 * broken * below;
  }
  if (ice > .01) {                                               // frost grows from the wall and from the floor
    vec2 v = p - vec2(.5, .58); float an = atan(v.x, -v.y), needle = noise(vec2(an * 9., 1.)) * .6 + tri(an * 5.3 + noise(vec2(an * 3., 7.))) * .4;
    float deep_ = (.035 + .15 * needle * needle) * ice, fr = sm(-deep_, -deep_ * .15, s), snow = sm(-.012, .012, p.y - 1.0 + ice * (.07 + .05 * noise(vec2(p.x * 7., 2.))));
    float grain = .72 + .28 * noise(p * 46.); fr = max(fr * (.45 + .55 * sm(-deep_ * .6, 0., s)), snow * .92) * grain * in_;
    col.rgb = mix(col.rgb, vec3(.74, .84, .94) * (.72 + .28 * sm(1., .1, p.y)), fr * .78); col.a = max(col.a, fr * .78); g *= 1. + .5 * ice;
  }
  col.rgb += g * glass; col.a = max(col.a, (edge * .15 + in_ * .10) * glass * below);
  gl_FragColor = col;
}`,
  // A glass tube in its own space, in pixels: x goes along it. A straight tube is the line y = 0 from 0 to n.
  // A way back goes down at x = 0, along at depth d, and up at x = n. s is the way of the goo from the start.
  tube: SMOOTH + `varying vec2 p; uniform vec4 way; uniform vec2 goo; uniform float r, px, time, live, faint; uniform vec3 col;
void main(){
  float n = way.x, d = way.y, c, s, in_ = 1.;
  if (d < 1.) { c = abs(p.y); s = p.x; in_ = clamp(min(p.x, n - p.x) / px + .5, 0., 1.); }
  else {
    float R = min(12., d * .8); vec2 q = vec2(abs(p.x - n * .5) - n * .5 + R, p.y - d + R);
    c = abs((q.x > 0. && q.y > 0. ? length(q) : max(q.x, q.y)) - R);
    s = q.y > q.x ? d - way.z + p.x : p.x < n * .5 ? p.y - way.z : d - way.z + n + d - p.y;
    in_ = clamp((p.y - (p.x < n * .5 ? way.z : way.w)) / px + .5, 0., 1.);
  }
  float wall = exp(-pow((c - r) / (px * .9), 2.)), hole = clamp((r - c) / px + .5, 0., 1.);
  float w = r * (.64 + .10 * live * sin(s * .10 - time * 9.)), e = max(goo.x + w - s, s - goo.y + w), g = length(vec2(max(e, 0.), c)) - w;
  float a = clamp(-g / px + .5, 0., 1.) * step(goo.x + .5, goo.y), top = sm(w, 0., length(vec2(max(e, 0.), p.y + w * .35)) * (d < 1. ? 1. : 0.) + (d < 1. ? 0. : c));
  vec4 k = vec4(vec3(.052, .052, .075), .82) * hole * faint;
  k = mix(k, vec4(col * (.62 + .38 * top + .35 * live), 1.), a);
  k.rgb += col * exp(-max(g, 0.) * .16) * (1. - a) * live * .42 * step(goo.x + .5, goo.y);
  k.rgb += mix(vec3(.91, .89, .85), col * 2.2, min(1., live * 5.)) * (wall * (.26 + .22 * min(1., live * 5.)) + hole * .05 * sm(r, 0., abs(p.y + r * .45)) * step(d, 1.)) * faint + col * wall * .10 * live;
  k.a = max(k.a, wall * .3 * faint);
  gl_FragColor = k * in_;
}`,
};
function HEAD_ROOM() {
  // The room: ink, two soft lights as on klectr.dev, the light of the UFO, and the light of the pointer.
  return `varying vec2 p; uniform vec2 view; uniform vec4 l1, l2, l3, l4; uniform vec3 c1, c2, c3, c4; uniform float ledge, ledgeOn, time;
float hash(vec2 q){ return fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 light(vec4 l, vec3 c){ vec2 d = (p * view - l.xy) / l.zw; return c * exp(-dot(d, d) * 1.7); }
void main(){
  vec3 k = vec3(.051, .051, .0745);
  k += light(l1, c1) + light(l2, c2) + light(l3, c3) + light(l4, c4);
  float y = p.y * view.y - ledge;
  if (ledgeOn > 0.) {
    vec3 above = k; float below = clamp(y, 0., 1.);
    k = mix(k, vec3(.042, .042, .062) + (k - vec3(.051, .051, .0745)) * .55 * exp(-max(y, 0.) / 90.), below * ledgeOn);
    float line = exp(-y * y / .8), sheen = exp(-pow((p.x * view.x - l1.x) / (view.x * .22), 2.)) * .30 + exp(-pow((p.x * view.x - l3.x) / 150., 2.)) * length(c3) * 1.2;
    k += (vec3(.91, .89, .85) * .10 + vec3(.53, .89, .65) * sheen) * line * ledgeOn;
  }
  k += (hash(gl_FragCoord.xy + fract(time) * 7.) - .5) / 220.;
  gl_FragColor = vec4(k, 1.);
}`;
}
const DUST_V = `attribute vec4 d; uniform vec2 view, push; uniform float unit, dpr, amount, ledge; varying float g; varying float dep;
void main(){ vec2 q = d.xy * unit + push * (d.z * d.z + .08); dep = d.z; g = d.w * amount * (q.y > ledge ? .30 : 1.);
  gl_Position = vec4(q.x / view.x * 2. - 1., 1. - q.y / view.y * 2., 0., 1.); gl_PointSize = (1.6 + d.z * d.z * 3.2 + d.w * 1.8) * dpr; }`;
const DUST_F = `varying float g; varying float dep; void main(){ float r = length(gl_PointCoord - .5) * 2.; float a = max(0., 1. - r); a = a * a * (1. + dep);
  gl_FragColor = vec4(mix(vec3(.62, .60, .82), vec3(.60, .95, .74), clamp(g * 1.3, 0., 1.)) * a * g, 0.); }`;

export async function makePainter(canvas, images) {
  const opt = { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: "high-performance" };
  const gl = canvas.getContext("webgl2", opt) || canvas.getContext("webgl", opt);
  if (!gl) return null;
  const compile = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, HEAD + src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const program = (v, f) => {
    const p = gl.createProgram(); gl.attachShader(p, compile(gl.VERTEX_SHADER, v)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, f));
    gl.bindAttribLocation(p, 0, v === DUST_V ? "d" : "a"); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name.replace("[0]", "")] = [gl.getUniformLocation(p, a.name), a.type]; }
    return { p, u };
  };
  const P = {};
  let quad, points, texCast, texMaps, texItem, now = null, W = 1, H = 1, D = 1, lost = false;

  function setup() {
    for (const k in FRAG) P[k] = program(VERT, FRAG[k]);
    P.dust = program(DUST_V, DUST_F);
    quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    points = gl.createBuffer();
    gl.enableVertexAttribArray(0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    texCast = texture(images.cast, true); texMaps = texture(images.maps, false); texItem = texture(null, true);
    now = null;
  }
  function texture(img, pre) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, pre); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    if (img) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    // Only WebGL 2 makes smaller copies of a picture of this size. They keep the small alien smooth.
    const mip = img && typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext;
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  setup();
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); lost = true; });
  canvas.addEventListener("webglcontextrestored", () => { setup(); lost = false; });

  function use(name) {
    if (now === name) return P[name].u;
    now = name; gl.useProgram(P[name].p);
    gl.bindBuffer(gl.ARRAY_BUFFER, name === "dust" ? points : quad);
    gl.vertexAttribPointer(0, name === "dust" ? 4 : 2, gl.FLOAT, false, 0, 0);
    set(P[name].u, { view: [W, H], tex: 0, maps: 1 });
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texMaps);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, name === "item" ? texItem : texCast);
    return P[name].u;
  }
  // Each call to the GPU process costs time, so send only what changed.
  function same(l, v) {
    const o = l[2];
    if (typeof v === "number") { l[2] = v; return o === v; }
    if (v.length > 9) return false;
    if (!o) { l[2] = Array.from(v); return false; }
    let i = v.length; while (i-- && o[i] === v[i]); if (i < 0) return true;
    for (i = 0; i < v.length; i++) o[i] = v[i];
    return false;
  }
  function set(u, vals) {
    for (const k in vals) {
      const l = u[k]; if (!l) continue;
      const v = vals[k]; if (same(l, v)) continue;
      switch (l[1]) {
        case gl.FLOAT: gl.uniform1f(l[0], v); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(l[0], v); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(l[0], v); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(l[0], v); break;
        case gl.FLOAT_MAT3: gl.uniformMatrix3fv(l[0], false, v); break;
        default: gl.uniform1i(l[0], v);
      }
    }
  }
  const m3 = (m) => [m[0], m[1], 0, m[2], m[3], 0, m[4], m[5], 1];
  function quadOf(name, m, box, vals) { set(use(name), { M: m3(m), box, ...vals }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
  function part(prog, name, m, vals = {}, pad = 0) {
    const t = CAST.parts[name], b = t.box;
    quadOf(prog, m, [b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad], { at: t.at, part: b, fade: 1, spot: [0, 0, 1, 0], spotCol: [0, 0, 0], ...vals });
  }

  return {
    kind: "webgl",
    get lost() { return lost; },
    begin(w, h, dpr) {
      const cw = Math.max(1, Math.round(w * dpr)), ch = Math.max(1, Math.round(h * dpr));
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
      W = w; H = h; D = dpr; now = null; gl.viewport(0, 0, cw, ch);
    },
    room(v) { gl.disable(gl.BLEND); quadOf("room", [W, 0, 0, H, 0, 0], [0, 0, 1, 1], v); gl.enable(gl.BLEND); },
    dust(data, n, unit, push, amount, ledge) {
      const u = use("dust"); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      set(u, { unit, push, dpr: D, amount, ledge }); gl.drawArrays(gl.POINTS, 0, n);
    },
    glow(x, y, rx, ry, col, hard = 2) { quadOf("glow", [rx, 0, 0, ry, x, y], [-1, -1, 1, 1], { col, hard }); },
    beam(b) {
      // From the mouth along its direction. x is in pixels across, y is 0..1 along.
      const dx = b.tx - b.x, dy = b.ty - b.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len, wide = b.foot * 1.5;
      quadOf("beam", [uy, -ux, dx, dy, b.x, b.y], [-wide, 0, wide, 1], { time: b.time, power: b.power, len, mouth: b.mouth, foot: b.foot });
    },
    pod(o) {
      const m = .12, side = o.broken > .01 ? .36 : m, up = o.hatch > .01 ? .30 : m;
      quadOf("goo", [o.w * o.sx, 0, 0, o.h * o.sy, o.x - o.w * o.sx / 2, o.y - o.h * o.sy], [-side, -up, 1 + side, 1 + m], { face: o.face, eyes: o.eyes, gaze: o.gaze, lid: o.lid, wide: o.wide, blue: o.blue, hatch: o.hatch, broken: o.broken, ice: o.ice, roots: o.roots, grown: o.grown, sway: o.sway, balls: o.balls, px: 1 / (o.w * o.sx * D), time: o.time, dim: o.dim, alarm: o.alarm, need: o.need, glass: o.glass, hot: o.hot, lamp: o.lamp, lampOn: o.lampOn, bare: 0 });
    },
    // o: m puts the space of the tube on the page, n, d, tops (where the two legs of a way back start), r, goo [from, to], col, live 0..1
    tube(o) {
      const e = o.r + 14; quadOf("tube", o.m, o.d ? [-e, Math.min(...o.tops), o.n + e, o.d + e] : [0, -e, o.n, e], { way: [o.n, o.d, o.tops[0], o.tops[1]], goo: o.goo, r: o.r, px: 1 / D, time: o.live ? o.time : 0, live: o.live, faint: o.faint, col: o.col });
    },
    alien(a) {
      const v = { spot: a.spot, spotCol: a.spotCol, tint: a.tint, fade: a.fade };
      part("body", "body", a.body, { ...v, breath: a.breath, screen: a.screen, key: a.key, happy: a.happy }, 0);
      part("hand", "hand", a.body, { ...v, fingers: a.fingers, slide: a.slide, screen: a.screen }, 6);
      part("head", "head", a.head, { ...v, lidsAt: CAST.parts.lids.at, irisAt: CAST.parts.iris.at, turn: a.turn, gaze: a.gaze, lids: a.lids, low: a.low, brow: a.brow, sad: a.sad, smile: a.smile, wide: a.wide, screen: a.screen, tips: a.tips }, 0);
      part("ant", "antL", a.head, { ...v, root: CAST.rootL, tip: [324, 160], bend: a.antL, glow: a.tips }, 70);
      part("ant", "antR", a.head, { ...v, root: CAST.rootR, tip: [612, 83], bend: a.antR, glow: a.tips }, 70);
    },
    ufo(u) {
      part("plain", "legs", u.legsM, { fade: u.fade });
      part("ufo", "ufo", u.m, { time: u.time, power: u.power, alarm: u.alarm, fade: u.fade });
    },
    face(c) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texItem); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); now = null; },
    item(i) {
      const c = Math.cos(i.spin), w = i.w * Math.max(.04, Math.abs(c)), r = i.rot, cs = Math.cos(r), sn = Math.sin(r);
      quadOf("item", [cs * w, sn * w, -sn * i.h, cs * i.h, i.x - (cs * w - sn * i.h) / 2, i.y - (sn * w + cs * i.h) / 2], [0, 0, 1, 1], { shade: [.62 + .38 * Math.abs(c), i.glow, i.fade, 0] });
    },
    end() {},
  };
}
