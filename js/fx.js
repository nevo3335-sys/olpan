'use strict';
// הגדרת כל האפקטים: שם, הסבר בעברית, פרמטרים, ערכות מוכנות ובניית הגרף
const KEYS = ['דו', 'דו♯', 'רה', 'רה♯', 'מי', 'פה', 'פה♯', 'סול', 'סול♯', 'לה', 'לה♯', 'סי'];
const SCALES = [
  { n: 'מז׳ור', d: 'שמח ובהיר', s: [0, 2, 4, 5, 7, 9, 11] },
  { n: 'מינור', d: 'עצוב ורגשי', s: [0, 2, 3, 5, 7, 8, 10] },
  { n: 'מינור הרמוני', d: 'דרמטי', s: [0, 2, 3, 5, 7, 8, 11] },
  { n: 'חיג׳אז', d: 'מזרחי וחסידי', s: [0, 1, 4, 5, 7, 8, 10] },
  { n: 'דורי', d: 'גרובי ופולקי', s: [0, 2, 3, 5, 7, 9, 10] },
];
const DIVS = [['1/4', 1], ['1/8 מנוקד', .75], ['1/8', .5], ['טריולה', 1 / 3], ['1/16', .25], ['1/2', 2], ['1/32', .125]];
const FXCATS = { dyn: 'עוצמה ודינמיקה', eq: 'צבע ותדרים', space: 'חלל והד', mod: 'תנועה', dist: 'חספוס ודיסטורשן', pitch: 'גובה צליל וקול', st: 'סטריאו' };
const FXCOL = { dyn: '#2747d6', eq: '#0f8a7f', space: '#7a4fd0', mod: '#d9418c', dist: '#e23a22', pitch: '#c98a00', st: '#3b7f2f' };

const par = (k, n, min, max, def, u = '', o = {}) => ({ k, n, min, max, def, u, ...o });
const A = { adv: 1 };                       // פרמטר שמוצג רק במצב מתקדם
const MIX = (d = 50) => par('mix', 'כמות', 0, 100, d, '%', { tip: 'כמה מהאפקט שומעים ביחס לצליל המקורי' });
const dB = x => Math.pow(10, x / 20);

const setP = (c, a, v) => { if (c.state === 'running') a.setTargetAtTime(v, c.currentTime, .015); else a.value = v; };
const G = (c, v = 1) => { const g = c.createGain(); g.gain.value = v; return g; };
const G2 = c => { const g = G(c); g.channelCount = 2; g.channelCountMode = 'explicit'; return g; };
const BQ = (c, type, f, q = .7, g = 0) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = g; return b; };
const DL = (c, t, max = 2) => { const d = c.createDelay(max); d.delayTime.value = t; return d; };
const LFO = (c, rate, type = 'sine') => { const o = c.createOscillator(); o.type = type; o.frequency.value = rate; o.start(); return o; };
const chain = (...n) => { for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); return n[n.length - 1]; };
function WK(c, name, params) {              // צומת AudioWorklet עם גיבוי שקט אם אין תמיכה
  try {
    const n = new AudioWorkletNode(c, name, { outputChannelCount: [2], parameterData: params || {} });
    n.P = (k, v) => { n.parameters.get(k).value = v; };
    return n;
  } catch (e) { if (name === 'limit') { const d = c.createDynamicsCompressor(); d.threshold.value = -4; d.ratio.value = 20; d.attack.value = .002; d.release.value = .1; d.knee.value = 2; d.P = () => { }; d.port = { postMessage() { } }; return d; } const g = G(c); g.P = () => { }; g.port = { postMessage() { } }; return g; }
}
function wetdry(c, late) {                  // late: מעכב גם את הצליל היבש, אחרת הערבוב ״מבטל״ תדרים
  const i = G2(c), o = G(c), d = G(c), w = G(c); if (late && LAT.shaper) { const z = DL(c, LAT.shaper / c.sampleRate, .1); i.connect(z); z.connect(d); } else i.connect(d); d.connect(o); w.connect(o);
  return { i, o, w, mix(v) { v /= 100; setP(c, d.gain, Math.cos(v * Math.PI / 2)); setP(c, w.gain, Math.sin(v * Math.PI / 2)); } };
}
function curve(fn) { const n = 2048, a = new Float32Array(n); for (let i = 0; i < n; i++)a[i] = fn(i / (n - 1) * 2 - 1); return a; }
const CURVES = {
  soft: k => curve(x => Math.tanh(x * k) / Math.tanh(k)),
  tube: k => curve(x => { const y = x * k + .15; return (Math.tanh(y) - Math.tanh(.15)) * .85; }),
  hard: k => curve(x => Math.max(-.8, Math.min(.8, x * k))),
  fuzz: k => curve(x => Math.sign(x) * (1 - Math.exp(-Math.abs(x) * k * 1.6)) * .85),
};
function shaper(c, cv) { const s = c.createWaveShaper(); s.curve = cv; s.oversample = '4x'; return s; }
const irCache = new Map();
function makeIR(c, type, dec, tone) {
  const key = [c.sampleRate, type, dec.toFixed(2), Math.round(tone)].join();
  if (irCache.has(key)) return irCache.get(key);
  const sr = c.sampleRate, n = Math.max(256, Math.floor(sr * dec * 1.1)), b = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: sr });
  const early = [[7, 11, 17, 23, 31], [13, 23, 37, 53, 71], [3, 5, 7, 11, 13], [29, 47, 73, 101, 139], [33, 66, 99, 132, 165]][type] || [];
  const build = [.004, .025, .001, .07, .002][type];
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch); let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr, k = 1 - Math.exp(-2 * Math.PI * Math.max(400, tone * Math.exp(-1.6 * t / dec)) / sr);
      let x = (Math.random() * 2 - 1) * Math.exp(-6.9 * t / dec) * Math.min(1, t / build);
      if (type === 4) x *= .5 + .5 * Math.sin(2 * Math.PI * 28 * t) ** 6 * 2;   // קפיץ
      lp += k * (x - lp); d[i] = lp;
    }
    early.forEach((ms, j) => { const p = Math.floor((ms + ch * 1.7) * sr / 1000); if (p < n) d[p] += .5 * Math.pow(.75, j) * (j % 2 ? -1 : 1); });
  }
  irCache.set(key, b); if (irCache.size > 24) irCache.delete(irCache.keys().next().value);
  return b;
}
const noiseBuf = (c, crackle, hiss) => {
  const n = c.sampleRate * 4, b = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: c.sampleRate });
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++)d[i] = (Math.random() * 2 - 1) * hiss; for (let k = 0; k < crackle; k++) { const p = Math.floor(Math.random() * (n - 60)), a = Math.random() ** 3; for (let j = 0; j < 40; j++)d[p + j] += a * (Math.random() * 2 - 1) * Math.exp(-j / 8); } }
  return b;
};
const worklet1 = (name, map) => (c) => { const n = WK(c, name); return { in: n, out: n, kill: [n], upd(p) { for (const k in map) n.P(k, map[k](p)); } }; };
// שורת השהיה מאופננת, בסיס לכורוס, פלנג׳ר וויברטו
function modDelay(c, voices, fb) {
  const m = wetdry(c), osc = [], merge = c.createChannelMerger(2), f = G(c, 0), v = [];
  for (let k = 0; k < voices; k++) {
    const d = DL(c, .01, .1), l = LFO(c, 1), g = G(c, 0); l.connect(g); g.connect(d.delayTime); m.i.connect(d); if (fb) { d.connect(f); f.connect(d); }
    const pg = G(c, 1 / Math.sqrt(voices / 2)); d.connect(pg); pg.connect(merge, 0, k % 2); if (voices === 1) pg.connect(merge, 0, 1);
    osc.push(l); v.push({ d, l, g });
  }
  merge.connect(m.w);
  return { m, v, f, osc };
}

