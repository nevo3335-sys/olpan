'use strict';
// מצב הממשק, היסטוריה, סרגל עליון ורכיבים כלליים
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const isPhone = () => matchMedia('(max-width:760px),(max-height:480px)').matches;
const ICON = {
  play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>', pause: '<path d="M8 5v14M16 5v14" stroke-width="4"/>', start: '<path d="M6 5v14M19 5.5v13L9 12z" fill="currentColor"/>',
  loop: '<path d="M17 2l4 4-4 4M3 11V9a3 3 0 013-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 01-3 3H3"/>', metro: '<path d="M9 3h6l4 18H5zM12 15l6-9M6.5 15h11"/>',
  undo: '<path d="M8 4L3 9l5 5M3 9h11a6 6 0 010 12h-3"/>', redo: '<path d="M16 4l5 5-5 5M21 9H10a6 6 0 000 12h3"/>', plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', cut: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.5 8L20 19M8.5 16L20 5"/>', copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>', drum: '<ellipse cx="12" cy="8" rx="9" ry="4"/><path d="M3 8v8c0 2.2 4 4 9 4s9-1.8 9-4V8"/>', keys: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v9M15 4v9M9 13v7M15 13v7"/>',
  phones: '<path d="M4 14v-2a8 8 0 0116 0v2"/><rect x="3" y="14" width="5" height="7" rx="2" fill="currentColor"/><rect x="16" y="14" width="5" height="7" rx="2" fill="currentColor"/>',
  more: '<path d="M12 5.5v.01M12 12v.01M12 18.5v.01" stroke-width="3.4"/>', tools: '<path d="M4 6h10M18 6h2M4 12h2M10 12h10M4 18h8M16 18h4"/><circle cx="16" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="14" cy="18" r="2"/>', out: '<path d="M12 3v12M7 8l5-5 5 5M4 15v5h16v-5"/>',
  moon: '<path d="M20 14A8.5 8.5 0 0110 4a8.5 8.5 0 1010 10z"/>', book: '<path d="M4 5c3-1.5 6-1 8 1 2-2 5-2.5 8-1v14c-3-1.5-6-1-8 1-2-2-5-2.5-8-1zM12 6v14"/>', lib: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  edit: '<path d="M4 20l1-5L16 4l4 4L9 19z"/>', fx: '<path d="M3 12h3l3-7 4 14 3-9 2 2h3"/>', mix: '<path d="M6 3v18M12 3v18M18 3v18"/><path d="M4 15h4M10 8h4M16 13h4" stroke-width="4"/>', song: '<path d="M3 6h11M8 12h13M5 18h9" stroke-width="4"/>',
  pow: '<path d="M12 3v9M6.5 7a8 8 0 1011 0"/>', fwd: '<path d="M14 6l-6 6 6 6"/>', back: '<path d="M10 6l6 6-6 6"/>', file: '<path d="M6 3h8l5 5v13H6zM14 3v5h5"/>', wave: '<path d="M3 12h2M7 7v10M11 4v16M15 8v8M19 10v4"/>', check: '<path d="M4 12l5 6L20 6"/>', auto: '<path d="M3 18l6-9 5 5 7-10"/>',
};
const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;
const btn = (a, icon, txt, cls = '', x = '') => `<button class="btn ${cls}" data-a="${a}" ${x}>${icon ? ic(icon) : ''}${txt || ''}</button>`;
const ib = (a, icon, label, x = '', cls = '') => `<button class="ib ${cls}" data-a="${a}" aria-label="${label}" data-tip="${label}" ${x}>${ic(icon)}</button>`;

const pref = (() => { try { return JSON.parse(localStorage.olpan || '{}'); } catch (e) { return {}; } })();
const savePref = () => { try { localStorage.olpan = JSON.stringify(pref); } catch (e) { } };
const S = { track: null, clips: new Set(), tab: 'edit', side: 'learn', view: 'arr', ppb: pref.ppb || 22, snap: pref.snap ?? 1, fxt: 'track', cat: 'drums' };
const curTrack = () => P.tracks.find(t => t.id === S.track) || null;
const findClip = id => { for (const t of P.tracks) { const c = t.clips.find(c => c.id === id); if (c) return { t, c }; } return null; };
const selClip = () => { const id = [...S.clips].pop(); return id ? findClip(id) : null; };
const snap = b => S.snap ? Math.round(b / S.snap) * S.snap : b;
const TI = { audio: 'mic', drums: 'drum', synth: 'keys' };

