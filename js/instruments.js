'use strict';
// כלי נגינה, ערכות תופים, ספריית מקטעים ותבניות שירים. הכול מסונתז בקוד, בלי קבצים חיצוניים.
const hz = p => 440 * Math.pow(2, (p - 69) / 12);

/* ---------- כלים מבוססי דגימה מחושבת ---------- */
const GEN = {
  piano(sr, p) {
    const f = hz(p), T = Math.max(.5, Math.min(5, 1.2 + (90 - p) * .055)), n = Math.floor(sr * T), d = new Float32Array(n), K = Math.max(1, Math.min(16, Math.floor(9000 / f)));
    for (let k = 1; k <= K; k++) for (const det of [-.0004, .0005]) {
      const fk = f * k * Math.sqrt(1 + .0004 * k * k) * (1 + det), w = 2 * Math.PI * fk / sr, c = 2 * Math.cos(w), a = Math.pow(k, -1.25) * (k % 7 === 0 ? .3 : 1) * .5, dc = Math.exp(-(1.1 + k * .55 + (p - 50) * .02) / sr * (6 / T));
      let y1 = Math.sin(-w), y2 = Math.sin(-2 * w), g = a; for (let i = 0; i < n; i++) { const y = c * y1 - y2; y2 = y1; y1 = y; d[i] += y * g; g *= dc; }
    }
    for (let i = 0; i < sr * .02; i++)d[i] += (Math.random() * 2 - 1) * .06 * Math.exp(-i / (sr * .004));
    return d;
  },
  epiano(sr, p) { const f = hz(p), hi = f * 14 < sr / 2.2 ? .22 : 0, n = Math.floor(sr * 3), d = new Float32Array(n); for (let i = 0; i < n; i++) { const t = i / sr, m = Math.sin(2 * Math.PI * f * t) * 1.3 * Math.exp(-t * 2.2) + Math.sin(2 * Math.PI * f * 14 * t) * hi * Math.exp(-t * 14); d[i] = Math.sin(2 * Math.PI * f * t + m) * Math.exp(-t * 1.3) * .8; } return d; },
  bells(sr, p) { const f = hz(p), n = Math.floor(sr * 3.5), d = new Float32Array(n); for (const [r, a, k] of [[1, .6, 1.1], [2.756, .35, 2], [5.404, .2, 3.4], [8.93, .1, 6]]) if (f * r < sr / 2.2) for (let i = 0; i < n; i++) { const t = i / sr; d[i] += Math.sin(2 * Math.PI * f * r * t) * a * Math.exp(-t * k); } return d; },
  marimba(sr, p) { const f = hz(p), h2 = f * 3.93 < sr / 2.2 ? .3 : 0, h3 = f * 9.2 < sr / 2.2 ? .1 : 0, n = Math.floor(sr * 1.4), d = new Float32Array(n); for (let i = 0; i < n; i++) { const t = i / sr; d[i] = Math.sin(2 * Math.PI * f * t) * .8 * Math.exp(-t * 5) + Math.sin(2 * Math.PI * f * 3.93 * t) * h2 * Math.exp(-t * 16) + Math.sin(2 * Math.PI * f * 9.2 * t) * h3 * Math.exp(-t * 40); } return d; },
  guitar: (sr, p) => pluckStr(sr, p, .5, .9965, 3, .13),
  oud: (sr, p) => pluckStr(sr, p, .62, .991, 1.8, .22, 1),
};
function pluckStr(sr, p, bright, fb, T, pos, dbl) {
  const n = Math.floor(sr * T), out = new Float32Array(n);
  for (const dt of dbl ? [1, 1.0025] : [1]) {
    const L = sr / (hz(p) * dt) - .5, N = Math.floor(L), fr = L - N, b = new Float32Array(N + 2), ex = new Float32Array(N); let lp = 0;
    for (let i = 0; i < N; i++) { lp += bright * ((Math.random() * 2 - 1) - lp); ex[i] = lp; }
    const q = Math.max(1, Math.floor(N * pos)); for (let i = 0; i < N; i++)b[i] = ex[i] - ex[(i + N - q) % N];
    let w = 0, z = 0, ap = 0, px = 0; const M = N, C = (1 - fr) / (1 + fr), dec = Math.pow(fb, Math.pow(2, (52 - p) / 24));
    for (let i = 0; i < n; i++) { const x = b[w], y = .5 * (x + z) * dec; z = x; const o = C * y + px - C * ap; px = y; ap = o; b[w] = o; w = (w + 1) % M; out[i] += o; }
  }
  let m = 0; for (const x of out) m = Math.max(m, Math.abs(x)); if (!(m > 1e-6 && m < 1e6)) return new Float32Array(n).map((_, i) => Math.sin(2 * Math.PI * hz(p) * i / sr) * .6 * Math.exp(-i / sr * 12)); for (let i = 0; i < n; i++)out[i] *= .75 / m; return out;
}
const INST = {
  piano: { n: 'פסנתר', gen: 'piano', r: .25, v: .75 }, epiano: { n: 'פסנתר חשמלי', gen: 'epiano', r: .2, v: .6 },
  organ: { n: 'אורגן', osc: [['sine', .5, .4], ['sine', 1, .6], ['sine', 1.5, .3], ['sine', 2, .35], ['sine', 3, .15], ['sine', 4, .15]], a: .008, d: .1, s: 1, r: .05, v: .3 },
  guitar: { n: 'גיטרה אקוסטית', gen: 'guitar', r: .15, v: .7 }, oud: { n: 'עוד', gen: 'oud', r: .2, v: .75 },
  bells: { n: 'פעמונים', gen: 'bells', r: 1, v: .5 }, marimba: { n: 'מרימבה', gen: 'marimba', r: .6, v: .8 },
  strings: { n: 'כלי קשת', osc: [['sawtooth', 1, .3, -7], ['sawtooth', 1, .3, 6], ['sawtooth', 1.002, .2, 0], ['sawtooth', .5, .12, 3]], a: .16, d: .4, s: .85, r: .45, f: 2600, q: .5, vib: 6, v: .36 },
  pad: { n: 'פד רך', osc: [['sawtooth', 1, .3, -11], ['sawtooth', 1, .3, 11], ['triangle', .5, .4, 0], ['sine', 2, .15, 4]], a: .5, d: 1, s: .8, r: 1.2, f: 900, fe: 700, fd: 2, q: 1, v: .42 },
  flute: { n: 'חליל', osc: [['sine', 1, .7], ['triangle', 1, .22], ['sine', 2, .1]], a: .06, d: .2, s: .85, r: .12, vib: 12, noise: .05, v: .5 },
  brass: { n: 'כלי נשיפה', osc: [['sawtooth', 1, .4, -5], ['sawtooth', 1, .4, 5]], a: .04, d: .2, s: .75, r: .1, f: 500, fe: 3200, fd: .35, q: 1.2, v: .4 },
  lead: { n: 'סינתי מוביל', osc: [['sawtooth', 1, .4, -8], ['square', 1, .25, 8], ['sawtooth', 2, .12, 0]], a: .006, d: .25, s: .7, r: .12, f: 1800, fe: 3500, fd: .3, q: 3, vib: 5, v: .33 },
  pluck: { n: 'פלאק', osc: [['sawtooth', 1, .45, -6], ['sawtooth', 1, .45, 6]], a: .002, d: .28, s: 0, r: .1, f: 300, fe: 5500, fd: .16, q: 3, v: .55 },
  bass: { n: 'בס חשמלי', osc: [['triangle', 1, .7], ['sawtooth', 1, .3], ['sine', .5, .25]], a: .004, d: .7, s: .5, r: .08, f: 350, fe: 1500, fd: .18, q: 1, v: .62, bass: 1 },
  sbass: { n: 'בס סינתי', osc: [['sawtooth', 1, .45, -4], ['square', 1, .35, 4], ['sine', .5, .4]], a: .003, d: .25, s: .6, r: .06, f: 160, fe: 2200, fd: .2, q: 6, v: .5, bass: 1 },
  b808: { n: 'בס 808', osc: [['sine', 1, 1], ['triangle', 1, .15]], a: .002, d: 1.6, s: .15, r: .2, drop: 1, v: .85, bass: 1 },
};
const bufCache = new Map();
function instBuf(sr, gen, p) {
  const k = gen + p + '_' + sr; let b = bufCache.get(k);
  if (!b) { const d = GEN[gen](sr, p); b = new AudioBuffer({ length: d.length, sampleRate: sr }); b.copyToChannel(d, 0); bufCache.set(k, b); }
  return b;
}
let _noise = {};
const whiteBuf = sr => _noise[sr] || (_noise[sr] = (() => { const b = new AudioBuffer({ length: sr * 2, sampleRate: sr }), d = b.getChannelData(0); for (let i = 0; i < d.length; i++)d[i] = Math.random() * 2 - 1; return b; })());
// מנגן תו. מחזיר פונקציית שחרור. dur=null לתו חי שמחזיקים
function playNote(c, dest, inst, p, v, t, dur) {
  const I = INST[inst] || INST.piano, amp = c.createGain(), g = amp.gain, peak = I.v * (.25 + .75 * v) * .8, src = [], R = I.r;
  amp.connect(dest);
  if (I.gen) {
    const s = c.createBufferSource(); s.buffer = instBuf(c.sampleRate, I.gen, p); s.connect(amp); s.start(t); src.push(s); g.setValueAtTime(peak, t);
  } else {
    const f = hz(p); let out = amp, fl;
    if (I.f) { fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = I.q || .7; const base = Math.min(16000, I.f + (I.bass ? f : f * 1.2)); fl.frequency.setValueAtTime(Math.min(18000, base + (I.fe || 0) * (.4 + .6 * v)), t); if (I.fe) fl.frequency.setTargetAtTime(base, t, I.fd); fl.connect(amp); out = fl; }
    let vib; if (I.vib) { const o = c.createOscillator(); o.frequency.value = 5.2; vib = c.createGain(); vib.gain.setValueAtTime(0, t); vib.gain.linearRampToValueAtTime(I.vib, t + .5); o.connect(vib); o.start(t); src.push(o); }
    for (const [type, r, a, det] of I.osc) { const o = c.createOscillator(), og = c.createGain(); o.type = type; o.detune.value = det || 0; if (I.drop) { o.frequency.setValueAtTime(f * r * 3.2, t); o.frequency.exponentialRampToValueAtTime(f * r, t + .05); } else o.frequency.value = f * r; og.gain.value = a; if (vib) vib.connect(o.detune); o.connect(og); og.connect(out); o.start(t); src.push(o); }
    if (I.noise) { const s = c.createBufferSource(), ng = c.createGain(), nf = c.createBiquadFilter(); s.buffer = whiteBuf(c.sampleRate); s.loop = true; nf.type = 'bandpass'; nf.frequency.value = f * 2; ng.gain.value = I.noise; s.connect(nf); nf.connect(ng); ng.connect(amp); s.start(t); src.push(s); }
    g.setValueAtTime(0, t); g.linearRampToValueAtTime(peak, t + I.a); g.setTargetAtTime(peak * I.s, t + I.a, I.d / 2.5 + .001);
  }
  const rel = (when, fast) => { const q = fast ? .015 : R / 3; try { if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(when); else { if (dur != null && when > t + Math.max(dur, (I.a || 0) + .01)) return; g.cancelScheduledValues(when); g.setValueAtTime(peak * (I.s ?? 1), when); } g.setTargetAtTime(0, when, q); src.forEach(s => s.stop(when + q * 7)); } catch (e) { } };
  if (dur != null) rel(t + Math.max(dur, (I.a || 0) + .01));
  return rel;
}