const FX = {
  /* ---------- דינמיקה ---------- */
  comp: {
    n: 'קומפרסור', c: 'dyn', d: 'מאזן בין רגעים חזקים לחלשים, כך שהכול נשמע יציב וקרוב.',
    p: [par('thr', 'סף', -60, 0, -24, 'dB', { tip: 'מאיזו עוצמה הקומפרסור מתחיל לעבוד. ערך נמוך משמעו יותר דחיסה' }), par('ratio', 'יחס', 1, 20, 4, ':1', { tip: 'כמה חזק הוא דוחס את מה שמעל הסף' }), par('att', 'תגובה', 0, 200, 10, 'ms', { ...A, tip: 'כמה מהר הוא נכנס לפעולה' }), par('rel', 'שחרור', 20, 1000, 180, 'ms', A), par('gain', 'עוצמת יציאה', -12, 18, 0, 'dB')],
    pre: { 'שירה': { thr: -26, ratio: 4, att: 6, rel: 160, gain: 2 }, 'תופים': { thr: -20, ratio: 5, att: 25, rel: 90, gain: 2 }, 'עדין': { thr: -18, ratio: 2, att: 20, rel: 250, gain: 0 }, 'מעוך': { thr: -42, ratio: 14, att: 1, rel: 80, gain: 0 } },
    make(c) { const n = c.createDynamicsCompressor(), g = G(c); n.connect(g); n.knee.value = 8; return { in: n, out: g, gr: () => n.reduction, upd(p) { setP(c, n.threshold, p.thr); setP(c, n.ratio, p.ratio); setP(c, n.attack, p.att / 1000); setP(c, n.release, p.rel / 1000); setP(c, g.gain, dB(p.gain)); } }; }
  },
  limit: { n: 'לימיטר', c: 'dyn', d: 'מגביר ומונע צרימה. תקרה שהצליל לא יכול לעבור.', p: [par('drive', 'דחיפה', 0, 24, 4, 'dB', { tip: 'כמה להגביר לפני התקרה' }), par('ceil', 'תקרה', -12, 0, -1, 'dB'), par('rel', 'שחרור', 10, 800, 120, 'ms', A)], pre: { 'עדין': { drive: 3, ceil: -1 }, 'חזק': { drive: 8, ceil: -1 }, 'מקסימום': { drive: 14, ceil: -.5 } }, make: worklet1('limit', { drive: p => p.drive, ceil: p => p.ceil, rel: p => p.rel }) },
  gate: { n: 'שער רעש', c: 'dyn', d: 'משתיק את הערוץ כשלא שרים או מנגנים, ומעלים רחשי רקע.', p: [par('thr', 'סף', -80, -5, -45, 'dB', { tip: 'כל מה שחלש מהסף מושתק' }), par('rel', 'סגירה', 10, 1000, 150, 'ms'), par('att', 'פתיחה', .1, 50, 2, 'ms', A), par('range', 'עומק', -80, -3, -60, 'dB', A)], pre: { 'שירה': { thr: -48, rel: 250 }, 'גיטרה': { thr: -52, rel: 180 }, 'תופים קצוץ': { thr: -30, rel: 50 } }, make: worklet1('gate', { thr: p => p.thr, att: p => p.att, rel: p => p.rel, range: p => p.range }) },
  deess: { n: 'מרכך שריקות', c: 'dyn', d: 'מרגיע צלילי ״ס״ ו״ש״ חדים בהקלטת קול.', p: [par('amt', 'כמות', 0, 100, 70, '%'), par('thr', 'רגישות', -60, -5, -34, 'dB'), par('freq', 'תדר', 2500, 11000, 5500, 'Hz', { log: 1, ...A })], make: worklet1('deess', { amt: p => p.amt / 100, thr: p => p.thr, freq: p => p.freq }) },
  trans: { n: 'מעצב מכות', c: 'dyn', d: 'מוסיף או מוריד ״קליק״ וזנב של תופים וכלי מיתר.', p: [par('att', 'מכה', -100, 100, 40, '%'), par('sus', 'זנב', -100, 100, 0, '%')], pre: { 'פאנץ׳': { att: 70, sus: -10 }, 'יבש וקצר': { att: 20, sus: -80 }, 'רך': { att: -60, sus: 30 } }, make: worklet1('trans', { att: p => p.att / 100, sus: p => p.sus / 100 }) },

  /* ---------- תדרים ---------- */
  eq: {
    n: 'אקולייזר', c: 'eq', d: 'חמישה פסי תדר, מבס עמוק ועד ברק עליון. הגרף מראה מה קורה.', eq: 1,
    p: [par('g1', 'בס', -18, 18, 0, 'dB'), par('g2', 'חום', -18, 18, 0, 'dB'), par('g3', 'אמצע', -18, 18, 0, 'dB'), par('g4', 'נוכחות', -18, 18, 0, 'dB'), par('g5', 'ברק', -18, 18, 0, 'dB'),
    par('f1', 'תדר בס', 30, 300, 90, 'Hz', { log: 1, ...A }), par('f2', 'תדר חום', 100, 900, 280, 'Hz', { log: 1, ...A }), par('f3', 'תדר אמצע', 300, 3500, 1000, 'Hz', { log: 1, ...A }), par('f4', 'תדר נוכחות', 1500, 9000, 3800, 'Hz', { log: 1, ...A }), par('f5', 'תדר ברק', 4000, 16000, 9500, 'Hz', { log: 1, ...A })],
    pre: { 'שירה ברורה': { g1: -8, g2: -3, g3: 0, g4: 3, g5: 3 }, 'חם': { g1: 2, g2: 3, g3: 0, g4: -2, g5: -2 }, 'בס חזק': { g1: 7, g2: -2, g3: 0, g4: 0, g5: 0 }, 'סמיילי': { g1: 5, g2: 0, g3: -4, g4: 1, g5: 5 }, 'פחות בוצי': { g1: 0, g2: -6, g3: -1, g4: 2, g5: 1 } },
    make(c) { const t = ['lowshelf', 'peaking', 'peaking', 'peaking', 'highshelf'], b = t.map(x => BQ(c, x, 1000, .9)); chain(...b); return { in: b[0], out: b[4], bands: b, upd(p) { b.forEach((f, i) => { setP(c, f.gain, p['g' + (i + 1)]); setP(c, f.frequency, p['f' + (i + 1)]); }); } }; }
  },
  hp: { n: 'חיתוך בס', c: 'eq', d: 'מסיר רעם ורעשים נמוכים. כמעט כל הקלטת קול מרוויחה ממנו.', p: [par('f', 'תדר', 20, 2000, 100, 'Hz', { log: 1 }), par('q', 'הדגשה', .1, 12, .7, '', A)], pre: { 'שירה': { f: 100 }, 'גיטרה': { f: 130 }, 'אפקט דק': { f: 700, q: 2 } }, make(c) { const a = BQ(c, 'highpass', 100), b = BQ(c, 'highpass', 100); a.connect(b); return { in: a, out: b, upd(p) { setP(c, a.frequency, p.f); setP(c, b.frequency, p.f); setP(c, a.Q, p.q); } }; } },
  lp: { n: 'פילטר עמום', c: 'eq', d: 'חותך צלילים גבוהים, כמו מוזיקה שנשמעת מחדר סמוך.', p: [par('f', 'תדר', 80, 18000, 2500, 'Hz', { log: 1 }), par('q', 'רזוננס', .1, 18, 1, '')], pre: { 'מתחת למים': { f: 450, q: 3 }, 'מהחדר השני': { f: 900, q: .5 }, 'ריכוך': { f: 7500, q: .5 } }, make(c) { const a = BQ(c, 'lowpass', 2500), b = BQ(c, 'lowpass', 2500); a.connect(b); return { in: a, out: b, upd(p) { setP(c, a.frequency, p.f); setP(c, b.frequency, p.f); setP(c, a.Q, p.q); } }; } },
  phone: { n: 'טלפון ורדיו', c: 'eq', d: 'צליל דק וישן כמו שיחת טלפון, מגפון או רדיו.', p: [par('lo', 'חיתוך נמוך', 100, 1500, 450, 'Hz', { log: 1 }), par('hi', 'חיתוך גבוה', 1200, 8000, 3000, 'Hz', { log: 1 }), par('dr', 'לכלוך', 0, 100, 35, '%'), MIX(100)], pre: { 'טלפון': { lo: 450, hi: 3000, dr: 30 }, 'מגפון': { lo: 700, hi: 4200, dr: 85 }, 'רדיו ישן': { lo: 250, hi: 4500, dr: 45 } }, make(c) { const m = wetdry(c, 1), h = BQ(c, 'highpass', 400, 1), l = BQ(c, 'lowpass', 3000, 1), k = BQ(c, 'peaking', 1500, 1, 6), s = shaper(c, null); chain(m.i, h, s, k, l, m.w); return { in: m.i, out: m.o, upd(p, q) { setP(c, h.frequency, p.lo); setP(c, l.frequency, p.hi); if (!q || q === 'dr') s.curve = CURVES.tube(1 + p.dr / 8); m.mix(p.mix); } }; } },
  excite: { n: 'ברק ואוויר', c: 'eq', d: 'יוצר הרמוניות גבוהות חדשות. מחייה הקלטה עמומה.', p: [par('f', 'מאיפה', 1500, 9000, 3500, 'Hz', { log: 1, ...A }), par('amt', 'ברק', 0, 100, 35, '%')], make(c) { const i = G2(c), o = G(c), h = BQ(c, 'highpass', 3500), s = shaper(c, CURVES.tube(6)), h2 = BQ(c, 'highpass', 5000), w = G(c, 0); i.connect(o); chain(i, h, s, h2, w, o); return { in: i, out: o, upd(p) { setP(c, h.frequency, p.f); setP(c, h2.frequency, p.f * 1.2); setP(c, w.gain, p.amt / 100 * .7); } }; } },
  sub: { n: 'מגביר בס', c: 'eq', d: 'מוסיף משקל ועומק לתופי בס, לגיטרת בס ול-808.', p: [par('f', 'תדר', 35, 160, 65, 'Hz', { log: 1 }), par('amt', 'משקל', 0, 18, 6, 'dB'), par('har', 'נוכחות ברמקול קטן', 0, 100, 25, '%', { tip: 'מוסיף הרמוניות כדי שישמעו את הבס גם בטלפון' })], make(c) { const i = G2(c), b = BQ(c, 'peaking', 65, 1), o = G(c), l = BQ(c, 'lowpass', 140), s = shaper(c, CURVES.tube(8)), h = BQ(c, 'highpass', 90), w = G(c, 0); chain(i, b, o); chain(i, l, s, h, w, o); return { in: i, out: o, upd(p) { setP(c, b.frequency, p.f); setP(c, b.gain, p.amt); setP(c, l.frequency, p.f * 2); setP(c, w.gain, p.har / 100 * .5); } }; } },
  wah: { n: 'וואה אוטומטי', c: 'eq', d: 'פילטר שנפתח ונסגר בקצב. צליל פאנק קלאסי.', p: [par('rate', 'מהירות', .1, 10, 2, 'Hz', { log: 1 }), par('f', 'מרכז', 200, 3000, 800, 'Hz', { log: 1 }), par('dep', 'עומק', 0, 100, 65, '%'), par('q', 'חדות', 1, 15, 5, '', A), MIX(100)], make(c) { const m = wetdry(c), b = BQ(c, 'bandpass', 800, 5), k = G(c, 2), l = LFO(c, 2), g = G(c, 0); l.connect(g); g.connect(b.detune); chain(m.i, b, k, m.w); return { in: m.i, out: m.o, osc: [l], upd(p) { setP(c, l.frequency, p.rate); setP(c, b.frequency, p.f); setP(c, b.Q, p.q); setP(c, g.gain, p.dep * 20); m.mix(p.mix); } }; } },

  /* ---------- חלל ---------- */
  reverb: {
    n: 'ריוורב', c: 'space', d: 'שם את הצליל בתוך חלל: מחדר קטן ועד קתדרלה.',
    p: [par('type', 'חלל', 0, 4, 1, '', { opts: ['חדר', 'אולם', 'פלטה', 'קתדרלה', 'קפיץ'] }), par('dec', 'אורך', .2, 9, 2.2, 's', { log: 1, tip: 'כמה זמן ההד ממשיך להדהד' }), par('pre', 'השהיה לפני', 0, 150, 15, 'ms', A), par('tone', 'בהירות', 800, 16000, 7000, 'Hz', { log: 1 }), MIX(30)],
    pre: { 'חדר חמים': { type: 0, dec: .7, tone: 5000, mix: 25, pre: 5 }, 'שירה באולם': { type: 1, dec: 2.2, tone: 7500, mix: 28, pre: 35 }, 'פלטה לתופים': { type: 2, dec: 1.2, tone: 9500, mix: 25, pre: 0 }, 'קתדרלה': { type: 3, dec: 6, tone: 5000, mix: 45, pre: 50 }, 'קפיץ גיטרה': { type: 4, dec: 1.6, tone: 4500, mix: 30, pre: 0 } },
    make(c) { const m = wetdry(c), pd = DL(c, 0, .3), v = c.createConvolver(), h = BQ(c, 'highpass', 180); let tm, sig = ''; chain(m.i, pd, v, h, m.w); const g = G(c, 1.4); h.disconnect(); chain(h, g, m.w); const ir = p => { const s = [p.type, p.dec, p.tone].join(); if (s !== sig) { sig = s; v.buffer = makeIR(c, Math.round(p.type), p.dec, p.tone); } }; return { in: m.i, out: m.o, upd(p, k) { setP(c, pd.delayTime, p.pre / 1000); m.mix(p.mix); if (!sig) ir(p); else { clearTimeout(tm); const q = { ...p }; tm = setTimeout(() => ir(q), 120); } }, stop: () => clearTimeout(tm) }; }
  },
  delay: {
    n: 'דיליי', c: 'space', d: 'חזרות של הצליל שדועכות לאט, מסונכרנות לקצב השיר.',
    p: [par('div', 'מרווח', 0, 6, 1, '', { opts: DIVS.map(x => x[0]) }), par('fb', 'חזרות', 0, 92, 38, '%'), par('tone', 'בהירות', 500, 14000, 4500, 'Hz', { log: 1, ...A }), MIX(28)],
    pre: { 'שירה': { div: 0, fb: 28, mix: 18, tone: 3500 }, 'גיטרה': { div: 1, fb: 42, mix: 32, tone: 5000 }, 'סלאפ': { div: 6, fb: 5, mix: 35, tone: 6000 }, 'אינסופי': { div: 2, fb: 85, mix: 40, tone: 2500 } },
    make(c, env) { const m = wetdry(c), d = DL(c, .3, 5), f = G(c, 0), l = BQ(c, 'lowpass', 4500, .5), h = BQ(c, 'highpass', 150, .5); chain(m.i, d, l, h, m.w); chain(h, f, d); return { in: m.i, out: m.o, upd(p) { setP(c, d.delayTime, Math.min(4.9, DIVS[p.div | 0][1] * 60 / env.bpm)); setP(c, f.gain, p.fb / 100); setP(c, l.frequency, p.tone); m.mix(p.mix); } }; }
  },
  pong: { n: 'דיליי פינג-פונג', c: 'space', d: 'החזרות קופצות בין האוזן השמאלית לימנית.', p: [par('div', 'מרווח', 0, 6, 2, '', { opts: DIVS.map(x => x[0]) }), par('fb', 'חזרות', 0, 90, 45, '%'), MIX(30)], make(c, env) { const m = wetdry(c), a = DL(c, .3, 5), b = DL(c, .3, 5), f = G(c, 0), l = BQ(c, 'lowpass', 5000, .5), mr = c.createChannelMerger(2), mono = G(c); mono.channelCount = 1; mono.channelCountMode = 'explicit'; chain(m.i, mono, a, l, b, f, a); l.connect(mr, 0, 0); b.connect(mr, 0, 1); mr.connect(m.w); return { in: m.i, out: m.o, upd(p) { const t = Math.min(4.9, DIVS[p.div | 0][1] * 60 / env.bpm); setP(c, a.delayTime, t); setP(c, b.delayTime, t); setP(c, f.gain, p.fb / 100); m.mix(p.mix); } }; } },
  echo: { n: 'אקו טייפ', c: 'space', d: 'הד חם ומתנדנד כמו מכונת סלילים ישנה.', p: [par('t', 'זמן', 40, 1200, 340, 'ms', { log: 1 }), par('fb', 'חזרות', 0, 95, 50, '%'), par('wow', 'נדנוד', 0, 100, 35, '%'), par('dr', 'חום', 0, 100, 40, '%', A), MIX(32)], make(c) { const m = wetdry(c), d = DL(c, .3, 2), f = G(c, 0), s = shaper(c, null), l = BQ(c, 'lowpass', 2800, .5), h = BQ(c, 'highpass', 200, .5), o = LFO(c, .7), g = G(c, 0); o.connect(g); g.connect(d.delayTime); chain(m.i, d, s, l, h, m.w); chain(h, f, d); return { in: m.i, out: m.o, osc: [o], upd(p, k) { setP(c, d.delayTime, p.t / 1000); setP(c, f.gain, p.fb / 100); setP(c, g.gain, p.wow / 100 * .004); if (!k || k === 'dr') s.curve = CURVES.soft(1 + p.dr / 30); m.mix(p.mix); } }; } },

  /* ---------- תנועה ---------- */
  chorus: { n: 'כורוס', c: 'mod', d: 'כמו כמה נגנים שמנגנים יחד. מעבה ומרחיב.', p: [par('rate', 'מהירות', .05, 6, .8, 'Hz', { log: 1 }), par('dep', 'עומק', 0, 100, 45, '%'), MIX(50)], make(c) { const x = modDelay(c, 4); return { in: x.m.i, out: x.m.o, osc: x.osc, upd(p) { x.v.forEach((v, i) => { setP(c, v.d.delayTime, .012 + i * .0045); setP(c, v.l.frequency, p.rate * (1 + i * .13)); setP(c, v.g.gain, p.dep / 100 * .005 * (i % 2 ? -1 : 1)); }); x.m.mix(p.mix); } }; } },
  flanger: { n: 'פלנג׳ר', c: 'mod', d: 'סחרור מתכתי כמו מטוס סילון שחולף.', p: [par('rate', 'מהירות', .03, 5, .25, 'Hz', { log: 1 }), par('dep', 'עומק', 0, 100, 70, '%'), par('fb', 'חריפות', 0, 92, 60, '%'), MIX(50)], make(c) { const x = modDelay(c, 1, 1); return { in: x.m.i, out: x.m.o, osc: x.osc, upd(p) { const v = x.v[0]; setP(c, v.d.delayTime, .0045); setP(c, v.l.frequency, p.rate); setP(c, v.g.gain, p.dep / 100 * .0038); setP(c, x.f.gain, p.fb / 100); x.m.mix(p.mix); } }; } },
  phaser: { n: 'פייזר', c: 'mod', d: 'גל רך שעובר בתוך הצליל. מצוין לקלידים ולגיטרה.', p: [par('rate', 'מהירות', .03, 8, .4, 'Hz', { log: 1 }), par('dep', 'עומק', 0, 100, 70, '%'), par('fb', 'עוצמת הגל', 0, 85, 40, '%', A), MIX(50)], make(c) { const m = wetdry(c), l = LFO(c, .4), g = G(c, 0), f = G(c, 0), b = [300, 600, 1100, 2000, 3400, 5500].map(x => BQ(c, 'allpass', x, .6)); l.connect(g); b.forEach(x => g.connect(x.detune)); chain(m.i, ...b, m.w); const dz = DL(c, .003, .05); chain(b[5], f, dz, b[0]); return { in: m.i, out: m.o, osc: [l], upd(p) { setP(c, l.frequency, p.rate); setP(c, g.gain, p.dep * 18); setP(c, f.gain, p.fb / 100); m.mix(p.mix); } }; } },
  trem: { n: 'טרמולו', c: 'mod', d: 'העוצמה עולה ויורדת במהירות, כמו מגבר וינטג׳.', p: [par('rate', 'מהירות', .5, 20, 5, 'Hz', { log: 1 }), par('dep', 'עומק', 0, 100, 60, '%'), par('sh', 'צורה', 0, 2, 0, '', { opts: ['גל רך', 'משולש', 'מרובע'], ...A })], make(c) { const n = G(c), l = LFO(c, 5), g = G(c, 0); l.connect(g); g.connect(n.gain); return { in: n, out: n, osc: [l], upd(p) { l.type = ['sine', 'triangle', 'square'][p.sh | 0]; setP(c, l.frequency, p.rate); setP(c, g.gain, p.dep / 200); setP(c, n.gain, 1 - p.dep / 200); } }; } },
  vib: { n: 'ויברטו', c: 'mod', d: 'רעד קטן בגובה הצליל, כמו זמר שמותח תו.', p: [par('rate', 'מהירות', .5, 12, 5, 'Hz', { log: 1 }), par('dep', 'עומק', 0, 100, 30, '%')], make(c) { const x = modDelay(c, 1); return { in: x.m.i, out: x.m.o, osc: x.osc, upd(p) { const v = x.v[0]; setP(c, v.d.delayTime, .008); setP(c, v.l.frequency, p.rate); setP(c, v.g.gain, p.dep / 100 * .012 / p.rate); x.m.mix(100); } }; } },
  apan: { n: 'פאן אוטומטי', c: 'mod', d: 'הצליל נע לבד מצד לצד. חובה עם אוזניות.', p: [par('rate', 'מהירות', .05, 10, .5, 'Hz', { log: 1 }), par('dep', 'רוחב', 0, 100, 80, '%')], make(c) { const n = c.createStereoPanner(), l = LFO(c, .5), g = G(c, 0); l.connect(g); g.connect(n.pan); return { in: n, out: n, osc: [l], upd(p) { setP(c, l.frequency, p.rate); setP(c, g.gain, p.dep / 100); } }; } },
  rotary: { n: 'רמקול מסתובב', c: 'mod', d: 'הסחרור המפורסם של אורגן האמונד.', p: [par('rate', 'מהירות', .5, 9, 6, 'Hz', { log: 1 }), par('dep', 'עומק', 0, 100, 60, '%'), MIX(80)], pre: { 'איטי': { rate: .8, dep: 60 }, 'מהיר': { rate: 6.5, dep: 65 } }, make(c) { const m = wetdry(c), d = DL(c, .004, .05), l = LFO(c, 6), g = G(c, 0), a = G(c), ag = G(c, 0), pn = c.createStereoPanner(), pg = G(c, 0); l.connect(g); g.connect(d.delayTime); l.connect(ag); ag.connect(a.gain); l.connect(pg); pg.connect(pn.pan); chain(m.i, d, a, pn, m.w); return { in: m.i, out: m.o, osc: [l], upd(p) { const k = p.dep / 100; setP(c, l.frequency, p.rate); setP(c, g.gain, k * .0012); setP(c, ag.gain, k * .3); setP(c, pg.gain, k * .7); m.mix(p.mix); } }; } },
  chop: {
    n: 'צ׳ופר קצבי', c: 'mod', d: 'קוצץ את הצליל לפי הקצב. הופך אקורד ארוך לגרוב.', p: [par('div', 'קצב', 0, 6, 4, '', { opts: DIVS.map(x => x[0]) }), par('duty', 'אורך צליל', 10, 90, 50, '%'), par('dep', 'עומק', 0, 100, 100, '%')],
    make(c, env) {
      const n = G(c, 1), w = G(c, 0); let src = null, last = [0, 0], P = null; w.connect(n.gain);
      const go = (t, b) => { if (!P) return; last = [t, b]; if (src) try { src.stop(t); } catch (e) { } const sr = c.sampleRate, buf = new AudioBuffer({ length: sr, sampleRate: sr }), d = buf.getChannelData(0), du = P.duty / 100, e = .04; for (let i = 0; i < sr; i++) { const x = i / sr; d[i] = x < e ? x / e : x < du ? 1 : x < du + e ? 1 - (x - du) / e : 0; } src = c.createBufferSource(); src.buffer = buf; src.loop = true; const div = DIVS[P.div | 0][1]; src.playbackRate.value = env.bpm / 60 / div; src.connect(w); src.start(Math.max(0, t), ((b / div) % 1 + 1) % 1); };
      return { in: n, out: n, sync: go, stop() { if (src) try { src.stop(); } catch (e) { } }, upd(p) { P = { ...p }; setP(c, n.gain, 1 - p.dep / 100); setP(c, w.gain, p.dep / 100); go(c.currentTime, last[1] + (c.currentTime - last[0]) * env.bpm / 60); } };
    }
  },

  /* ---------- דיסטורשן ---------- */
  drive: { n: 'אוברדרייב', c: 'dist', d: 'חספוס חם, כמו מגבר מנורות שדוחפים אותו.', p: [par('dr', 'דחיפה', 0, 100, 40, '%'), par('tone', 'טון', 800, 12000, 4500, 'Hz', { log: 1 }), par('lev', 'עוצמה', -24, 6, -5, 'dB'), MIX(100)], make: mkDrive('tube', 25) },
  dist: { n: 'דיסטורשן', c: 'dist', d: 'רוק כבד. לכלוך חזק וצפוף.', p: [par('dr', 'דחיפה', 0, 100, 60, '%'), par('tone', 'טון', 800, 12000, 4000, 'Hz', { log: 1 }), par('lev', 'עוצמה', -24, 6, -9, 'dB'), MIX(100)], make: mkDrive('hard', 60) },
  fuzz: { n: 'פאז', c: 'dist', d: 'זמזום פרוע בסגנון שנות השישים.', p: [par('dr', 'דחיפה', 0, 100, 65, '%'), par('tone', 'טון', 800, 12000, 3500, 'Hz', { log: 1 }), par('lev', 'עוצמה', -24, 6, -11, 'dB'), MIX(100)], make: mkDrive('fuzz', 120) },
  amp: {
    n: 'מגבר גיטרה', c: 'dist', d: 'מחברים גיטרה ישר למחשב ומקבלים צליל של מגבר ותיבה.', p: [par('type', 'דגם', 0, 3, 1, '', { opts: ['נקי', 'קראנץ׳', 'רוק', 'מטאל'] }), par('dr', 'גיין', 0, 100, 45, '%'), par('bass', 'בס', -12, 12, 0, 'dB'), par('mid', 'אמצע', -12, 12, 0, 'dB'), par('treb', 'גבוהים', -12, 12, 0, 'dB'), par('lev', 'עוצמה', -24, 12, -4, 'dB')],
    make(c) { const h = BQ(c, 'highpass', 90), s = shaper(c, null), b = BQ(c, 'lowshelf', 150), m = BQ(c, 'peaking', 700, .8), t = BQ(c, 'highshelf', 2800), cb = BQ(c, 'peaking', 2400, 1.2, 5), l1 = BQ(c, 'lowpass', 4800, .8), l2 = BQ(c, 'lowpass', 5600, .6), o = G(c); chain(h, s, b, m, t, cb, l1, l2, o); return { in: h, out: o, upd(p, k) { if (!k || k === 'type' || k === 'dr') { const ty = p.type | 0; s.curve = CURVES[['soft', 'tube', 'tube', 'hard'][ty]](1 + p.dr * [.03, .16, .5, 1.2][ty]); setP(c, h.frequency, [70, 90, 110, 140][ty]); } setP(c, b.gain, p.bass); setP(c, m.gain, p.mid - ((p.type | 0) === 3 ? 5 : 0)); setP(c, t.gain, p.treb); setP(c, o.gain, dB(p.lev - (p.type | 0) * 2)); } }; }
  },
  tape: { n: 'חום של טייפ', c: 'dist', d: 'ריכוך ועיבוי עדין, כמו הקלטה על סליל. מתאים כמעט לכול.', p: [par('dr', 'חום', 0, 100, 40, '%'), par('tone', 'ריכוך', 3000, 18000, 12000, 'Hz', { log: 1 }), MIX(100)], make(c) { const m = wetdry(c, 1), b = BQ(c, 'lowshelf', 110, 1, 1.5), s = shaper(c, null), l = BQ(c, 'lowpass', 12000, .5); chain(m.i, b, s, l, m.w); return { in: m.i, out: m.o, upd(p, k) { if (!k || k === 'dr') s.curve = CURVES.soft(.4 + p.dr / 28); setP(c, l.frequency, p.tone); m.mix(p.mix); } }; } },
  crush: { n: 'ביט-קראשר', c: 'dist', d: 'צליל דיגיטלי שבור של משחקי מחשב ישנים.', p: [par('bits', 'ביטים', 1, 16, 7, ''), par('down', 'פיקסול', 1, 40, 5, 'x', { log: 1 }), MIX(100)], pre: { 'משחק 8-ביט': { bits: 5, down: 6, mix: 100 }, 'עדין': { bits: 10, down: 3, mix: 60 }, 'הרס': { bits: 3, down: 18, mix: 100 } }, make: worklet1('crush', { bits: p => p.bits, down: p => p.down, mix: p => p.mix / 100 }) },
  vinyl: { n: 'תקליט ישן', c: 'dist', d: 'פצפוצים, רחש ונדנוד. הבסיס של כל ביט לואו-פיי.', p: [par('cr', 'פצפוצים', 0, 100, 45, '%'), par('wow', 'נדנוד', 0, 100, 35, '%'), par('tone', 'עמימות', 1500, 14000, 5500, 'Hz', { log: 1 })], make(c) { const i = G2(c), d = DL(c, .02, .1), l = BQ(c, 'lowpass', 5500, .6), h = BQ(c, 'highpass', 60), o = G(c), w = LFO(c, .55), g = G(c, 0), nb = c.createBufferSource(), ng = G(c, 0); nb.buffer = noiseBuf(c, 90, .012); nb.loop = true; nb.start(); w.connect(g); g.connect(d.delayTime); chain(i, d, l, h, o); chain(nb, ng, o); return { in: i, out: o, osc: [w, nb], upd(p) { setP(c, ng.gain, p.cr / 100 * .35); setP(c, g.gain, p.wow / 100 * .0025); setP(c, l.frequency, p.tone); } }; } },

  /* ---------- גובה וקול ---------- */
  tune: {
    n: 'אוטוטיון', c: 'pitch', d: 'מיישר שירה לתווים הנכונים. עדין לתיקון, חזק לאפקט טראפ.', p: [par('key', 'סולם', 0, 11, 0, '', { opts: KEYS }), par('scale', 'סוג', 0, 6, 5, '', { opts: [...SCALES.map(s => s.n), 'כל התווים', 'תו אחד (רובוט)'] }), par('speed', 'מהירות', 0, 100, 80, '%', { tip: 'מהיר נשמע רובוטי, איטי נשמע טבעי' }), par('amt', 'כמות תיקון', 0, 100, 100, '%')],
    pre: { 'טבעי': { speed: 35, amt: 75 }, 'פופ': { speed: 70, amt: 100 }, 'טראפ חזק': { speed: 100, amt: 100 } }, make: worklet1('tune', { key: p => p.key, scale: p => p.scale, speed: p => p.speed / 100, amt: p => p.amt / 100 })
  },
  pitch: { n: 'שינוי גובה', c: 'pitch', d: 'מעלה או מוריד את הקול בלי לשנות מהירות.', p: [par('semi', 'חצאי טונים', -12, 12, 4, '', { step: 1 }), MIX(100)], pre: { 'סנאי': { semi: 9, mix: 100 }, 'מפלצת': { semi: -8, mix: 100 }, 'אוקטבה למטה': { semi: -12, mix: 50 } }, make: worklet1('pitch', { semi: p => p.semi, mix: p => p.mix / 100 }) },
  harm: { n: 'הרמוניה', c: 'pitch', d: 'מוסיף שני קולות נוספים, כמו זמרי ליווי.', p: [par('a', 'קול ראשון', -12, 12, 4, '', { step: 1, tip: 'מרחק בחצאי טונים מהקול המקורי' }), par('b', 'קול שני', -12, 12, 7, '', { step: 1 }), par('lev', 'עוצמת הקולות', 0, 100, 45, '%')], pre: { 'מז׳ורי': { a: 4, b: 7 }, 'מינורי': { a: 3, b: 7 }, 'אוקטבות': { a: 12, b: -12 }, 'קוורטות': { a: 5, b: -5 } }, make(c) { const i = G2(c), o = G(c), a = WK(c, 'pitch'), b = WK(c, 'pitch'), pa = c.createStereoPanner(), pb = c.createStereoPanner(), g = G(c, 0); pa.pan.value = -.6; pb.pan.value = .6; i.connect(o); chain(i, a, pa, g, o); chain(i, b, pb, g); return { in: i, out: o, kill: [a, b], upd(p) { a.P('semi', p.a); b.P('semi', p.b); setP(c, g.gain, p.lev / 100 * .9); } }; } },
  doubler: { n: 'הכפלת קול', c: 'pitch', d: 'כאילו הקליטו את אותו קטע פעמיים. שירה גדולה ורחבה.', p: [par('det', 'הבדל', 1, 40, 12, 'cent'), par('lev', 'כמות', 0, 100, 55, '%')], make(c) { const i = G2(c), o = G(c), a = WK(c, 'pitch'), b = WK(c, 'pitch'), da = DL(c, .011, .1), dd = DL(c, .019, .1), pa = c.createStereoPanner(), pb = c.createStereoPanner(), g = G(c, 0); pa.pan.value = -.85; pb.pan.value = .85; i.connect(o); chain(i, a, da, pa, g, o); chain(i, b, dd, pb, g); return { in: i, out: o, kill: [a, b], upd(p) { a.P('semi', p.det / 100); b.P('semi', -p.det / 100); setP(c, g.gain, p.lev / 100 * .8); } }; } },
  robot: { n: 'רובוט', c: 'pitch', d: 'קול מתכתי של רובוט או חייזר.', p: [par('f', 'תדר', 15, 1500, 60, 'Hz', { log: 1 }), MIX(80)], pre: { 'רובוט': { f: 55, mix: 85 }, 'חייזר': { f: 420, mix: 70 }, 'פעמון': { f: 900, mix: 60 } }, make(c) { const m = wetdry(c), r = G(c, 0), l = LFO(c, 60); l.connect(r.gain); const g = G(c, 1.6); chain(m.i, r, g, m.w); return { in: m.i, out: m.o, osc: [l], upd(p) { setP(c, l.frequency, p.f); m.mix(p.mix); } }; } },

  /* ---------- סטריאו ---------- */
  wide: { n: 'מרחיב סטריאו', c: 'st', d: 'פורש את הצליל לצדדים, או מכווץ אותו למרכז.', p: [par('w', 'רוחב', 0, 200, 140, '%', { tip: '100 זה המקור, 0 זה מונו' }), par('haas', 'עומק לצליל מונו', 0, 30, 0, 'ms', { tip: 'השהיה קטנה בצד אחד שפותחת הקלטת מונו' })], make(c) { const i = G2(c), s = c.createChannelSplitter(2), m = c.createChannelMerger(2), d = DL(c, 0, .05), g = [0, 1, 2, 3].map(() => G(c)); i.connect(s); s.connect(g[0], 0); s.connect(g[1], 1); s.connect(g[2], 0); s.connect(g[3], 1); g[0].connect(m, 0, 0); g[1].connect(m, 0, 0); g[2].connect(d); g[3].connect(d); d.connect(m, 0, 1); return { in: i, out: m, upd(p) { const w = p.w / 100, a = (1 + w) / 2, b = (1 - w) / 2; [a, b, b, a].forEach((v, k) => setP(c, g[k].gain, v)); setP(c, d.delayTime, p.haas / 1000); } }; } },
  gain: { n: 'עוצמה', c: 'st', d: 'כפתור עוצמה פשוט באמצע השרשרת.', p: [par('g', 'עוצמה', -30, 24, 0, 'dB')], make(c) { const g = G(c); return { in: g, out: g, upd(p) { setP(c, g.gain, dB(p.g)); } }; } },
};
function mkDrive(kind, k) { return c => { const m = wetdry(c, 1), h = BQ(c, 'highpass', 60), s = shaper(c, null), l = BQ(c, 'lowpass', 4500, .5), g = G(c); chain(m.i, h, s, l, g, m.w); return { in: m.i, out: m.o, upd(p, q) { if (!q || q === 'dr') s.curve = CURVES[kind](1 + p.dr / 100 * k); setP(c, l.frequency, p.tone); setP(c, g.gain, dB(p.lev)); m.mix(p.mix); } }; }; }