/* ---------- היסטוריה ושמירה ---------- */
const H = { u: [], r: [], last: '' };
let saveT, dirty = false;
function fixMon() { if (E.monitor && ![...E.strips.values()].some(s => s.inp === E.monTo)) E.setMonitor(curTrack()?.type === 'audio' ? curTrack() : P.tracks.find(t => t.type === 'audio')); }
function commit(o = {}) {
  for (const t of P.tracks) if (t.type === 'audio') for (const c of t.clips) { c.fi = clamp(c.fi || 0, 0, c.dur); c.fo = clamp(c.fo || 0, 0, c.dur - c.fi); }
  const now = JSON.stringify(P);
  if (now !== H.last) { if (H.last) H.u.push(H.last); if (H.u.length > 150) H.u.shift(); H.r = []; H.last = now; queueSave(); }
  E.sync(); E.mutes(); fixMon(); if (o.audio) E.resync(); if (o.quiet) renderTop(); else render();
}
function queueSave() {
  clearTimeout(saveT); dirty = true; $('#saved').textContent = 'שומר…'; saveT = setTimeout(saveNow, 700);
}
async function saveNow() {
  clearTimeout(saveT); if (!dirty || !P) return; dirty = false; const recs = E.doneRecs.splice(0);
  try { await DB.save(P); await DB.clearRecs(recs); if (!dirty) $('#saved').textContent = 'נשמר במכשיר'; saveNow.bad = false; }
  catch (e) { console.warn(e); dirty = true; E.doneRecs.push(...recs); $('#saved').textContent = 'השמירה האוטומטית נכשלה'; if (!saveNow.bad) { saveNow.bad = true; toast('השמירה האוטומטית נכשלה. שמרו קובץ פרויקט דרך חלון הייצוא', 7000); } }
}
function timeTravel(from, to) {
  if (E.rec) return toast('עצרו את ההקלטה ואז בטלו'); if (!from.length || dragging) return; to.push(H.last); H.last = from.pop(); P = JSON.parse(H.last); S.clips = new Set([...S.clips].filter(findClip)); if (!curTrack()) S.track = P.tracks[0]?.id;
  queueSave(); E.sync(); E.mutes(); fixMon(); E.resync(); render();
}
async function openProject(p, isNew) {
  if (P) { await E.stop(); await saveNow(); }
  let mine = await Lock.take(p.id); for (let i = 0; i < 3 && !mine; i++) { await new Promise(r => setTimeout(r, 250)); mine = await Lock.take(p.id); }
  if (!mine) { p = { ...p, id: uid(), name: p.name + ' (עותק)' }; await Lock.take(p.id); isNew = true; toast('השיר פתוח גם בלשונית אחרת, ולכן נפתח כאן עותק נפרד', 6000); }
  if (E.monitor) { E.monitor = false; E.closeMic(); } E.strips.forEach(s => s.dispose()); E.strips.clear(); P = p; H.u = []; H.r = []; H.last = JSON.stringify(P); E.pos0 = 0; S.clips.clear(); S.track = P.tracks[0]?.id; const c = P.tracks[0]?.clips[0]; if (c) S.clips.add(c.id);
  pref.last = P.id; savePref(); if (isNew) queueSave(); E._bpm = 0; E.sync(); S.lesson = null; render(); $('#arr').scrollTo(0, 0);
  const used = new Set(usedBufs(P)); for (const k of [...BUFS.keys()]) if (!used.has(k) && DB.saved.has(k) && !S.cb?.some(x => x.c.buf === k || x.c.src?.buf === k)) BUFS.delete(k);
  if (P.tracks.some(t => t.clips.some(c => c.buf && !BUFS.has(c.buf)))) toast('חלק מההקלטות בשיר הזה חסרות במכשיר', 6000);
}

