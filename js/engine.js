'use strict';
// מנוע: גרף שמע, תזמון, הקלטה, רינדור לקובץ ושמירה
const BUFS = new Map();                        // מזהה -> AudioBuffer
let P = null;                                  // הפרויקט הפתוח
const spb = () => 60 / P.bpm;
const clipLen = (t, c) => t.type === 'audio' ? c.dur / spb() : c.len;
const X = .003;                                // דהייה קצרה שמונעת קליקים
const LAT = { shaper: 0, comp: .006, ok: true };  // השהיות שנמדדות פעם אחת בהפעלה
function fxLat(f, sr) {
  if (!f.on || !FX[f.type]) return 0; const W = LAT.ok ? 1 : 0;
  switch (f.type) {
    case 'tune': case 'pitch': return W * 1202 / sr; case 'limit': return W ? Math.round(sr * .004) / sr : LAT.comp; case 'comp': return LAT.comp; case 'vib': return .008; case 'vinyl': return .02;
    case 'drive': case 'dist': case 'fuzz': case 'amp': case 'tape': case 'phone': return LAT.shaper / sr; default: return 0;
  }
}
const chainLat = (l, sr) => l.reduce((a, f) => a + fxLat(f, sr), 0);
const outLat = sr => fxLat({ type: 'limit', on: true }, sr);
function fxTail(f) {
  if (!f.on) return 0; const p = f.p, rep = t => p.fb > 0 ? Math.min(20, t * Math.log(.001) / Math.log(Math.min(.95, p.fb / 100))) : t;
  return f.type === 'reverb' ? p.dec * 1.1 + p.pre / 1000 : f.type === 'delay' ? rep(DIVS[p.div | 0][1] * spb()) : f.type === 'pong' ? 2 * rep(DIVS[p.div | 0][1] * spb()) : f.type === 'echo' ? rep(p.t / 1000) : 0;
}
async function calibrate(sr) {                 // כמה דגימות מעכב הדפדפן כל סוג עיבוד
  const run = async mk => { const c = new OfflineAudioContext(1, 4096, sr), s = c.createBufferSource(), b = new AudioBuffer({ length: 4096, sampleRate: sr }); b.getChannelData(0)[100] = .5; s.buffer = b; const n = mk(c); s.connect(n); n.connect(c.destination); s.start(); const d = (await c.startRendering()).getChannelData(0); let m = 0, at = 100; d.forEach((x, i) => { if (Math.abs(x) > m) { m = Math.abs(x); at = i; } }); return at - 100; };
  try { LAT.shaper = await run(c => shaper(c, new Float32Array([-1, 0, 1]))); LAT.comp = await run(c => { const d = c.createDynamicsCompressor(); d.threshold.value = 0; d.ratio.value = 1; return d; }) / sr; } catch (e) { console.warn(e); }
}
const songEnd = () => Math.max(0, ...P.tracks.flatMap(t => t.clips.map(c => c.start + clipLen(t, c))));
const autoVal = (t, b) => { const a = t.auto; if (!a?.length) return 1; if (b <= a[0].b) return a[0].v; for (let i = 1; i < a.length; i++)if (b < a[i].b) { const p = a[i - 1], q = a[i]; return p.v + (q.v - p.v) * (b - p.b) / (q.b - p.b); } return a[a.length - 1].v; };
const audible = t => !t.mute && (!P.tracks.some(x => x.solo) || t.solo);

class Strip {
  constructor(c, dest, env, meter) {
    this.c = c; this.env = env; this.inp = G(c); this.auto = G(c); this.vol = G(c); this.pan = c.createStereoPanner(); this.mute = G(c); this.sig = ''; this.fx = [];
    this.comp = c.createDelay(1); this.inp.connect(this.comp); chain(this.comp, this.auto, this.pan, this.vol, this.mute, dest); this._cp = 0;
    if (meter) { this.an = c.createAnalyser(); this.an.fftSize = 1024; this.mute.connect(this.an); this.buf = new Float32Array(1024); }
  }
  setChain(list) {
    const on = list.filter(f => f.on && FX[f.type]), sig = on.map(f => f.id).join();
    if (sig !== this.sig) {
      const old = this.fx; this.sig = sig; this.inp.disconnect(); old.forEach(o => { try { o.node.out.disconnect(); } catch (e) { } });
      this.fx = on.map(f => { const k = old.find(o => o.id === f.id); if (k) return k; const node = FX[f.type].make(this.c, this.env); node.upd({ ...f.p }); return { id: f.id, node, ps: JSON.stringify(f.p) }; });
      old.filter(o => !this.fx.includes(o)).forEach(killFx);
      let n = this.inp; this.fx.forEach(o => { n.connect(o.node.in); n = o.node.out; }); n.connect(this.comp);
    }
    on.forEach(f => { const o = this.fx.find(x => x.id === f.id), s = JSON.stringify(f.p); if (o.ps !== s) { o.ps = s; o.node.upd({ ...f.p }); } });
  }
  setComp(s) { if (Math.abs(s - this._cp) > 1e-6) { this._cp = s; this.comp.delayTime.value = Math.max(0, s); } }
  retempo(list) { list.forEach(f => this.fx.find(o => o.id === f.id)?.node.upd({ ...f.p })); }
  sync(t, b) { this.fx.forEach(o => o.node.sync && o.node.sync(t, b)); }
  peak() { if (!this.an) return 0; this.an.getFloatTimeDomainData(this.buf); let m = 0; for (const x of this.buf) { const a = Math.abs(x); if (a > m) m = a; } return m; }
  dispose() { this.fx.forEach(killFx); [this.inp, this.comp, this.auto, this.pan, this.vol, this.mute].forEach(n => n.disconnect()); }
}
const killFx = o => { const n = o.node; try { n.in.disconnect(); n.out.disconnect(); } catch (e) { } (n.osc || []).forEach(x => { try { x.stop(); x.disconnect(); } catch (e) { } }); (n.kill || []).forEach(x => { x.port.postMessage('kill'); x.disconnect(); }); n.stop && n.stop(); };