/* ---------- תופים ---------- */
const D = {
  kick: (f0 = 150, f1 = 48, sw = .035, dec = .35, click = .4, dr = 1.4) => (t, s) => { s.ph = (s.ph || 0) + 2 * Math.PI * (f1 + (f0 - f1) * Math.exp(-t / sw)) / s.sr; return Math.tanh(Math.sin(s.ph) * Math.exp(-t / dec) * dr) + (Math.random() * 2 - 1) * click * Math.exp(-t / .003); },
  snare: (f = 190, td = .09, nd = .13, nz = .7) => (t, s) => { const n = Math.random() * 2 - 1, h = n - (s.z || 0) * .6; s.z = n; return Math.sin(2 * Math.PI * f * t + 2.5 * Math.exp(-t / .012)) * .6 * Math.exp(-t / td) + h * nz * .7 * Math.exp(-t / nd); },
  clap: (dec = .12) => (t, s) => { const n = Math.random() * 2 - 1; s.a = (s.a || 0) + .35 * (n - (s.a || 0)); s.b = (s.b || 0) + .06 * (s.a - (s.b || 0)); const e = (t < .01 ? Math.exp(-t / .003) : t < .021 ? Math.exp(-(t - .01) / .003) : Math.exp(-(t - .021) / dec)); return (s.a - s.b) * 1.9 * e; },
  hat: (dec = .035, metal = .4) => (t, s) => { const n = Math.random() * 2 - 1; let m = 0; if (metal) for (const f of [3203, 4531, 5377, 6011, 7993, 8821]) m += Math.sign(Math.sin(2 * Math.PI * f * t)); const x = n * (1 - metal) + m / 6 * metal, h = x - (s.z || 0); s.z = x; const k = h - (s.y || 0); s.y = h; return k * .3 * Math.exp(-t / dec); },
  tom: (f = 110, dec = .22) => (t, s) => { s.ph = (s.ph || 0) + 2 * Math.PI * f * (1 + .7 * Math.exp(-t / .03)) / s.sr; return Math.sin(s.ph) * .85 * Math.exp(-t / dec) + (Math.random() * 2 - 1) * .1 * Math.exp(-t / .01); },
  rim: (f = 1700) => t => (Math.sin(2 * Math.PI * f * t) + Math.sin(2 * Math.PI * f * .53 * t)) * .45 * Math.exp(-t / .012),
  cym: (dec = .8) => (t, s) => { const n = Math.random() * 2 - 1; let m = 0; for (const f of [2963, 3701, 4793, 5563, 6917, 7411]) m += Math.sin(2 * Math.PI * f * t + 2 * Math.sin(f * .37 * t)); const x = n * .6 + m / 9, h = x - (s.z || 0) * .85; s.z = x; return h * .42 * Math.exp(-t / dec); },
  shake: (dec = .05) => (t, s) => { const n = Math.random() * 2 - 1, h = n - (s.z || 0); s.z = n; return h * .28 * Math.min(1, t / .015) * Math.exp(-t / dec); },
  bell: () => t => (Math.sign(Math.sin(2 * Math.PI * 540 * t)) + Math.sign(Math.sin(2 * Math.PI * 800 * t))) * .22 * Math.exp(-t / .12),
  dum: (f = 92, dec = .28) => (t, s) => { s.ph = (s.ph || 0) + 2 * Math.PI * f * (1 + .5 * Math.exp(-t / .015)) / s.sr; return (Math.sin(s.ph) + .3 * Math.sin(s.ph * 1.59)) * .8 * Math.exp(-t / dec) + (Math.random() * 2 - 1) * .12 * Math.exp(-t / .006); },
  tek: (f = 620, dec = .05, nz = .35) => (t, s) => { const n = Math.random() * 2 - 1, h = n - (s.z || 0) * .5; s.z = n; return (Math.sin(2 * Math.PI * f * t) + .7 * Math.sin(2 * Math.PI * f * 2.14 * t) + .4 * Math.sin(2 * Math.PI * f * 3.4 * t)) * .42 * Math.exp(-t / dec) + h * nz * Math.exp(-t / .012); },
};
const PADS = ['קיק', 'סנר', 'מחיאה', 'היי-האט סגור', 'היי-האט פתוח', 'טום נמוך', 'טום גבוה', 'רים', 'קראש', 'שייקר'];
const KITS = {
  pop: { n: 'ערכת פופ', p: [[D.kick(150, 52, .03, .25), .5], [D.snare(195, .08, .14), .5], [D.clap(.1), .4], [D.hat(.03, .25), .15], [D.hat(.18, .25), .6], [D.tom(95), .8], [D.tom(155), .6], [D.rim(), .1], [D.cym(.7), 2.5], [D.shake(), .25]] },
  rock: { n: 'ערכת רוק', p: [[D.kick(120, 58, .02, .18, .7, 1.8), .5], [D.snare(175, .12, .2, .9), .7], [D.clap(.12), .4], [D.hat(.04, .15), .2], [D.hat(.28, .15), .9], [D.tom(82, .32), 1], [D.tom(130, .28), .9], [D.rim(1400), .1], [D.cym(1.1), 3], [D.shake(), .25]] },
  t808: { n: 'ערכת 808 / טראפ', p: [[D.kick(190, 43, .04, .6, .15, 1.6), 1.6], [D.snare(210, .06, .16, .8), .5], [D.clap(.14), .5], [D.hat(.02, .8), .1], [D.hat(.16, .8), .6], [D.tom(70, .4), 1.2], [D.tom(110, .35), 1], [D.rim(1900), .1], [D.cym(.9), 2.5], [D.bell(), .4]], names: { 9: 'קאובל' } },
  house: { n: 'ערכת האוס', p: [[D.kick(210, 50, .025, .3, .5, 2), .7], [D.snare(230, .05, .1, .8), .4], [D.clap(.16), .5], [D.hat(.025, .5), .12], [D.hat(.13, .5), .5], [D.tom(100, .2), .7], [D.tom(160, .18), .6], [D.rim(2100), .1], [D.cym(.8), 2.4], [D.shake(.04), .2]] },
  lofi: { n: 'ערכת לואו-פיי', p: [[D.kick(110, 50, .03, .2, .1, 1.2), .5], [D.snare(165, .06, .09, .5), .35], [D.clap(.07), .3], [D.hat(.022, .1), .12], [D.hat(.1, .1), .4], [D.tom(85, .2), .7], [D.tom(125, .18), .6], [D.rim(1300), .1], [D.cym(.5), 1.6], [D.shake(.045), .2]] },
  darb: { n: 'דרבוקה וכלי הקשה', p: [[D.dum(), 1], [D.tek(), .3], [D.clap(.09), .4], [D.tek(780, .03, .5), .2], [D.hat(.12, .7), .5], [D.dum(66, .45), 1.4], [D.dum(125, .2), .7], [D.tek(1050, .022, .2), .15], [D.cym(.6), 2], [D.shake(.06), .25]], names: { 0: 'דום', 1: 'טק', 3: 'קה', 4: 'תוף מרים', 5: 'תוף גדול', 6: 'דום גבוה', 7: 'סלאפ' } },
};
const padName = (kit, i) => (KITS[kit]?.names || {})[i] || PADS[i];
function drumBuf(sr, kit, i) {
  const k = kit + i + '_' + sr; let b = bufCache.get(k); if (b) return b;
  const [fn, T] = (KITS[kit] || KITS.pop).p[i], n = Math.floor(sr * T), s = { sr }; b = new AudioBuffer({ length: n, sampleRate: sr }); const d = b.getChannelData(0);
  for (let j = 0; j < n; j++)d[j] = fn(j / sr, s) * Math.min(1, (n - j) / (sr * .01)); bufCache.set(k, b); return b;
}
function playDrum(c, dest, kit, i, v, t) { if (!KITS[kit]?.p[i]) return; const s = c.createBufferSource(), g = c.createGain(); s.buffer = drumBuf(c.sampleRate, kit, i); g.gain.value = v * .8; s.connect(g); g.connect(dest); s.start(t); s._g = g; return s; }