/* ---------- סרגל עליון ---------- */
function renderTop() {
  const dis = a => a.length ? '' : 'disabled style="opacity:.35"';
  $('#pname').textContent = P.name;
  $('#hist').innerHTML = ib('undo', 'undo', 'ביטול (Ctrl+Z)', dis(H.u)) + ib('redo', 'redo', 'ביצוע מחדש (Ctrl+Y)', dis(H.r), 'x');
  $('#trans').innerHTML = ib('start', 'start', 'חזרה להתחלה (Home)', '', 'x') +
    `<button class="big" data-a="play" aria-label="${E.playing ? 'עצירה' : 'נגינה'}" data-tip="נגינה ועצירה (רווח)">${ic(E.playing ? 'pause' : 'play')}</button>
    <button class="big rec ${E.rec ? 'on' : ''}" data-a="rec" aria-label="${E.rec ? 'סיום הקלטה' : 'הקלטה'}" data-tip="הקלטה לערוץ המסומן (R)"><i></i></button>` + ib('monitor', 'phones', 'לשמוע את עצמי בזמן ההקלטה, עם האפקטים. רק עם אוזניות', `aria-pressed="${!!E.monitor}"`) + `<div id="clock"></div>` +
    ib('loop', 'loop', 'לולאה: ניגון חוזר של הקטע שמתחת לפס הכחול (L)', `aria-pressed="${P.loop.on}"`) + ib('click', 'metro', 'מטרונום: נקישה בכל פעימה (M)', `aria-pressed="${P.click}"`);
  $('#songchip').innerHTML = `<b dir="ltr">${P.bpm} BPM</b><span>${KEYS[P.key]} ${SCALES[P.scale].n}</span>`;
  $('#tools').innerHTML = ib('tools', 'tools', 'כלים: טיונר, בדיקת מיקס, מיקרופון ותצוגה') + ib('night', 'moon', 'מצב כהה או בהיר', '', 'x') + `<button class="btn pri" data-a="export" aria-label="ייצוא" data-tip="שמירת השיר כקובץ שמע">${ic('out')}<span class="x">ייצוא</span></button>`;
  clock();
}
function clock() {
  const b = Math.max(0, E.ctx ? E.pos() : 0), s = b * spb(), el = $('#clock'); if (!el) return;
  const h = `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}<span class="x">.${Math.floor(s * 10 % 10)}</span><small dir="rtl">תיבה ${Math.floor(b / 4) + 1} · פעימה ${Math.floor(b % 4) + 1}</small>`;
  if (el._h !== h) el.innerHTML = el._h = h;
}

/* ---------- רכיבים כלליים ---------- */
let toastT;
function toast(m, ms = 2600) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); }
let onClosePop = null;
function closePop() { $('#pop').innerHTML = ''; const f = onClosePop; onClosePop = null; if (f) f(); }
function modal(title, html, cls = '') {
  closePop(); const p = $('#pop');
  p.innerHTML = `<div class="veil"><div class="dlg ${cls}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header><h2>${esc(title)}</h2>${ib('close', 'x', 'סגירה')}</header><div>${html}</div></div></div>`;
  $('.veil', p).addEventListener('click', e => { if (e.target.classList.contains('veil')) closePop(); }); return $('.dlg', p);
}
function menu(anchor, items) {
  const r = anchor.getBoundingClientRect(); closePop(); const p = $('#pop');
  p.innerHTML = `<div class="veil" ${isPhone() ? '' : 'style="background:none"'}></div><div class="menu" role="menu">${items.map((m, i) => `<button role="menuitem" data-mi="${i}" class="${m.dan ? 'dan' : ''}">${m.i ? ic(m.i) : ''}${m.h || esc(m.t)}</button>`).join('')}</div>`;
  const m = $('.menu', p); m.style.left = clamp(r.right - m.offsetWidth, 8, innerWidth - m.offsetWidth - 8) + 'px'; m.style.top = clamp(r.bottom + 4, 8, Math.max(8, innerHeight - m.offsetHeight - 8)) + 'px';
  $('.veil', p).onclick = closePop; m.onclick = e => { const b = e.target.closest('[data-mi]'); if (b) { closePop(); items[+b.dataset.mi].f(); } }; $('button', m).focus();
}
function ask(title, val, cb) {
  const d = modal(title, `<form class="row"><input type="text" id="askv" value="${esc(val)}" maxlength="60" style="flex:1" aria-label="${esc(title)}"><button class="btn pri">שמירה</button></form>`), i = $('#askv', d); i.focus(); i.select();
  $('form', d).onsubmit = e => { e.preventDefault(); const v = i.value.trim(); closePop(); if (v) cb(v); };
}
function confirmBox(title, txt, yes, cb) { const d = modal(title, `<p style="margin-bottom:14px">${esc(txt)}</p><div class="row"><button class="btn pri" id="cy">${esc(yes)}</button>${btn('close', '', 'ביטול')}</div>`); $('#cy', d).onclick = () => { closePop(); cb(); }; }

let dragging = false;
function drag(e, move, up) {                    // גרירה אחידה בעכבר ובמגע
  dragging = true; const id = e.pointerId, x0 = e.clientX, y0 = e.clientY; let moved = false;
  const m = q => { if (q.pointerId !== id) return; const dx = q.clientX - x0, dy = q.clientY - y0; if (!moved && Math.hypot(dx, dy) < 4) return; moved = true; q.preventDefault(); move(dx, dy, q); };
  const u = q => { if (q.pointerId !== id) return; removeEventListener('pointermove', m); removeEventListener('pointerup', u); removeEventListener('pointercancel', u); dragging = false; if (up) up(moved, q); };
  addEventListener('pointermove', m, { passive: false }); addEventListener('pointerup', u); addEventListener('pointercancel', u);
}

