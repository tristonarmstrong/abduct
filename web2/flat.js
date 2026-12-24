// The stand-in painter for browsers without WebGL. The same scene in 2D: fewer effects, the same meaning.
import { CAST } from "./cast.js";
import { at as point } from "./move.js";

export function makeFlat(canvas, images) {
  const g = canvas.getContext("2d", { alpha: false }), img = images.cast, I = CAST.iris, S = CAST.shine;
  let W = 1, H = 1, D = 1, face = null;
  const set = (m) => g.setTransform(D * m[0], D * m[1], D * m[2], D * m[3], D * m[4], D * m[5]);
  const flat = () => g.setTransform(D, 0, 0, D, 0, 0);
  const part = (name, box = CAST.parts[name].box, from = name) => { const t = CAST.parts[from].at; g.drawImage(img, t[0], t[1], t[2], t[3], box[0], box[1], box[2] - box[0], box[3] - box[1]); };
  const soft = (x, y, rx, ry, col, a = 1) => {
    g.save(); g.translate(x, y); g.scale(rx, ry); const q = g.createRadialGradient(0, 0, 0, 0, 0, 1), c = col.map((v) => Math.round(Math.min(1, v) * 255));
    q.addColorStop(0, `rgba(${c},${a})`); q.addColorStop(.5, `rgba(${c},${a * .3})`); q.addColorStop(1, `rgba(${c},0)`); g.fillStyle = q; g.fillRect(-1, -1, 2, 2); g.restore();
  };
  // The eye openings, traced from the maps.
  const EYE = { l: new Path2D("M380 390C381 360 403 344 425 344 452 345 478 368 491 412 486 421 463 433 436 438 405 445 385 425 380 390Z"), r: new Path2D("M576 340C577 306 607 278 637 278 667 279 690 305 690 330 690 356 672 371 646 380 628 387 605 391 590 388 579 379 575 360 576 340Z") };
  // The face of the goo, s is its unit. The same moods as in gl.js.
  const face2d = (x, y, s, o) => {
    const [open, happy, cross, shut] = o.eyes, arc = (cx, cy, r, a, b) => { g.beginPath(); g.arc(x + cx * s, y + cy * s, r * s, a, b); g.stroke(); };
    g.strokeStyle = g.fillStyle = "#090d11"; g.lineWidth = s * .16; g.lineCap = "round";
    for (const e of [-.62, .62]) {
      if (open > .5) {
        g.fillStyle = "#f5f7ed"; g.beginPath(); g.ellipse(x + e * s, y, s * .42, s * .49 * o.lid, 0, 0, 7); g.fill(); g.fillStyle = "#090d11";
        if (o.lid > .4) { const px = x + (e + o.gaze[0] * .13) * s, py = y + o.gaze[1] * .15 * s; g.beginPath(); g.ellipse(px, py, s * .27, s * .32, 0, 0, 7); g.fill(); g.fillStyle = "#fff"; g.beginPath(); g.arc(px - s * .09, py - s * .13, s * .085, 0, 7); g.fill(); }
      } else if (happy > .5) arc(e, .2, .36, 3.5, 5.9);
      else if (shut > .5) arc(e, -.24, .38, .75, 2.4);
      else if (cross > .5) { g.beginPath(); for (const d of [1, -1]) { g.moveTo(x + (e - .25) * s, y - d * .25 * s); g.lineTo(x + (e + .25) * s, y + d * .25 * s); } g.stroke(); }
    }
    g.lineWidth = s * .12; g.fillStyle = "#090d11";
    if (happy > .5) { g.beginPath(); g.arc(x, y + .5 * s, .34 * s, 0, Math.PI); g.fill(); }
    else if (o.wide > .5) { g.beginPath(); g.ellipse(x, y + .62 * s, .13 * s, .16 * s, 0, 0, 7); g.fill(); }
    else if (open > .5) arc(0, .32, .3, .75, 2.4);
    else if (cross > .5) arc(0, .84, .28, 3.9, 5.5);
  };
  return {
    kind: "2d", lost: false,
    begin(w, h, dpr) { dpr = Math.min(dpr, 1.5); const cw = Math.round(w * dpr), ch = Math.round(h * dpr); if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; } W = w; H = h; D = dpr; flat(); g.globalCompositeOperation = "source-over"; g.globalAlpha = 1; },
    room(v) {
      g.fillStyle = "#0d0d13"; g.fillRect(0, 0, W, H);
      for (const n of [1, 2, 3]) { const l = v["l" + n], c = v["c" + n], m = Math.max(...c, .001); soft(l[0], l[1], l[2] * 1.3, l[3] * 1.3, c.map((x) => x / m), Math.min(.5, m)); }
      if (v.ledgeOn) { g.fillStyle = "rgba(8,8,12,.55)"; g.fillRect(0, v.ledge, W, H); g.fillStyle = "rgba(232,228,218,.14)"; g.fillRect(0, v.ledge, W, 1); }
    },
    dust(d, n, unit, push, amount) { g.fillStyle = "#b9c9d8"; for (let i = 0; i < Math.min(n, 260); i++) { const o = i * 4, z = d[o + 2]; g.globalAlpha = Math.min(1, d[o + 3] * amount); const r = .5 + z; g.fillRect(d[o] * unit + push[0] * z * z, d[o + 1] * unit + push[1] * z * z, r, r); } g.globalAlpha = 1; },
    glow(x, y, rx, ry, c, hard) { g.globalCompositeOperation = c[3] ? "source-over" : "lighter"; const m = Math.max(c[0], c[1], c[2], .001); soft(x, y, rx, ry, c[3] ? [0, 0, 0] : [c[0] / m, c[1] / m, c[2] / m], c[3] || Math.min(1, m)); g.globalCompositeOperation = "source-over"; },
    beam(b) {
      const q = g.createLinearGradient(b.x, b.y, b.tx, b.ty); q.addColorStop(0, `rgba(120,205,255,${.5 * b.power})`); q.addColorStop(.75, `rgba(100,160,255,${.16 * b.power})`); q.addColorStop(1, "rgba(100,160,255,0)");
      g.fillStyle = q; g.beginPath(); g.moveTo(b.x - b.mouth, b.y); g.lineTo(b.x + b.mouth, b.y); g.lineTo(b.tx + b.foot, b.ty); g.lineTo(b.tx - b.foot, b.ty); g.fill();
      g.strokeStyle = `rgba(170,225,255,${.4 * b.power})`; g.lineWidth = 1.5;
      for (let i = 0; i < 4; i++) { const v = 1 - ((b.time * .7 + i / 4) % 1), r = b.mouth + (b.foot - b.mouth) * v; g.globalAlpha = 1 - v; g.beginPath(); g.ellipse(b.x + (b.tx - b.x) * v, b.y + (b.ty - b.y) * v, r, r * .22, 0, 0, 7); g.stroke(); } g.globalAlpha = 1;
    },
    pod(o) {
      const w = o.w * o.sx, h = o.h * o.sy, x = o.x - w / 2, y = o.y - h, k = o.ice > .5 ? ["#4a6075", "#8fb0cc"] : o.blue > .5 ? ["#22557d", "#70ccff"] : o.alarm > .5 ? ["#7a2a2a", "#e0685f"] : o.need > .5 ? ["#5d4a7d", "#cba6f7"] : ["#2f7a52", "#86e3a6"];
      const whole = new Path2D(), jar = new Path2D(), open = o.hatch > .5 || o.broken > .5; whole.roundRect(x + w * .015, y + h * .015, w * .97, h * .97, [w * .46, w * .46, w * .17, w * .17]);
      // Hatched: the glass ends with a smooth edge. Broken: it ends with teeth.
      const edge = o.hatch > .5 ? [[.015, .60], [.985, .60]] : [[.03, .30], [.12, .16], [.22, .24], [.36, .22], [.47, .42], [.62, .46], [.76, .60], [.92, .50], [.985, .58]];
      if (open) { edge.forEach(([a, b], i) => jar[i ? "lineTo" : "moveTo"](x + a * w, y + b * h)); jar.lineTo(x + w * .985, y + h * .82); jar.quadraticCurveTo(x + w * .985, y + h * .985, x + w * .82, y + h * .985); jar.lineTo(x + w * .18, y + h * .985); jar.quadraticCurveTo(x + w * .015, y + h * .985, x + w * .015, y + h * .82); jar.closePath(); } else jar.addPath(whole);
      if (o.grown > .02) for (const i of [0, 1]) {
        const s = o.face[2], side = i ? 1 : -1, y0 = o.roots[i], long = Math.min(s * (.35 + 1.35 * o.grown), o.hatch > .5 ? 9 : Math.max(.03, y0 - .1)), tx = x + (o.face[0] + side * s * 1.14) * w, ty = y + (y0 - long) * h;
        g.globalAlpha = o.dim; g.strokeStyle = k[0]; g.fillStyle = k[1]; g.lineWidth = s * .18 * w; g.beginPath(); g.moveTo(x + (o.face[0] + side * s * .45) * w, y + (y0 + .06) * h); g.quadraticCurveTo(x + (o.face[0] + side * s * .6) * w, ty + s * .4 * h, tx, ty); g.stroke(); g.beginPath(); g.arc(tx, ty, s * (.13 + .12 * o.grown) * w, 0, 7); g.fill(); g.globalAlpha = 1;
      }
      g.fillStyle = "rgba(26,26,36,.5)"; g.fill(jar); g.save(); if (!open) g.clip(jar);
      for (const [c, z, a] of [[k[1], 1.0, .9 * o.dim], [k[0], .86, o.dim]]) { g.globalAlpha = a; g.fillStyle = c; for (let i = 0; i < 32; i++) { const b = i * 4; g.beginPath(); g.arc(x + o.balls[b] * w, y + o.balls[b + 1] * h, Math.max(0, o.balls[b + 2] * w * 1.25 * z), 0, 7); g.fill(); } }
      g.globalAlpha = 1; g.restore();
      if (o.face[3] > .5) face2d(x + o.face[0] * w, y + o.face[1] * h, o.face[2] * w, o);
      if (o.ice > .5) { g.lineWidth = w * .05; g.strokeStyle = "rgba(200,222,240,.55)"; g.save(); g.clip(jar); g.stroke(jar); g.restore(); }
      if (o.broken > .5) { g.fillStyle = k[0]; g.beginPath(); g.ellipse(x + w * 1.03, y + h * .985, w * .28, h * .018, 0, 0, 7); g.fill(); }
      if (o.glass > .02) { g.strokeStyle = `rgba(236,232,223,${.3 * o.glass})`; g.lineWidth = 1; g.stroke(jar); }
    },
    tube(o) {
      const css = (c, a) => `rgba(${c.map((v) => Math.round(Math.min(1, v) * 255))},${a})`, way = new Path2D(), R = Math.min(12, o.d * .8);
      if (o.d) { way.moveTo(0, o.tops[0]); way.arcTo(0, o.d, o.n, o.d, R); way.arcTo(o.n, o.d, o.n, o.tops[1], R); way.lineTo(o.n, o.tops[1]); } else { way.moveTo(0, 0); way.lineTo(o.n, 0); }
      g.save(); g.transform(...o.m); g.lineCap = "butt"; const line = (w, c) => { g.lineWidth = w; g.strokeStyle = c; g.stroke(way); };
      line(o.r * 2 + 1.5, o.live ? css(o.col, .75) : `rgba(232,228,218,${.24 * o.faint})`); line(o.r * 2 - 1, "#14141d");
      const [a, b] = o.goo; if (b > a + 1) { g.lineCap = "round"; g.setLineDash([Math.max(1, b - a - o.r), 1e5]); g.lineDashOffset = -(a + o.r * .5); line(o.r * 1.25, css(o.col, o.live ? 1 : .8)); }
      g.restore();
    },
    alien(a) {
      g.globalAlpha = a.fade; set(a.body); part("body"); part("hand");
      set(a.head); part("head");
      for (const [k, e] of [["l", EYE.l], ["r", EYE.r]]) {
        g.save(); g.clip(e); const c = I[k], s = S[k], t = CAST.parts.iris.at, rx = (c[2] * 80) / I.rad, ry = (c[3] * 80) / I.rad;
        g.drawImage(img, t[0], t[1], t[2], t[3], c[0] + a.gaze[0] - rx, c[1] + a.gaze[1] - ry, rx * 2, ry * 2);
        g.fillStyle = "#fbfdff"; g.beginPath(); g.ellipse(s[0] + a.gaze[0] * .3, s[1] + a.gaze[1] * .3, s[2], s[3], 0, 0, 7); g.fill(); g.restore();
        const shut = a.lids[0];
        if (shut > .02) { // skin comes down, tilted as the head is
          const mid = k === "l" ? [435, 391, 66, 58] : [633, 333, 66, 62], y0 = mid[1] - mid[3] - 4, y1 = y0 + (mid[3] * 2 + 2) * shut * .92;
          g.save(); g.beginPath(); g.ellipse(mid[0], mid[1], mid[2], mid[3], -.3, 0, 7); g.clip(); g.translate(mid[0], mid[1]); g.rotate(-.3); g.beginPath(); g.moveTo(-90, -90); g.lineTo(90, -90); g.lineTo(90, y1 - mid[1] - 10); g.quadraticCurveTo(0, y1 - mid[1] + 16, -90, y1 - mid[1] - 10); g.closePath(); g.save(); g.clip(); g.rotate(.3); g.translate(-mid[0], -mid[1]); part("head", undefined, "lids"); g.restore(); g.strokeStyle = "#12201a"; g.lineWidth = 4; g.beginPath(); g.moveTo(-90, y1 - mid[1] - 10); g.quadraticCurveTo(0, y1 - mid[1] + 16, 90, y1 - mid[1] - 10); g.stroke(); g.restore();
        }
      }
      for (const [n, r, b] of [["antL", CAST.rootL, a.antL], ["antR", CAST.rootR, a.antR]]) { g.save(); g.translate(r[0], r[1]); g.rotate(b * .8); g.translate(-r[0], -r[1]); part(n); g.restore(); }
      if (a.tips > .05) { g.globalCompositeOperation = "lighter"; for (const [r, t, b] of [[CAST.rootL, [324, 160], a.antL], [CAST.rootR, [612, 83], a.antR]]) { const c = Math.cos(b * .8), s = Math.sin(b * .8), x = t[0] - r[0], y = t[1] - r[1], [px, py] = point(a.head, r[0] + c * x - s * y, r[1] + s * x + c * y); flat(); const z = 70 * a.body[3]; soft(px, py, z, z, [.6, 1, .5], Math.min(1, a.tips * .8)); } g.globalCompositeOperation = "source-over"; }
      flat(); g.globalAlpha = 1;
    },
    ufo(u) { g.globalAlpha = u.fade; set(u.legsM); part("legs"); set(u.m); part("ufo"); flat(); g.globalAlpha = 1; },
    face(c) { face = c; },
    item(i) { if (!face) return; const c = Math.max(.04, Math.abs(Math.cos(i.spin))); g.save(); g.globalAlpha = i.fade; g.translate(i.x, i.y); g.rotate(i.rot); g.scale(c, 1); g.drawImage(face, -i.w / 2, -i.h / 2, i.w, i.h); g.restore(); },
    end() {},
  };
}