/* ---------- ספריית מקטעים ---------- */
const deg = (P, d, o = 0) => { const s = SCALES[P.scale].s, n = s.length, k = ((d % n) + n) % n; return 60 + P.key + s[k] + 12 * (Math.floor(d / n) + o); };
const beat = (rows, bars = 1) => { const n = []; for (const r in rows) [...rows[r].replace(/ /g, '')].forEach((c, i) => { if (c !== '-') n.push({ p: +r, s: i * .25, l: .25, v: c === 'X' ? 1 : c === 'x' ? .8 : .4 }); }); return { pl: 4 * bars, notes: n }; };
const PROG = { a: [0, 4, 5, 3], b: [5, 3, 0, 4], c: [0, 5, 3, 4], d: [0, 6, 5, 4], e: [0, 3, 0, 4] };
const each = (pr, f) => ({ pl: 16, notes: PROG[pr].flatMap((r, i) => f(r, i).map(([d, o, s, l, v = .75]) => ({ d, o, s: i * 4 + s, l, v }))) });
const tri = (r, o, s, l, v) => [0, 2, 4].map(k => [r + k, o, s, l, v]);
const mel = (pl, a) => ({ pl, notes: a.map(([d, s, l, v = .8]) => ({ d, o: 1, s, l, v })) });
const LOOPS = [
  { t: 'drums', n: 'פופ קלאסי', kit: 'pop', ...beat({ 0: 'X--- ---- X-x- ----', 1: '---- X--- ---- X---', 3: 'x-o- x-o- x-o- x-o-' }) },
  { t: 'drums', n: 'רוק ישר', kit: 'rock', ...beat({ 0: 'X--- --x- X-X- ----', 1: '---- X--- ---- X---', 3: 'x-x- x-x- x-x- x-x-' }) },
  { t: 'drums', n: 'האוס', kit: 'house', ...beat({ 0: 'X--- X--- X--- X---', 2: '---- x--- ---- x---', 4: '--x- --x- --x- --x-', 9: 'o-oo o-oo o-oo o-oo' }) },
  { t: 'drums', n: 'טראפ', kit: 't808', ...beat({ 0: 'X--- --x- --X- ---- X--- ---- -xX- ----', 2: '---- ---- X--- ---- ---- ---- X--- ----', 3: 'x-x- x-x- xoxo x-x- x-x- xoxo x-x- xxoo' }, 2) },
  { t: 'drums', n: 'היפ-הופ', kit: 'lofi', ...beat({ 0: 'X--- ---x --X- ----', 1: '---- X--- ---- X--o', 3: 'x-x- x-xo x-x- x-x-' }) },
  { t: 'drums', n: 'לואו-פיי רגוע', kit: 'lofi', ...beat({ 0: 'X--- ---- -xX- ----', 7: '---- X--- ---- X---', 3: 'o-x- o-x- o-x- o-xo' }) },
  { t: 'drums', n: 'רגאטון', kit: 'house', ...beat({ 0: 'X--- X--- X--- X---', 1: '---x --x- ---x --x-', 3: 'x-x- x-x- x-x- x-x-' }) },
  { t: 'drums', n: 'רגאיי', kit: 'pop', ...beat({ 0: '---- ---- X--- ----', 7: '---- ---- X--- ----', 3: 'x--o x--o x--o x--o' }) },
  { t: 'drums', n: 'דיסקו', kit: 'pop', ...beat({ 0: 'X--- X--- X--- X---', 1: '---- X--- ---- X---', 3: 'x--- x--- x--- x---', 4: '--x- --x- --x- --x-' }) },
  { t: 'drums', n: 'פאנק', kit: 'pop', ...beat({ 0: 'X-x- ---- --X- -x--', 1: '---- X--o -o-- X---', 3: 'xoxo xoxo xoxo xo--', 4: '---- ---- ---- --x-' }) },
  { t: 'drums', n: 'בלדה', kit: 'pop', ...beat({ 0: 'X--- ---- --x- ----', 7: '---- ---- X--- ----', 3: 'x--- x--- x--- x---' }) },
  { t: 'drums', n: 'דראם אנד בייס', kit: 'house', ...beat({ 0: 'X--- ---- --X- ----', 1: '---- X--- ---- X---', 3: 'x-x- x-xo x-x- x-x-' }) },
  { t: 'drums', n: 'מקסום (מזרחי)', kit: 'darb', ...beat({ 0: 'X--- ---- X--- ----', 1: '--X- --X- ---- X---', 3: '---o o--o --oo --oo', 4: 'x--- x--- x--- x---' }) },
  { t: 'drums', n: 'בלאדי (מזרחי)', kit: 'darb', ...beat({ 0: 'X-X- ---- X--- ----', 1: '---- --X- ---- X---', 3: '---- oo-o --oo --oo', 9: 'o-o- o-o- o-o- o-o-' }) },
  { t: 'synth', g: 'בס', n: 'בס פשוט', inst: 'bass', ...each('a', r => [[r, -2, 0, 1.5], [r, -2, 2, .9], [r, -2, 3, .9]]) },
  { t: 'synth', g: 'בס', n: 'בס אוקטבות', inst: 'sbass', ...each('a', r => [0, 1, 2, 3].flatMap(i => [[r, -2, i, .4], [r, -1, i + .5, .4]])) },
  { t: 'synth', g: 'בס', n: 'בס 808', inst: 'b808', ...each('b', r => [[r, -2, 0, 1.4, 1], [r, -2, 1.5, .9], [r, -2, 2.75, 1.1]]) },
  { t: 'synth', g: 'בס', n: 'בס הולך', inst: 'bass', ...each('c', r => [[r, -2, 0, .9], [r + 2, -2, 1, .9], [r + 4, -2, 2, .9], [r + 2, -2, 3, .9]]) },
  { t: 'synth', g: 'אקורדים', n: 'אקורדים ארוכים', inst: 'pad', ...each('a', r => tri(r, 0, 0, 3.9, .65)) },
  { t: 'synth', g: 'אקורדים', n: 'פסנתר פופ', inst: 'piano', ...each('a', r => [0, 1, 2, 3].flatMap(i => tri(r, 0, i, .9, i ? .55 : .75))) },
  { t: 'synth', g: 'אקורדים', n: 'פסנתר חשמלי רגוע', inst: 'epiano', ...each('c', r => [...tri(r, 0, 0, 2.3, .65), [r + 6, 0, 0, 2.3, .5], ...tri(r, 0, 2.5, 1.3, .5)]) },
  { t: 'synth', g: 'אקורדים', n: 'סטאב האוס', inst: 'pluck', ...each('b', r => [0, .75, 1.5, 2.5, 3.25].flatMap(s => tri(r, 0, s, .3, .7))) },
  { t: 'synth', g: 'אקורדים', n: 'פריטה בגיטרה', inst: 'guitar', ...each('a', r => [[0, -1], [2, 0], [4, 0], [2, 0], [0, 1], [2, 0], [4, 0], [2, 0]].map(([k, o], i) => [r + k, o, i * .5, 1.2, i ? .55 : .8])) },
  { t: 'synth', g: 'אקורדים', n: 'ירידה דרמטית', inst: 'strings', ...each('d', r => tri(r, 0, 0, 3.9, .7)) },
  { t: 'synth', g: 'מנגינה', n: 'ארפג׳ו מנצנץ', inst: 'bells', ...each('a', r => [0, 2, 4, 7, 4, 2, 4, 2].map((k, i) => [r + k, 1, i * .5, .45, .5])) },
  { t: 'synth', g: 'מנגינה', n: 'מנגינה עולה', inst: 'lead', ...mel(16, [[0, 0, 1], [2, 1, 1], [4, 2, 1.5], [3, 3.5, .5], [4, 4, 2], [1, 6, 1.5], [2, 8, 1], [4, 9, 1], [5, 10, 1.5], [4, 11.5, .5], [3, 12, 2], [2, 14, 1], [1, 15, 1]]) },
  { t: 'synth', g: 'מנגינה', n: 'חליל חולם', inst: 'flute', ...mel(16, [[4, 0, 2.5], [3, 2.5, .5], [2, 3, 1], [1, 4, 3], [2, 7, 1], [2, 8, 1.5], [0, 9.5, .5], [2, 10, 2], [3, 12, 2], [1, 14, 2]]) },
  { t: 'synth', g: 'מנגינה', n: 'סלסול עוד', inst: 'oud', ...mel(8, [[0, 0, .5], [1, .5, .25], [2, .75, .25], [1, 1, .5], [0, 1.5, .5], [1, 2, .5], [2, 2.5, .5], [3, 3, .5], [4, 3.5, .5], [4, 4, 1], [3, 5, .25], [2, 5.25, .25], [3, 5.5, .5], [2, 6, .5], [1, 6.5, .5], [0, 7, 1]]) },
  { t: 'synth', g: 'מנגינה', n: 'פלאק קופצני', inst: 'pluck', ...mel(8, [[0, 0, .4], [0, .75, .4], [4, 1.5, .4], [2, 2, .4], [3, 2.75, .4], [2, 3.5, .4], [1, 4, .4], [1, 4.75, .4], [5, 5.5, .4], [4, 6, .4], [2, 6.75, .4], [1, 7.5, .4]]) },
];
LOOPS.forEach((l, i) => l.i = i);
const COLORS = ['#e23a22', '#2747d6', '#d99a00', '#0f8a7f', '#d9418c', '#7a4fd0', '#3b7f2f', '#d96a17'];
const loopNotes = (P, l) => l.notes.map(n => ({ p: l.t === 'drums' ? n.p : deg(P, n.d, n.o), s: n.s, l: n.l, v: n.v }));
const loopClip = (P, l, start, len) => ({ id: uid(), start, len: len || l.pl, pl: l.pl, po: 0, name: l.n, notes: loopNotes(P, l) });
const newTrack = (type, i, o = {}) => ({ id: uid(), type, name: { audio: 'הקלטה', drums: 'תופים', synth: 'כלי נגינה' }[type], color: COLORS[i % COLORS.length], vol: .8, pan: 0, mute: false, solo: false, fx: [], clips: [], auto: [], inst: type === 'drums' ? 'pop' : 'piano', ...o });
const blank = (o = {}) => ({ id: uid(), name: 'השיר שלי', bpm: 100, key: 0, scale: 0, swing: 0, click: false, countIn: true, loop: { on: false, start: 0, end: 16 }, master: { vol: .85, fx: [] }, tracks: [], ...o });
const L = n => LOOPS.find(l => l.n === n);
function song(o, parts, extra) {
  const P = blank(o);
  parts.forEach(([ln, spans, t], i) => { const l = L(ln), tr = newTrack(l.t, i, { name: l.t === 'drums' ? 'תופים' : INST[t?.inst || l.inst].n, inst: l.kit || l.inst, ...t }); tr.fx = (t?.fx || []).map(f => newFx(...f)); spans.forEach(([s, n]) => tr.clips.push(loopClip(P, l, s * 4, n * 4))); P.tracks.push(tr); });
  if (extra) extra(P); return P;
}
const mast = P => { P.master.fx = RECIPES.find(r => r.n === 'מאסטר מאוזן').fx.map(f => newFx(...f)); };
const TEMPLATES = [
  { n: 'פופ', d: 'פסנתר, בס, תופים ומנגינה', c: '#e23a22', f: () => song({ name: 'שיר פופ', bpm: 104, key: 7, scale: 0 }, [['פופ קלאסי', [[4, 12]], { fx: [['reverb', { type: 0, dec: .7, mix: 12 }]] }], ['בס פשוט', [[4, 12]], { vol: .75 }], ['פסנתר פופ', [[0, 16]], { vol: .62, fx: [['reverb', { mix: 18 }]] }], ['אקורדים ארוכים', [[8, 8]], { vol: .5, fx: [['wide']] }], ['מנגינה עולה', [[8, 8]], { vol: .42, fx: [['delay', { mix: 22 }], ['reverb', { mix: 22 }]] }]], mast) },
  { n: 'טראפ', d: 'בס 808, האי-האטים מהירים ופעמונים', c: '#7a4fd0', f: () => song({ name: 'ביט טראפ', bpm: 140, key: 9, scale: 1 }, [['טראפ', [[4, 12]]], ['בס 808', [[4, 12]], { vol: .8, fx: [['drive', { dr: 15, mix: 40 }]] }], ['ארפג׳ו מנצנץ', [[0, 16]], { vol: .45, fx: [['pong', { mix: 25 }], ['reverb', { mix: 30, dec: 3 }]] }], ['ירידה דרמטית', [[8, 8]], { vol: .45, fx: [['reverb', { mix: 30 }]] }]], mast) },
  { n: 'האוס', d: 'ארבע על הרצפה וסטאבים', c: '#0f8a7f', f: () => song({ name: 'טראק האוס', bpm: 124, key: 5, scale: 1 }, [['האוס', [[0, 16]]], ['בס אוקטבות', [[4, 12]], { vol: .62 }], ['סטאב האוס', [[4, 12]], { vol: .55, fx: [['pong', { div: 1, mix: 25 }], ['reverb', { mix: 20 }]] }], ['אקורדים ארוכים', [[8, 8]], { vol: .55, fx: [['chop', { div: 2 }], ['reverb', { mix: 25 }]] }]], mast) },
  { n: 'מזרחי', d: 'דרבוקה, עוד וכלי קשת בחיג׳אז', c: '#d99a00', f: () => song({ name: 'שיר מזרחי', bpm: 98, key: 2, scale: 3 }, [['מקסום (מזרחי)', [[2, 14]]], ['סלסול עוד', [[0, 2], [4, 4], [12, 4]], { vol: .75, fx: [['reverb', { mix: 22 }]] }], ['בס פשוט', [[4, 12]], { vol: .7 }], ['ירידה דרמטית', [[8, 8]], { vol: .5, fx: [['reverb', { mix: 28 }]] }]], mast) },
  { n: 'לואו-פיי', d: 'רגוע, חם ומתקתק', c: '#d96a17', f: () => song({ name: 'לואו-פיי ללימודים', bpm: 78, key: 0, scale: 4, swing: 45 }, [['לואו-פיי רגוע', [[2, 14]], { fx: [['tape']] }], ['פסנתר חשמלי רגוע', [[0, 16]], { vol: .7, fx: [['trem', { rate: 4, dep: 25 }], ['reverb', { mix: 18 }]] }], ['בס הולך', [[4, 12]], { vol: .65 }], ['חליל חולם', [[8, 4]], { vol: .45, fx: [['delay', { mix: 28 }], ['reverb', { mix: 30 }]] }]], P => { P.master.fx = [newFx('vinyl', { cr: 40, wow: 40, tone: 7000 }), newFx('limit', { drive: 2 })]; }) },
  { n: 'הקלטת שירה', d: 'ערוץ קול מוכן מעל פלייבק עדין', c: '#d9418c', f: () => song({ name: 'הקלטה שלי', bpm: 84, key: 0, scale: 0 }, [['פריטה בגיטרה', [[0, 16]], { vol: .55 }], ['בלדה', [[4, 12]], { vol: .55 }]], P => { const t = newTrack('audio', 2, { name: 'שירה' }); t.fx = RECIPES[0].fx.map(f => newFx(...f)); P.tracks.unshift(t); mast(P); }) },
  { n: 'פודקאסט', d: 'שני ערוצי דיבור עם ניקוי רעש', c: '#2747d6', f: () => { const P = blank({ name: 'פודקאסט' }); ['מנחה', 'אורח'].forEach((n, i) => { const t = newTrack('audio', i, { name: n }); t.fx = RECIPES[3].fx.map(f => newFx(...f)); P.tracks.push(t); }); return P; } },
  { n: 'פרויקט ריק', d: 'דף חלק, הכול בידיים שלכם', c: '#6b6d75', f: () => { const P = blank(); P.tracks.push(newTrack('audio', 0, { name: 'הקלטה 1' }), newTrack('drums', 1), newTrack('synth', 2, { name: 'פסנתר' })); return P; } },
];