/* ---------- כפתורים מסתובבים ---------- */
const norm = (d, v) => d.log ? Math.log(v / d.min) / Math.log(d.max / d.min) : (v - d.min) / (d.max - d.min);
const denorm = (d, x) => { x = clamp(x, 0, 1); let v = d.log ? d.min * Math.pow(d.max / d.min, x) : d.min + x * (d.max - d.min); if (d.step) v = Math.round(v / d.step) * d.step; return +v.toPrecision(5); };
function fmtV(d, v) {
  if (d.k === 'pan') return Math.abs(v) < .02 ? 'מרכז' : (v < 0 ? 'שמאל ' : 'ימין ') + Math.round(Math.abs(v) * 100);
  if (d.u === 'Hz' && v >= 1000) return (v / 1000).toFixed(1) + ' kHz';
  const s = Math.abs(v) >= 10 || Number.isInteger(v) ? Math.round(v) : v.toFixed(1); return s + (d.u ? (d.u === '%' || d.u[0] === ':' ? '' : ' ') + d.u : '');
}
const PAN = par('pan', 'צד', -1, 1, 0, '');
const VK = 1.5 * Math.PI * 20;
function knobPaint(d, v) {
  const x = clamp(norm(d, v), 0, 1), a = (135 + 270 * x) * Math.PI / 180, z = d.min < 0 && d.max > 0 && !d.log ? norm(d, 0) : 0;
  return { da: `${Math.abs(x - z) * VK} 999`, ro: -Math.min(x, z) * VK, x: 25 + 13 * Math.cos(a), y: 25 + 13 * Math.sin(a) };
}
function knob(path, d, v) {
  const q = knobPaint(d, v), arc = 'M10.86 39.14A20 20 0 1 1 39.14 39.14';
  return `<div class="knob" role="slider" tabindex="0" data-k="${path}" aria-label="${d.n}" aria-valuemin="${d.min}" aria-valuemax="${d.max}" aria-valuenow="${v}" aria-valuetext="${fmtV(d, v)}" data-tip="${d.n}${d.tip ? ': ' + d.tip : ''}. גררו למעלה או למטה, לחיצה כפולה לאיפוס"><svg viewBox="0 0 50 50"><path class="t" d="${arc}"/><path class="v" d="${arc}" stroke-dasharray="${q.da}" stroke-dashoffset="${q.ro}"/><line x1="25" y1="25" x2="${q.x}" y2="${q.y}"/></svg><output>${fmtV(d, v)}</output>${d.n}</div>`;
}
const fxList = id => id === 'master' ? P.master.fx : P.tracks.find(t => t.id === id)?.fx || [];
function kRef(path) {
  const [k, id, fid, pk] = path.split('|');
  if (k === 'pan') { const t = P.tracks.find(x => x.id === id); return { d: PAN, get: () => t.pan, set: v => { t.pan = v; } }; }
  const f = fxList(id).find(x => x.id === fid), d = FX[f.type].p.find(x => x.k === pk); return { d, f, get: () => f.p[pk], set: v => { f.p[pk] = v; } };
}
function knobSet(el, r, v) {
  r.set(v); const q = knobPaint(r.d, v), a = $('.v', el), l = $('line', el), t = fmtV(r.d, v); a.setAttribute('stroke-dasharray', q.da); a.setAttribute('stroke-dashoffset', q.ro); l.setAttribute('x2', q.x); l.setAttribute('y2', q.y);
  $('output', el).textContent = t; el.setAttribute('aria-valuenow', v); el.setAttribute('aria-valuetext', t); F.knob = 1; E.sync(); if (r.f && FX[r.f.type].eq) drawEQ(r.f.id);
}
let kTap = [null, 0];
function knobDown(e, el) {
  const r = kRef(el.dataset.k); e.preventDefault(); el.focus({ preventScroll: true });
  if (kTap[0] === el && Date.now() - kTap[1] < 350) { knobSet(el, r, r.d.def); commit({ quiet: 1 }); kTap = [null, 0]; return; }
  kTap = [el, Date.now()]; const x0 = norm(r.d, r.get());
  drag(e, (dx, dy, q) => { kTap = [null, 0]; knobSet(el, r, denorm(r.d, x0 + (dx - dy) / (q.shiftKey ? 900 : 170))); }, m => m && commit({ quiet: 1 }));
}
function knobKey(e, el) {
  const s = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 5, PageDown: -5 }[e.key]; if (!s) return false;
  e.preventDefault(); const r = kRef(el.dataset.k); knobSet(el, r, r.d.step ? clamp(r.get() + Math.sign(s) * r.d.step, r.d.min, r.d.max) : denorm(r.d, norm(r.d, r.get()) + s * .02)); clearTimeout(knobKey.t); knobKey.t = setTimeout(() => commit({ quiet: 1 }), 400); return true;
}