let _id = Date.now();
const _ses = Math.random().toString(36).slice(2, 7), uid = () => (++_id).toString(36) + _ses;
const newFx = (type, over = {}) => ({ id: uid(), type, on: true, p: { ...Object.fromEntries(FX[type].p.map(x => [x.k, x.def])), ...over } });

// שרשראות מוכנות בלחיצה אחת
const RECIPES = [
  { g: 'שירה', n: 'שירה נקייה', d: 'ברורה, מאוזנת וקרובה', fx: [['hp', { f: 95 }], ['deess'], ['comp', FX.comp.pre['שירה']], ['eq', FX.eq.pre['שירה ברורה']], ['reverb', { type: 2, dec: 1.4, mix: 14, pre: 25 }]] },
  { g: 'שירה', n: 'פופ מקצועי', d: 'כפולה, מבריקה ורחבה', fx: [['hp', { f: 110 }], ['tune', { speed: 55, amt: 80 }], ['comp', { thr: -28, ratio: 5, gain: 2 }], ['eq', { g1: -8, g2: -3, g4: 4, g5: 4 }], ['deess'], ['doubler', { lev: 35 }], ['delay', { div: 0, fb: 22, mix: 12 }], ['reverb', { type: 1, dec: 2, mix: 18, pre: 35 }]] },
  { g: 'שירה', n: 'אוטוטיון טראפ', d: 'קול רובוטי עם הד רחב', fx: [['hp', { f: 110 }], ['tune', { speed: 100, amt: 100 }], ['comp', { thr: -30, ratio: 6, gain: 2 }], ['excite', { amt: 40 }], ['pong', { div: 1, fb: 35, mix: 20 }], ['reverb', { type: 1, dec: 2.8, mix: 22 }]] },
  { g: 'שירה', n: 'פודקאסט', d: 'קול דיבור חם בלי רעש', fx: [['hp', { f: 80 }], ['gate', { thr: -50, rel: 300, range: -18 }], ['comp', { thr: -28, ratio: 4, gain: 4 }], ['deess'], ['eq', { g1: 1, g2: -2, g4: 3, g5: 1 }], ['limit', { drive: 3 }]] },
  { g: 'שירה', n: 'קתדרלה', d: 'קול עצום ומהדהד', fx: [['hp', { f: 140 }], ['comp'], ['reverb', FX.reverb.pre['קתדרלה']]] },
  { g: 'שירה', n: 'מהרדיו', d: 'קול ישן ודק', fx: [['phone', FX.phone.pre['רדיו ישן']], ['vinyl', { cr: 30 }]] },
  { g: 'גיטרה וכלים', n: 'גיטרה נקייה', d: 'מגבר נקי עם כורוס וקפיץ', fx: [['amp', { type: 0, dr: 30, lev: 2 }], ['chorus', { mix: 30 }], ['reverb', FX.reverb.pre['קפיץ גיטרה']]] },
  { g: 'גיטרה וכלים', n: 'סולו רוק', d: 'מגבר חם עם דיליי', fx: [['gate', { thr: -55 }], ['amp', { type: 2, dr: 60, mid: 3 }], ['delay', FX.delay.pre['גיטרה']], ['reverb', { mix: 15 }]] },
  { g: 'גיטרה וכלים', n: 'חלומי', d: 'צליל שמרחף באוויר', fx: [['chorus', { mix: 55 }], ['pong', { div: 1, fb: 55, mix: 32 }], ['reverb', { type: 3, dec: 5, mix: 40 }], ['wide']] },
  { g: 'גיטרה וכלים', n: 'בס יציב', d: 'בס אחיד עם משקל', fx: [['comp', { thr: -26, ratio: 5, att: 15 }], ['drive', { dr: 12, tone: 3000, mix: 35 }], ['sub', { amt: 3 }]] },
  { g: 'תופים', n: 'תופים עם פאנץ׳', d: 'מכות ברורות וחזקות', fx: [['trans', { att: 55, sus: -5 }], ['comp', FX.comp.pre['תופים']], ['eq', { g1: 3, g2: -4, g5: 3 }]] },
  { g: 'תופים', n: 'לואו-פיי', d: 'עמום, ישן ונעים', fx: [['crush', { bits: 11, down: 2.5, mix: 60 }], ['tape', { dr: 60 }], ['vinyl', { cr: 40, tone: 5000 }]] },
  { g: 'מאסטר', n: 'מאסטר מאוזן', d: 'גימור עדין לכל שיר', m: 1, fx: [['eq', { g1: 1, g2: -1, g4: .5, g5: 1.5 }], ['comp', { thr: -16, ratio: 2, att: 30, rel: 250 }], ['limit', { drive: 3, ceil: -1 }]] },
  { g: 'מאסטר', n: 'מאסטר חזק', d: 'למועדון, טראפ והאוס', m: 1, fx: [['sub', { amt: 2, har: 15 }], ['eq', { g1: 1.5, g2: -2, g4: 1, g5: 2.5 }], ['comp', { thr: -20, ratio: 3, att: 25, rel: 120 }], ['wide', { w: 115 }], ['limit', { drive: 7, ceil: -.8 }]] },
  { g: 'מאסטר', n: 'מאסטר חמים', d: 'רך ואנלוגי', m: 1, fx: [['tape', { dr: 35, tone: 14000 }], ['eq', { g1: 1.5, g2: 1, g5: -.5 }], ['limit', { drive: 3, ceil: -1 }]] },
];