function eachNote(t, b0, b1, cb) {
  const out = [];
  for (const c of t.clips) {
    const end = c.start + c.len; if (end <= b0 || c.start >= b1 || !c.notes.length) continue;
    const base = c.start - (c.po || 0), lo = Math.max(b0, c.start), hi = Math.min(b1, end);
    for (let k = Math.max(0, Math.floor((lo - base) / c.pl)); base + k * c.pl < hi; k++) for (const n of c.notes) {
      if (n.s >= c.pl - 1e-6) continue; const a = base + k * c.pl + n.s;
      if (a >= lo - 1e-6 && a < hi - 1e-6) out.push([a, n, Math.min(n.l, end - a)]);
    }
  }
  out.sort((x, y) => x[0] - y[0]).forEach(x => cb(...x));
}
// תווים שהתחילו לפני הסמן ועדיין אמורים להישמע
function chase(t, b, cb) {
  for (const c of t.clips) {
    const end = c.start + c.len; if (c.start > b - 1e-6 || end < b + .05) continue; const base = c.start - (c.po || 0), k0 = Math.floor((b - base) / c.pl);
    for (const k of [k0 - 1, k0]) if (k >= 0) for (const n of c.notes) { if (n.s >= c.pl - 1e-6) continue; const a = base + k * c.pl + n.s, e = Math.min(a + n.l, end); if (a >= c.start - 1e-6 && a < b - 1e-6 && e > b + .05) cb(b, n, e - b); }
  }
}
const isJoin = (a, b) => a.buf === b.buf && Math.abs(a.start + a.dur / spb() - b.start) < 1e-4 && Math.abs(a.off + a.dur - b.off) < 1e-4 && (a.gain ?? 1) === (b.gain ?? 1) && !(a.fo > .004) && !(b.fi > .004);
function hitDrum(st, c, dest, kit, p, v, t) {      // היי-האט סגור קוטע את הפתוח, כמו בתופים אמיתיים
  const x = playDrum(c, dest, kit, p, v, t); if (x && kit !== 'darb' && (p === 3 || p === 4)) { if (st.oh && t > st.oh.t) st.oh.g.gain.setTargetAtTime(0, t, .012); st.oh = p === 4 ? { g: x._g, t } : null; } return x;
}
const swingOf = b => { const f = ((b * 4) % 2 + 2) % 2; return P.swing && Math.abs(f - 1) < .01 ? P.swing / 100 * .125 : 0; };
function startClip(c, dest, cl, when, into, t) {
  const buf = BUFS.get(cl.buf); if (!buf) return null; const jo = t?.clips.some(d => d !== cl && isJoin(cl, d)), D = cl.dur + (jo ? X : 0), left = D - into; if (left < .003) return null;
  const s = c.createBufferSource(), g = c.createGain(), fi = Math.max(X, cl.fi || 0), fo = jo ? X : Math.max(X, cl.fo || 0), v = cl.gain ?? 1, env = x => v * Math.min(1, x / fi, (D - x) / fo);
  s.buffer = buf; s.connect(g); g.connect(dest); g.gain.setValueAtTime(Math.max(0, env(into)), when);
  if (into < fi) g.gain.linearRampToValueAtTime(v, when + fi - into);
  const fs = D - fo; if (fs > into) g.gain.setValueAtTime(v, when + Math.max(fs - into, fi - into, 0)); g.gain.linearRampToValueAtTime(0, when + left);
  s.start(when, cl.off + into, left); return s;
}
async function loadWorklets(c) {               // Blob עובד מאתר, ו-data: עובד מקובץ מקומי
  if (!c.audioWorklet) return false; const u = URL.createObjectURL(new Blob([WORKLET_SRC], { type: 'text/javascript' })), d = 'data:text/javascript;charset=utf-8,' + encodeURIComponent(WORKLET_SRC);
  try { for (const x of location.protocol === 'file:' ? [d, u] : [u, d]) try { await c.audioWorklet.addModule(x); return true; } catch (e) { console.warn('worklet', e.message); } return false; } finally { URL.revokeObjectURL(u); }
}

const E = {
  ctx: null, strips: new Map(), playing: false, rec: null, pos0: 0, segs: [], live: new Map(), sources: new Set(), latency: 0, monitor: false, on: {},
  env: { get bpm() { return P.bpm; } },
  async init() {
    if (this.ready) return this.ready;
    return this.ready = (async () => {
      const c = this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
      this.worklets = LAT.ok = await loadWorklets(c); await calibrate(c.sampleRate);
      this.out = WK(c, 'limit', { drive: 0, ceil: -.3, rel: 80 });
      this.click = G(c, .5); this.clickD = c.createDelay(2); this.click.connect(this.clickD); this.clickD.connect(c.destination);
      this.master = new Strip(c, this.out, this.env, true);
      this.an = c.createAnalyser(); this.an.fftSize = 2048; this.an.smoothingTimeConstant = .75; this.out.connect(this.an); this.out.connect(c.destination);
      const sp = c.createChannelSplitter(2); this.out.connect(sp); this.lr = [0, 1].map(i => { const a = c.createAnalyser(); a.fftSize = 1024; sp.connect(a, i); return a; }); this.lrb = new Float32Array(1024);
      try { const w = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),30)']))); w.onmessage = () => this.tick(); w.onerror = () => { this.tm = this.tm || setInterval(() => this.tick(), 30); }; } catch (e) { setInterval(() => this.tick(), 30); }
      this.sync();
    })();
  },
  async wake() { await this.init(); if (this.ctx.state !== 'running') await Promise.race([this.ctx.resume(), new Promise(r => setTimeout(r, 800))]); },
  sync() {
    if (!this.master || !P) return;
    for (const [id, s] of this.strips) if (!P.tracks.some(t => t.id === id)) { s.dispose(); this.strips.delete(id); }
    for (const t of P.tracks) { let s = this.strips.get(t.id); if (!s) this.strips.set(t.id, s = new Strip(this.ctx, this.master.inp, this.env, true)); s.setChain(t.fx); this.mix(t); const au = !!t.auto?.length; if (s.hadAuto && !au) { s.auto.gain.cancelScheduledValues(0); setP(this.ctx, s.auto.gain, 1); } s.hadAuto = au; }
    this.master.setChain(P.master.fx); setP(this.ctx, this.master.vol.gain, P.master.vol);
    if (this._bpm !== P.bpm) { if (this._bpm) { P.tracks.forEach(t => this.strips.get(t.id).retempo(t.fx)); this.master.retempo(P.master.fx); if (this.playing && !this.rec) { const p = this.pos(this._bpm); this.halt(); this.play(p); } } this._bpm = P.bpm; }
    this.align();
  },
  path: 0,                                    // ההשהיה הכוללת של המוזיקה, כולל המאסטר
  align() {                                   // פיצוי השהיה: כל הערוצים יוצאים יחד, גם אם באחד יש אוטוטיון
    if (!this.master || !P) return; const sr = this.ctx.sampleRate, L = P.tracks.map(t => chainLat(t.fx, sr)), m = this.playing ? Math.max(0, ...L) : 0;
    P.tracks.forEach((t, i) => { const s = this.strips.get(t.id); if (!s) return; const live = this.rec?.track === t.id || this.monitor && this.monTo === s.inp; s.setComp(live ? 0 : Math.max(0, m - L[i])); });
    this.path = m + chainLat(P.master.fx, sr) + outLat(sr); if (Math.abs(this.clickD.delayTime.value - this.path) > 1e-5) this.clickD.delayTime.value = this.path;
  },
  mix(t) { const s = this.strips.get(t.id); if (!s) return; setP(this.ctx, s.vol.gain, t.vol); setP(this.ctx, s.pan.pan, t.pan); },
  mutes() { if (!this.master) return; P.tracks.forEach(t => { const s = this.strips.get(t.id); if (s) setP(this.ctx, s.mute.gain, audible(t) ? 1 : 0); }); },
  prewarm() {
    const c = this.ctx; for (const t of P.tracks) {
      const s = new Set(); t.clips.forEach(x => x.notes?.forEach(n => s.add(n.p)));
      if (t.type === 'drums') s.forEach(p => KITS[t.inst]?.p[p] && drumBuf(c.sampleRate, t.inst, p)); else if (t.type === 'synth' && INST[t.inst]?.gen) s.forEach(p => instBuf(c.sampleRate, INST[t.inst].gen, p));
    }
  },
  play(b = this.pos0, o = {}) {
    const c = this.ctx; if (this.playing) this.halt(); this.prewarm(); this.mutes();
    const lead = (o.countIn || 0) * spb(), t0 = c.currentTime + .08 + lead;
    for (let i = 0; i < (o.countIn || 0); i++)this.tock(t0 - lead + i * spb(), i % 4 === 0);
    Object.assign(this, { playing: true, nb: b, nt: t0, t0, b0: b, fresh: true, segs: [{ t: t0, b }] }); this.align();
    this.strips.forEach(s => s.sync(t0, b)); this.master.sync(t0, b); this.tick(); this.on.state?.();
  },
  halt() {
    if (!this.playing) return; this.pos0 = Math.max(0, this.pos()); this.playing = false; const now = this.ctx.currentTime;
    this.sources.forEach(s => { try { s.stop ? s.stop(now) : s(now, true); } catch (e) { } }); this.sources.clear();
    this.strips.forEach(s => { s.oh = null; s.auto.gain.cancelScheduledValues(0); setP(this.ctx, s.auto.gain, 1); }); this.align();
  },
  async stop() { if (this.rec?.fin) return true; if (this.rec) await this.finishRec(); const was = this.playing; this.halt(); this.on.state?.(); return was; },
  pos(bpm) {
    if (!this.playing) return this.pos0; const t = this.ctx.currentTime - (this.ctx.outputLatency || 0) - this.path; let s = this.segs[0];
    for (const x of this.segs) if (x.t <= t) s = x; return s.b + Math.max(0, t - s.t) * (bpm || P.bpm) / 60;
  },
  seek(b) { b = Math.max(0, b); if (this.rec) return; if (this.playing) { this.halt(); this.pos0 = b; this.play(b); } else this.pos0 = b; },
  tock(t, hi) { const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.frequency.value = hi ? 1600 : 1050; g.gain.setValueAtTime(.5, t); g.gain.exponentialRampToValueAtTime(.001, t + .06); o.connect(g); g.connect(this.click); o.start(t); o.stop(t + .07); },
  tick() {
    if (!this.playing) return; const c = this.ctx, now = c.currentTime, ahead = document.hidden ? 1.4 : .18;
    if (this.nt < now - .05) { this.nb += (now - this.nt) / spb(); this.nt = now; this.segs.push({ t: now, b: this.nb }); }
    const Lp = P.loop, lp = Lp.on && !this.rec && Lp.end > Lp.start && this.b0 < Lp.end - .01;
    while (this.nt < now + ahead) {
      let e = Math.floor(this.nb * 4 + 1e-6) / 4 + .25, wrap = false; if (lp && this.nb < Lp.end && e >= Lp.end - 1e-6) { e = Lp.end; wrap = true; }
      this.seg(this.nb, e, this.nt); this.nt += (e - this.nb) * spb(); this.nb = e; this.fresh = false;
      if (wrap) { this.sources.forEach(s => { if (s._g) return; try { if (s.stop) s.stop(this.nt); else if (s._end > this.nt) s(this.nt, true); } catch (x) { } }); this.nb = Lp.start; this.fresh = true; this.segs.push({ t: this.nt, b: this.nb }); this.strips.forEach(s => s.sync(this.nt, this.nb)); }
    }
    while (this.segs.length > 2 && this.segs[1].t < now - 1) this.segs.shift();
    if ((!lp || this.nb >= Lp.end) && !this.rec) { const end = songEnd(); if (this.b0 < end && this.pos() > end + 2) { this.halt(); this.pos0 = 0; this.on.state?.(); } }
  },
  track(s) { this.sources.add(s); if (s.stop) s.onended = () => this.sources.delete(s); else setTimeout(() => this.sources.delete(s), Math.max(1000, ((s._end || 0) - this.ctx.currentTime + 3) * 1000)); },
  seg(b0, b1, t0) {
    const c = this.ctx, k = spb();
    if (P.click || this.rec) { const b = Math.ceil(b0 - 1e-6); if (b < b1 - 1e-6 && P.click) this.tock(t0 + (b - b0) * k, b % 4 === 0); }
    for (const t of P.tracks) {
      const s = this.strips.get(t.id); if (!s) continue; const at = b => t0 + (b - b0 + swingOf(b)) * k;
      if (t.auto?.length) { if (this.fresh) s.auto.gain.setValueAtTime(autoVal(t, b0), t0); s.auto.gain.linearRampToValueAtTime(autoVal(t, b1), t0 + (b1 - b0) * k); }
      if (t.type === 'audio') { if (this.rec?.track === t.id) continue; for (const cl of t.clips) { const e = cl.start + cl.dur / k; if (cl.start >= b0 - 1e-6 && cl.start < b1 - 1e-6 || this.fresh && cl.start < b0 && e > b0) { const into = Math.max(0, (b0 - cl.start) * k), n = startClip(c, s.inp, cl, t0 + Math.max(0, cl.start - b0) * k, into, t); if (n) this.track(n); } } }
      else if (t.type === 'drums') eachNote(t, b0, b1, (a, n) => { const x = hitDrum(s, c, s.inp, t.inst, n.p, n.v, at(a)); if (x) this.track(x); });
      else { const go = (a, n, l) => { const w = at(a), q = playNote(c, s.inp, t.inst, n.p, n.v, w, l * k); q._end = w + l * k; this.track(q); }; if (this.fresh) chase(t, b0, go); eachNote(t, b0, b1, go); }
    }
  },
  // אחרי עריכת קטעי שמע בזמן נגינה
  resync() { if (this.playing && !this.rec) { const p = this.pos(); this.halt(); this.play(p); } },

  /* ----- נגינה חיה ----- */
  want: new Map(),
  async noteOn(t, p, v = .8) {
    const tk = {}; this.want.set(p, tk); if (!this.ctx || this.ctx.state !== 'running') await this.wake(); const s = this.strips.get(t.id); if (!s) return; this.mutes();
    if (t.type === 'drums') hitDrum(s, this.ctx, s.inp, t.inst, p, v, this.ctx.currentTime);
    else if (this.want.get(p) !== tk) { playNote(this.ctx, s.inp, t.inst, p, v, this.ctx.currentTime, .2); return; }
    else { this.live.get(p)?.(this.ctx.currentTime); this.live.set(p, playNote(this.ctx, s.inp, t.inst, p, v, this.ctx.currentTime, null)); }
    if (this.rec?.midi && this.rec.track === t.id && this.playing) { const n = { p, s: Math.max(0, this.pos() - this.rec.start), l: .25, v, open: true }; if (this.pos() >= this.rec.start - .12) this.rec.notes.push(n); }
  },
  noteOff(p) { this.want.delete(p); this.live.get(p)?.(this.ctx.currentTime); this.live.delete(p); if (this.rec?.midi) { const n = this.rec.notes.findLast(x => x.p === p && x.open); if (n) { n.open = false; n.l = Math.max(.1, this.pos() - this.rec.start - n.s); } } },
  preview(t, p, d = .35) { const s = this.strips.get(t.id); if (!s || !this.ctx) return; this.mutes(); t.type === 'drums' ? playDrum(this.ctx, s.inp, t.inst, p, .8, this.ctx.currentTime) : playNote(this.ctx, s.inp, t.inst, p, .75, this.ctx.currentTime, d); },
  async audition(l) {                         // האזנה למקטע מהספרייה
    await this.wake(); this.stopAudition(); const c = this.ctx, g = G(c, .7), k = spb(); g.connect(this.master.inp); const t0 = c.currentTime + .06, srcs = [], len = Math.min(l.pl, 8);
    loopNotes(P, l).filter(n => n.s < len).forEach(n => { const at = t0 + n.s * k; srcs.push(l.t === 'drums' ? playDrum(c, g, l.kit, n.p, n.v, at) : playNote(c, g, l.inst, n.p, n.v, at, n.l * k)); });
    const tm = setTimeout(() => this.stopAudition(), len * k * 1000 + 300); this.aud = { g, tm, i: l.i }; this.on.aud?.();
  },
  stopAudition() { if (!this.aud) return; const { g, tm } = this.aud; clearTimeout(tm); g.gain.setTargetAtTime(0, this.ctx.currentTime, .03); setTimeout(() => g.disconnect(), 250); this.aud = null; this.on.aud?.(); },

  /* ----- הקלטה ----- */
  micOK: () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia),
  idleMic() { clearTimeout(this.micT); this.micT = setTimeout(() => { if (!this.rec && !this.starting && !this.monitor && !onClosePop) this.closeMic(); }, 20000); },
  async mic(dev) {
    clearTimeout(this.micT); if (this.stream && this.stream.active && this.dev === dev) return this.stream; this.closeMic();
    const ask = d => navigator.mediaDevices.getUserMedia({ audio: { deviceId: d ? { exact: d } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    try { this.stream = await ask(dev); } catch (e) { if (!dev || e.name === 'NotAllowedError') throw e; this.stream = await ask(); }   // המיקרופון השמור נותק
    this.stream.getAudioTracks().forEach(x => x.addEventListener('ended', () => { if (this.rec && !this.rec.midi) { this.stop(); this.on.lost?.(); } }));
    this.dev = dev; this.micSrc = this.ctx.createMediaStreamSource(this.stream); this.micGain = G(this.ctx, this.inGain ?? 1); this.micSrc.connect(this.micGain);
    this.micAn = this.ctx.createAnalyser(); this.micAn.fftSize = 4096; this.micGain.connect(this.micAn); return this.stream;
  },
  closeMic() { this.stream?.getTracks().forEach(t => t.stop()); try { this.micGain?.disconnect(); this.micSrc?.disconnect(); } catch (e) { } this.stream = this.micAn = this.micGain = this.monTo = null; },
  setMonitor(t) { this._setMon(t); this.align(); },
  _setMon(t) { if (t && t.type !== 'audio') t = null; if (!this.micGain) return; try { this.monTo && this.micGain.disconnect(this.monTo); } catch (e) { } this.monTo = null; if (this.monitor && t) { this.monTo = this.strips.get(t.id)?.inp; this.monTo && this.micGain.connect(this.monTo); } },
  async record(t, dev) { if (this.starting || this.rec) return; this.starting = true; try { await this._record(t, dev); } finally { this.starting = false; } },
  async _record(t, dev) {
    await this.wake(); if (this.playing) this.halt(); const start = this.pos0, ci = P.countIn ? 4 : 0;
    if (t.type === 'audio') {
      await this.mic(dev); this.setMonitor(t); const sr = this.ctx.sampleRate, r = { id: uid(), pid: P.id, name: t.name, track: t.id, start, sr, chunks: [], peaks: [], seq: 0, sent: 0 };
      const push = d => { r.chunks.push(d); for (let i = 0; i < d.l.length; i += 256) { let m = 0; for (let j = i, e = Math.min(d.l.length, i + 256); j < e; j++) { const a = Math.abs(d.l[j]); if (a > m) m = a; } r.peaks.push(m); } if ((r.chunks.length - r.sent) * d.l.length > sr * 3) this.spill(r); };
      DB.save(P).catch(() => { });
      if (this.worklets) { r.node = new AudioWorkletNode(this.ctx, 'rec', { numberOfOutputs: 1 }); r.node.port.onmessage = e => push(e.data); }
      else { r.node = this.ctx.createScriptProcessor(2048, 2, 1); r.node.onaudioprocess = e => push({ t: e.playbackTime - 2048 / this.ctx.sampleRate, l: e.inputBuffer.getChannelData(0).slice(), r: null }); }
      this.micGain.connect(r.node); r.mute = G(this.ctx, 0); r.node.connect(r.mute); r.mute.connect(this.ctx.destination); this.rec = r;
    } else this.rec = { track: t.id, start, midi: true, notes: [] };
    this.play(start, { countIn: ci });
  },
  recZero() { return this.t0 + this.path + (this.ctx.baseLatency || 0) + (this.ctx.outputLatency || 0) + .012 + this.latency / 1000; },
  // כל כמה שניות ההקלטה נכתבת לדיסק, כדי שלא תאבד אם הדפדפן נסגר
  spill(r) { const d = r.chunks.slice(r.sent); if (!d.length) return; r.sent = r.chunks.length; const { id, pid, name, track, start, sr } = r; DB.op('rec', 'readwrite', s => s.put({ id, pid, name, track, start, sr, zero: this.recZero(), at: Date.now(), d }, id + '_' + String(r.seq++).padStart(6, '0'))).catch(e => console.warn('spill', e)); },
  doneRecs: [],
  async finishRec() {
    const r = this.rec; if (!r || r.fin) return; r.fin = true; const endB = this.pos(); if (!r.midi) await new Promise(q => setTimeout(q, 120)); this.rec = null; let t = P.tracks.find(x => x.id === r.track);
    if (r.midi) {
      if (!t || !r.notes.length) return; const last = Math.max(...r.notes.map(n => n.s)), over = t.clips.find(c => c.start <= r.start + 1e-4 && c.start + c.len > r.start + last + .01);
      if (over) {                               // הקלטה מעל קטע קיים מצטרפת אליו, כדי שאפשר יהיה לבנות מקצב בשכבות
        const all = []; eachNote({ clips: [over] }, over.start, over.start + over.len, (a, n, l) => all.push({ ...n, s: a - over.start, l })); const o = r.start - over.start;
        over.notes = all.concat(r.notes.map(({ p, s, l, v }) => ({ p, s: Math.round((o + s) * 48) / 48, l, v }))); over.pl = over.len; over.po = 0; this.on.rec?.(t, over); return;
      }
      const len = Math.max(4, Math.ceil((endB - r.start) / 4 - .02) * 4, Math.ceil((Math.max(...r.notes.map(n => n.s)) + .05) / 4) * 4);
      const c = { id: uid(), start: r.start, len, pl: len, po: 0, name: 'נגינה', notes: r.notes.map(({ p, s, l, v }) => ({ p, s: Math.round(s * 48) / 48, l, v })) }; t.clips.push(c); carve(t, c); this.on.rec?.(t, c); return;
    }
    r.node.port ? r.node.port.postMessage(0) : (r.node.onaudioprocess = null); try { this.micGain.disconnect(r.node); r.node.disconnect(); r.mute.disconnect(); } catch (e) { }
    this.idleMic(); const b = joinChunks(r.chunks, this.recZero(), r.sr); if (!b) { DB.clearRecs([r.id]).catch(() => { }); return; }
    if (!t) { t = newTrack('audio', P.tracks.length, { name: r.name || 'הקלטה' }); P.tracks.push(t); }      // הערוץ נמחק בינתיים, ההקלטה לא הולכת לאיבוד
    const c = recClip(t, b, r.start); t.clips.push(c); carve(t, c); this.doneRecs.push(r.id); this.on.rec?.(t, c);
  },

  /* ----- רינדור לקובץ ----- */
  async render({ only, raw, from = 0, to, tail, sr = 44100 } = {}) {
    to = to ?? songEnd(); if (to <= from) return null; const k = spb(), use = P.tracks.filter(t => only ? t.id === only : audible(t)), L = new Map(P.tracks.map(t => [t.id, chainLat(t.fx, sr)])), mL = Math.max(0, ...L.values()), lat = Math.round((mL + (raw ? 0 : chainLat(P.master.fx, sr) + outLat(sr))) * sr);
    const exact = tail === 0, ft = l => l.reduce((a, f) => a + fxTail(f), 0); tail = tail ?? Math.min(30, 2.5 + Math.max(0, ...use.map(t => ft(t.fx))) + (raw ? 0 : ft(P.master.fx))); const body = Math.round((to - from) * k * sr), c = new OfflineAudioContext(2, body + Math.ceil(tail * sr) + lat, sr); await loadWorklets(c);
    const lim = WK(c, 'limit', { drive: 0, ceil: -.3, rel: 80 }); lim.connect(c.destination); const M = new Strip(c, raw ? c.destination : lim, this.env); if (!raw) M.setChain(P.master.fx); M.vol.gain.value = raw ? 1 : P.master.vol; M.sync(0, from);
    for (const t of use) {
      const s = new Strip(c, M.inp, this.env); s.setChain(t.fx); s.setComp(mL - L.get(t.id)); s.vol.gain.value = t.vol; s.pan.pan.value = t.pan; s.sync(0, from); const at = b => (b - from + swingOf(b)) * k;
      if (t.auto?.length) { s.auto.gain.setValueAtTime(autoVal(t, from), 0); t.auto.forEach(a => a.b > from && s.auto.gain.linearRampToValueAtTime(a.v, (a.b - from) * k)); }
      if (t.type === 'audio') t.clips.forEach(cl => { const e = cl.start + cl.dur / k; if (e > from && cl.start < to) startClip(c, s.inp, cl, Math.max(0, cl.start - from) * k, Math.max(0, (from - cl.start) * k), t); });
      else { const go = (a, n, l) => t.type === 'drums' ? hitDrum(s, c, s.inp, t.inst, n.p, n.v, at(a)) : playNote(c, s.inp, t.inst, n.p, n.v, at(a), l * k); if (from > 0 && t.type === 'synth') chase(t, from, go); eachNote(t, from, to, go); }
    }
    const b = await c.startRendering(), d = [0, 1].map(i => b.getChannelData(i)); let end = b.length; if (exact) end = lat + body; else while (end > lat + body && Math.abs(d[0][end - 1]) < 5e-5 && Math.abs(d[1][end - 1]) < 5e-5) end--;
    const o = new AudioBuffer({ numberOfChannels: 2, length: Math.max(1, end - lat), sampleRate: sr }); d.forEach((x, i) => o.copyToChannel(x.subarray(lat, end), i)); return o;
  },
};

function joinChunks(ch, zero, sr) {
  if (!ch.length) return null; const N = ch.reduce((a, c) => a + c.l.length, 0), from = Math.max(0, Math.round((zero - ch[0].t) * sr)), n = N - from; if (n < sr * .1) return null;
  const st = ch.some(c => c.r), b = new AudioBuffer({ numberOfChannels: st ? 2 : 1, length: n, sampleRate: sr }); let o = -from;
  for (const c of ch) { const cut = Math.max(0, -o); if (cut < c.l.length) { b.copyToChannel(c.l.subarray(cut), 0, o + cut); if (st) b.copyToChannel((c.r || c.l).subarray(cut), 1, o + cut); } o += c.l.length; }
  return b;
}
const recClip = (t, b, start) => { const id = uid(); BUFS.set(id, b); return { id: uid(), start, buf: id, off: 0, dur: b.duration, gain: 1, fi: .005, fo: .02, name: 'הקלטה ' + (t.clips.length + 1) }; };
// קטע חדש מחליף את מה שמתחתיו, כמו באבלטון. מה שנשאר בחוץ נשמר
function carve(t, c) {
  const k = spb(), A = t.type === 'audio', s = c.start, e = s + clipLen(t, c), out = [];
  const head = (d, len) => { if (A) { d.dur = len * k; d.fo = Math.min(d.fo || 0, d.dur); } else d.len = len; return d; }, tail = (d, at) => { const x = at - d.start; if (A) { d.off += x * k; d.dur -= x * k; d.fi = Math.min(d.fi || 0, d.dur); } else { d.po = (d.po || 0) + x; d.len -= x; } d.start = at; return d; };
  for (const d of t.clips) {
    if (d === c) { out.push(d); continue; } const a = d.start, z = a + clipLen(t, d); if (z <= s + 1e-4 || a >= e - 1e-4) { out.push(d); continue; }
    if (z > e + .01) out.push(tail({ ...d, id: a < s - .01 ? uid() : d.id, notes: d.notes && d.notes.map(n => ({ ...n })) }, e)); if (a < s - .01) out.push(head(d, s - a));
  }
  t.clips = out;
}
// מותח את ההקלטות לקצב חדש. תמיד מהמקור, כדי שהאיכות לא תרד משינוי לשינוי
function warpAudio(oldB, newB) {
  const done = new Map(); for (const t of P.tracks) if (t.type === 'audio') for (const c of t.clips) {
    const src = c.src && BUFS.has(c.src.buf) ? c.src : { buf: c.buf, bpm: oldB }, b = BUFS.get(src.buf); if (!b) continue; const k = src.bpm / newB, key = src.buf + '|' + src.bpm; let id = done.get(key);
    if (!id) { if (Math.abs(k - 1) < .005) id = src.buf; else { const d = EDIT.stretch([...Array(b.numberOfChannels)].map((_, i) => b.getChannelData(i)), k, b.sampleRate), n = new AudioBuffer({ numberOfChannels: d.length, length: d[0].length, sampleRate: b.sampleRate }); d.forEach((x, i) => n.copyToChannel(x, i)); id = uid(); BUFS.set(id, n); } done.set(key, id); }
    const r = oldB / newB, D = BUFS.get(id).duration; c.off *= r; c.dur = Math.max(.003, Math.min(c.dur * r, D - c.off)); c.fi = (c.fi || 0) * r; c.fo = (c.fo || 0) * r; c.buf = id; c.src = src;
  }
}

/* ---------- קבצים ---------- */
function toWav(b, bits = 16) {
  const ch = b.numberOfChannels, n = b.length, by = bits / 8, v = new DataView(new ArrayBuffer(44 + n * ch * by)), W = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0))), d = [...Array(ch)].map((_, i) => b.getChannelData(i));
  W(0, 'RIFF'); v.setUint32(4, 36 + n * ch * by, true); W(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true); v.setUint32(24, b.sampleRate, true); v.setUint32(28, b.sampleRate * ch * by, true); v.setUint16(32, ch * by, true); v.setUint16(34, bits, true); W(36, 'data'); v.setUint32(40, n * ch * by, true);
  let o = 44; for (let i = 0; i < n; i++)for (let c = 0; c < ch; c++) { const x = Math.max(-1, Math.min(1, d[c][i])); if (bits === 16) { v.setInt16(o, x === 0 ? 0 : Math.max(-32768, Math.min(32767, Math.round(x * 32766 + Math.random() - Math.random()))), true); } else { const y = Math.round(x * 8388607); v.setUint8(o, y & 255); v.setUint8(o + 1, y >> 8 & 255); v.setUint8(o + 2, y >> 16 & 255); } o += by; }
  return new Blob([v.buffer], { type: 'audio/wav' });
}
async function toMp3(b, kbps, onp) {
  const e = new lamejs.Mp3Encoder(2, b.sampleRate, kbps), out = [], N = 1152, L = b.getChannelData(0), R = b.getChannelData(b.numberOfChannels > 1 ? 1 : 0);
  const i16 = (d, i) => { const n = Math.min(N, d.length - i), o = new Int16Array(n); for (let k = 0; k < n; k++) o[k] = Math.round(Math.max(-1, Math.min(1, d[i + k])) * 32767); return o; };
  let t = performance.now(); for (let i = 0; i < L.length; i += N) { const c = e.encodeBuffer(i16(L, i), i16(R, i)); if (c.length) out.push(c); if (performance.now() - t > 60) { onp?.(i / L.length); await new Promise(r => setTimeout(r)); t = performance.now(); } }
  const c = e.flush(); if (c.length) out.push(c); return new Blob(out, { type: 'audio/mpeg' });
}
function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
const usedBufs = p => [...new Set(p.tracks.flatMap(t => t.clips.flatMap(c => [c.buf, c.src?.buf]).filter(Boolean)))];
// בונה פרויקט נקי מנתונים לא מוכרים. קובץ שהגיע מבחוץ לא יכול להכניס קוד או ערכים שבורים
function cleanProject(q) {
  const N = (x, a, b, d) => { x = +x; return Number.isFinite(x) ? Math.min(b, Math.max(a, x)) : d; }, I = (x, a, b, d) => Math.round(N(x, a, b, d)), T = (x, d) => typeof x === 'string' ? x.slice(0, 120) : d, id = x => typeof x === 'string' && /^[a-z0-9_]{1,40}$/i.test(x) ? x : uid(), arr = x => Array.isArray(x) ? x : [], own = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
  if (!q || typeof q !== 'object') throw Error('bad project'); const E9 = 1e5, seen = new Set(), one = x => { let i = id(x); if (seen.has(i)) i = uid(); seen.add(i); return i; };
  const fx = l => arr(l).filter(f => f && own(FX, f.type)).slice(0, 40).map(f => ({ id: one(f.id), type: f.type, on: f.on !== false, p: Object.fromEntries(FX[f.type].p.map(d => [d.k, d.opts ? I(f.p?.[d.k], d.min, d.max, d.def) : N(f.p?.[d.k], d.min, d.max, d.def)])) }));
  const tracks = arr(q.tracks).filter(t => t && ['audio', 'drums', 'synth'].includes(t.type)).slice(0, 200).map((t, i) => {
    const A = t.type === 'audio', D = t.type === 'drums'; return {
      id: one(t.id), type: t.type, name: T(t.name, 'ערוץ'), color: /^#[0-9a-f]{6}$/i.test(t.color) ? t.color : COLORS[i % COLORS.length], vol: N(t.vol, 0, 1.25, .8), pan: N(t.pan, -1, 1, 0), mute: t.mute === true, solo: t.solo === true, showAuto: t.showAuto === true, inst: D ? (own(KITS, t.inst) ? t.inst : 'pop') : own(INST, t.inst) ? t.inst : 'piano',
      fx: fx(t.fx), auto: arr(t.auto).map(a => ({ b: N(a?.b, 0, E9, 0), v: N(a?.v, 0, 1.2, 1) })).sort((a, b) => a.b - b.b),
      clips: arr(t.clips).filter(Boolean).map(c => {
        const o = { id: one(c.id), start: N(c.start, 0, E9, 0), name: T(c.name, '') }; if (A) { const s = c.src && typeof c.src === 'object' ? { src: { buf: id(c.src.buf), bpm: N(c.src.bpm, 40, 240, 100) } } : {}; return { ...o, buf: id(c.buf), off: N(c.off, 0, E9, 0), dur: N(c.dur, .003, E9, 1), gain: N(c.gain, 0, 4, 1), fi: N(c.fi, 0, E9, 0), fo: N(c.fo, 0, E9, 0), ...s }; }
        const pl = N(c.pl, .25, 1024, 4); return { ...o, len: N(c.len, .05, E9, pl), pl, po: N(c.po, 0, E9, 0), notes: arr(c.notes).filter(Boolean).slice(0, 20000).map(n => ({ p: I(n.p, 0, D ? 9 : 127, 0), s: N(n.s, 0, 1024, 0), l: N(n.l, .02, 1024, .25), v: N(n.v, .05, 1, .8) })) };
      })
    };
  });
  const ls = N(q.loop?.start, 0, E9, 0); return { id: id(q.id), name: T(q.name, 'שיר'), bpm: I(q.bpm, 40, 240, 100), key: I(q.key, 0, 11, 0), scale: I(q.scale, 0, SCALES.length - 1, 0), swing: N(q.swing, 0, 100, 0), click: q.click === true, countIn: q.countIn !== false, loop: { on: q.loop?.on === true, start: ls, end: Math.max(ls + 1, N(q.loop?.end, 1, E9, 16)) }, master: { vol: N(q.master?.vol, 0, 1.25, .85), fx: fx(q.master?.fx) }, tracks };
}
function packProject() {
  const ids = usedBufs(P).filter(i => BUFS.has(i)), meta = ids.map(i => { const b = BUFS.get(i); return { i, ch: b.numberOfChannels, n: b.length, sr: b.sampleRate }; }), j = new TextEncoder().encode(JSON.stringify({ v: 1, p: P, meta })), h = new DataView(new ArrayBuffer(8));
  h.setUint32(0, 0x4f4c504e); h.setUint32(4, j.length, true); return new Blob([h.buffer, j, ...ids.flatMap(i => { const b = BUFS.get(i); return [...Array(b.numberOfChannels)].map((_, c) => b.getChannelData(c)); })]);
}
async function unpackProject(file) {
  const a = await file.arrayBuffer(), h = new DataView(a); if (a.byteLength < 8 || h.getUint32(0) !== 0x4f4c504e) throw Error('bad'); const n = h.getUint32(4, true), { p, meta } = JSON.parse(new TextDecoder().decode(new Uint8Array(a, 8, n))), ren = new Map(); let o = 8 + n;
  for (const m of meta) { const nid = uid(); ren.set(m.i, nid); const b = new AudioBuffer({ numberOfChannels: m.ch, length: m.n, sampleRate: m.sr }); for (let c = 0; c < m.ch; c++) { b.copyToChannel(new Float32Array(a.slice(o, o + m.n * 4)), c); o += m.n * 4; } BUFS.set(nid, b); }
  for (const t of p.tracks) for (const c of t.clips || []) { if (c.buf) c.buf = ren.get(c.buf) || uid(); if (c.src) { if (ren.has(c.src.buf)) c.src.buf = ren.get(c.src.buf); else delete c.src; } }   // מזהים חדשים, כדי לא לדרוס שמע של פרויקט אחר
  return cleanProject(p);
}
// נעילה: פרויקט פתוח לעריכה רק בלשונית אחת
const Lock = {
  id: null, rel: null, L: () => navigator.locks,
  async take(id) {
    if (this.id === id || !this.L()) return true;
    return new Promise(ok => { try { this.L().request('olpan-' + id, { ifAvailable: true }, l => { if (!l) { ok(false); return; } const old = this.rel; return new Promise(r => { this.rel = r; this.id = id; old?.(); ok(true); }); }).catch(() => ok(true)); } catch (e) { ok(true); } });
  },
  hello() { try { this.L()?.request('olpan-app', { mode: 'shared' }, () => new Promise(() => { })).catch(() => { }); } catch (e) { } },
  async held() { return (await this.L().query()).held.map(x => x.name); },
};
const DB = {
  open() { return this.d || (this.d = new Promise((ok, no) => { const r = indexedDB.open('olpan', 2); r.onupgradeneeded = () => { const d = r.result; for (const n of ['proj', 'buf', 'rec']) if (!d.objectStoreNames.contains(n)) d.createObjectStore(n); }; r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); this.d = null; }; ok(r.result); }; r.onerror = () => { this.d = null; no(r.error); }; r.onblocked = () => { this.d = null; no(Error('blocked')); }; })); },
  async op(st, mode, f) { const d = await this.open(); return new Promise((ok, no) => { const t = d.transaction(st, mode), r = f(t.objectStore(st)); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); }); },
  saved: new Set(),
  async save(p) {
    const json = JSON.stringify(p); for (const i of usedBufs(p)) if (!this.saved.has(i) && BUFS.has(i)) { const b = BUFS.get(i); await this.op('buf', 'readwrite', s => s.put({ sr: b.sampleRate, d: [...Array(b.numberOfChannels)].map((_, c) => b.getChannelData(c).slice()) }, i)); this.saved.add(i); }
    await this.op('proj', 'readwrite', s => s.put({ at: Date.now(), json }, p.id));
  },
  async list() { const v = await this.op('proj', 'readonly', s => s.getAll()); return (v || []).flatMap(x => { try { return [{ at: x.at, p: cleanProject(JSON.parse(x.json)) }]; } catch (e) { console.warn('פרויקט פגום', e); return []; } }).sort((a, b) => b.at - a.at); },
  async clearRecs(done) { if (!done.length) return; const keys = await this.op('rec', 'readonly', s => s.getAllKeys()); for (const k of keys) if (done.some(d => k.startsWith(d + '_'))) await this.op('rec', 'readwrite', s => s.delete(k)); },
  // הקלטות שנקטעו באמצע (קריסה, סוללה): מחזיר אותן לפרויקט שלהן
  async recover() {
    const keys = await this.op('rec', 'readonly', s => s.getAllKeys()); if (!keys?.length) return 0; let held = null; try { held = await Lock.held(); } catch (e) { } const groups = new Map(); for (const k of keys) { const g = k.slice(0, k.lastIndexOf('_')); groups.set(g, [...(groups.get(g) || []), k]); }
    let n = 0; for (const ks of groups.values()) {
      const parts = []; for (const k of ks.sort()) parts.push(await this.op('rec', 'readonly', s => s.get(k))); const m = parts[0]; if (held ? held.includes('olpan-' + m.pid) : Date.now() - parts[parts.length - 1].at < 15000) continue;      // אולי עדיין מוקלט בלשונית אחרת
      const row = await this.op('proj', 'readonly', s => s.get(m.pid)), b = joinChunks(parts.flatMap(x => x.d), m.zero, m.sr);
      if (row && b) { const p = cleanProject(JSON.parse(row.json)); let t = p.tracks.find(t => t.id === m.track && t.type === 'audio'); if (!t) p.tracks.push(t = newTrack('audio', p.tracks.length, { name: m.name })); const c = recClip(t, b, m.start); c.name = 'הקלטה ששוחזרה'; t.clips.push(c); await this.save(p); n++; }
      for (const k of ks) await this.op('rec', 'readwrite', s => s.delete(k));
    } return n;
  },
  // מוחק מהדיסק הקלטות שאף פרויקט לא משתמש בהן. רץ רק כשאין לשונית נוספת פתוחה
  async gc() {
    try { if ((await Lock.held()).filter(n => n === 'olpan-app').length > 1) return; } catch (e) { return; }
    const keep = new Set(P ? usedBufs(P) : []), scan = j => { for (const m of j.matchAll(/"buf":"([^"]+)"/g)) keep.add(m[1]); }; (await this.op('proj', 'readonly', s => s.getAll())).forEach(x => scan(x.json)); H.u.concat(H.r).forEach(scan);
    for (const k of await this.op('buf', 'readonly', s => s.getAllKeys())) if (!keep.has(k)) { await this.op('buf', 'readwrite', s => s.delete(k)); this.saved.delete(k); }
  },
  async load(p) { for (const i of usedBufs(p)) if (!BUFS.has(i)) { const r = await this.op('buf', 'readonly', s => s.get(i)); if (r) { const b = new AudioBuffer({ numberOfChannels: r.d.length, length: r.d[0].length, sampleRate: r.sr }); r.d.forEach((x, c) => b.copyToChannel(x, c)); BUFS.set(i, b); this.saved.add(i); } } return p; },
  async del(id) {
    await this.op('proj', 'readwrite', s => s.delete(id)); await this.gc();
  },
};

/* ---------- עיבודי שמע על קטע ---------- */
function fft(re, im, inv) {
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1)j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]];[im[i], im[j]] = [im[j], im[i]]; } }
  for (let l = 2; l <= n; l <<= 1) { const a = 2 * Math.PI / l * (inv ? 1 : -1), wr = Math.cos(a), wi = Math.sin(a), h = l >> 1; for (let i = 0; i < n; i += l) { let cr = 1, ci = 0; for (let k = 0; k < h; k++) { const u = i + k, v = u + h, xr = re[v] * cr - im[v] * ci, xi = re[v] * ci + im[v] * cr; re[v] = re[u] - xr; im[v] = im[u] - xi; re[u] += xr; im[u] += xi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } }
  if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
const EDIT = {
  reverse: d => d.map(x => x.slice().reverse()),
  normalize: d => { let m = 0; d.forEach(x => { for (const v of x) m = Math.max(m, Math.abs(v)); }); return m < 1e-5 ? d : d.map(x => x.map(v => v * .95 / m)); },
  silence: d => d.map(x => new Float32Array(x.length)),
  fadeIn: d => d.map(x => x.map((v, i) => v * i / x.length)),
  fadeOut: d => d.map(x => x.map((v, i) => v * (1 - i / x.length))),
  gain: (d, k) => d.map(x => x.map(v => v * k)),
  // ניקוי רעש ספקטרלי: לומד את הרעש מהרגעים השקטים ומנחית אותו
  denoise(d, amt = 1) {
    const N = 2048, H = 512, w = new Float32Array(N).map((_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / N));
    return d.map(src => {
      const x = new Float32Array(src.length + 2 * N); x.set(src, N); const F = Math.floor((x.length - N) / H), mag = [], en = [], B = N / 2 + 1; if (F < 8) return src;
      for (let f = 0; f < F; f++) { const re = new Float32Array(N), im = new Float32Array(N); let e = 0; for (let i = 0; i < N; i++) { re[i] = x[f * H + i] * w[i]; e += re[i] * re[i]; } fft(re, im); mag.push([re, im]); en.push(e); }
      const real = en.map((e, i) => [e, i]).filter(([e, i]) => i > 5 && i < F - 6 && e > 1e-9).sort((a, b) => a[0] - b[0]).slice(0, Math.max(4, Math.floor(F * .1))), noise = new Float32Array(B);
      for (const [, i] of real) for (let k = 0; k < B; k++)noise[k] += Math.hypot(mag[i][0][k], mag[i][1][k]) / real.length;
      const out = new Float32Array(x.length), g = new Float32Array(B).fill(1), fl = 1 - .94 * amt;
      for (const [f, [re, im]] of mag.entries()) { const t = new Float32Array(B); for (let k = 0; k < B; k++) { const m = Math.hypot(re[k], im[k]), r = m > 0 ? Math.max(fl, 1 - Math.pow(noise[k] * 2.2 * amt / m, 2)) : fl; t[k] = r; } for (let k = 0; k < B; k++) { const s = (t[Math.max(0, k - 1)] + t[k] * 2 + t[Math.min(B - 1, k + 1)]) / 4; g[k] = s > g[k] ? s * .7 + g[k] * .3 : s * .25 + g[k] * .75; re[k] *= g[k]; im[k] *= g[k]; if (k && k < N / 2) { re[N - k] *= g[k]; im[N - k] *= g[k]; } } fft(re, im, 1); for (let i = 0; i < N; i++)out[f * H + i] += re[i] * w[i] / 1.5; }
      return out.slice(N, N + src.length);
    });
  },
  // מתיחת זמן בלי לשנות גובה (WSOLA)
  stretch(d, k, sr) {
    if (Math.abs(k - 1) < .005) return d; const N = Math.floor(sr * .06) & ~1, H = N / 2, S = Math.floor(sr * .012), n = d[0].length, m = Math.max(N, Math.floor(n * k)), out = d.map(() => new Float32Array(m + N)), w = new Float32Array(N).map((_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / N)), a = d[0]; let prev = 0;
    for (let o = 0; o < m; o += H) { let p = Math.floor(o / k); if (o) { const tgt = prev + H; let best = -1e9, bp = p; for (let q = Math.max(0, p - S); q <= p + S; q += 4) { let s = 0, e = 1e-6; for (let i = 0; i < H; i += 8) { const u = a[q + i] || 0; s += u * (a[tgt + i] || 0); e += u * u; } s /= Math.sqrt(e); if (s > best) { best = s; bp = q; } } p = bp; } for (let c = 0; c < d.length; c++)for (let i = 0; i < N; i++)out[c][o + i] += (d[c][p + i] || 0) * (o === 0 && i < H ? 1 : w[i]); prev = p; }
    return out.map(x => x.slice(0, m));
  },
  resample: (d, r) => d.map(x => { const n = Math.floor(x.length / r), o = new Float32Array(n); for (let i = 0; i < n; i++) { const p = i * r, j = Math.floor(p), f = p - j; o[i] = x[j] * (1 - f) + (x[j + 1] || 0) * f; } return o; }),
  pitch(d, semi, sr) { const r = Math.pow(2, semi / 12); return EDIT.resample(EDIT.stretch(d, r, sr), r); },
};
// גילוי גובה צליל לטיונר
function detectPitch(x, sr) {
  let e = 0; for (const v of x) e += v * v; if (Math.sqrt(e / x.length) < .006) return 0; const W = x.length >> 1, lo = Math.floor(sr / 1100), hi = Math.min(W - 2, Math.floor(sr / 60)), c = new Float32Array(hi + 2); let best = 0;
  for (let l = lo; l <= hi; l++) { let s = 0, m = 0; for (let i = 0; i < W; i += 2) { s += x[i] * x[i + l]; m += x[i] * x[i] + x[i + l] * x[i + l]; } c[l] = 2 * s / m; if (c[l] > best) best = c[l]; }
  if (best < .85) return 0; for (let l = lo + 1; l < hi; l++)if (c[l] > best * .93 && c[l] >= c[l - 1] && c[l] >= c[l + 1]) { const q = c[l - 1] - 2 * c[l] + c[l + 1]; return sr / (l + (q ? .5 * (c[l - 1] - c[l + 1]) / q : 0)); } return 0;
}
