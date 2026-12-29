'use strict';
// הלוח התחתון: עורך תופים, עורך תווים, עורך שמע, אפקטים, מיקסר ונגינה
const TABS = [['edit', 'edit', 'עורך', 'עריכת הקטע המסומן'], ['fx', 'fx', 'אפקטים', 'שרשרת האפקטים של הערוץ'], ['mix', 'mix', 'מיקסר', 'איזון בין כל הערוצים'], ['play', 'keys', 'נגינה', 'קלידים ופדים לנגינה חיה']];
const NAV = [['arr', 'song', 'שיר'], ['lib', 'lib', 'ספרייה'], ['edit', 'edit', 'עורך'], ['fx', 'fx', 'אפקטים'], ['mix', 'mix', 'מיקסר'], ['play', 'keys', 'נגינה'], ['learn', 'book', 'לימוד']];
const navCur = () => S.view === 'arr' ? 'arr' : S.view === 'side' ? S.side : S.tab;
const pcName = p => KEYS[((p % 12) + 12) % 12];
const inScale = p => SCALES[P.scale].s.includes((((p - P.key) % 12) + 12) % 12);
const toScale = p => { for (let d = 0; d < 7; d++) { if (inScale(p - d)) return p - d; if (inScale(p + d)) return p + d; } return p; };
const sel = (a, list, v, label, x = '') => `<select data-s="${a}" aria-label="${label}" ${x}>${list.map(([k, n]) => `<option value="${k}" ${String(k) === String(v) ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
const instSel = t => t.type === 'drums' ? sel('inst', Object.entries(KITS).map(([k, v]) => [k, v.n]), t.inst, 'ערכת תופים') : sel('inst', Object.entries(INST).map(([k, v]) => [k, v.n]), t.inst, 'כלי נגינה');
const empty = (h, p, b = '') => `<div class="empty"><h3>${h}</h3><p>${p}</p><div class="row">${b}</div></div>`;

function renderPanel() {
  document.body.dataset.view = S.view;
  $('#ptabs').innerHTML = TABS.map(([k, i, n, tip]) => `<button data-a="tab" data-tab="${k}" aria-selected="${S.tab === k}" data-tip="${tip}">${ic(i)}${n}</button>`).join('');
  $('#mnav').innerHTML = NAV.map(([k, i, n]) => `<button data-a="nav" data-k="${k}" data-tab="${k}" aria-selected="${navCur() === k}">${ic(i)}${n}</button>`).join('');
  const b = $('#pbody'), t = curTrack(), key = S.tab + (S.tab === 'edit' ? [...S.clips].pop() : S.fxt + S.track), old = $('.cards,.mix,.grid,.roll', b), keep = b._k === key && old ? [old.scrollLeft, old.scrollTop] : null; b._k = key;
  b.style.setProperty('--c', t?.color || 'var(--red)');
  ({ edit: renderEdit, fx: renderFx, mix: renderMix, play: renderPlay })[S.tab](b, t);
  const nw = $('.cards,.mix,.grid,.roll', b); if (keep && nw) { nw.scrollLeft = keep[0]; nw.scrollTop = keep[1]; }
}
function render() { if (!P) return; renderTop(); renderArr(); renderPanel(); renderSide(); }

/* ---------- עורך ---------- */
function renderEdit(b, t) {
  const s = selClip();
  if (!s) { b.innerHTML = empty('עוד לא נבחר קטע', t && t.type !== 'audio' ? 'בחרו קטע בציר הזמן, או צרו קטע חדש וציירו בו תווים.' : 'בחרו קטע בציר הזמן כדי לחתוך, לנקות ולעצב אותו.', t && t.type !== 'audio' ? btn('newclip', 'plus', 'קטע חדש', 'pri') : ''); return; }
  s.t.type === 'audio' ? editAudio(b, s) : s.t.type === 'drums' ? editDrums(b, s) : editRoll(b, s);
}
const head = (s, x) => `<div class="phd" style="--c:${s.t.color}"><h3><i class="dot"></i>${esc(s.c.name || s.t.name)}</h3>${x}</div>`;
const lenSel = c => { const o = [4, 8, 16, 32]; if (!o.includes(c.pl)) o.unshift(c.pl); return sel('pl', o.map(v => [v, `תבנית: ${+(v / 4).toFixed(2)} ${v === 4 ? 'תיבה' : 'תיבות'}`]), c.pl, 'אורך התבנית', 'data-tip="אורך התבנית. גרירת קצה הקטע בציר הזמן חוזרת עליה שוב ושוב"'); };
function editDrums(b, s) {
  const { t, c } = s, n = Math.round(c.pl * 4), on = new Map(c.notes.filter(x => x.s < c.pl).map(x => [x.p + '_' + stepOf(c, x), x.v]));
  b.style.setProperty('--c', t.color);
  b.innerHTML = head(s, instSel(t) + lenSel(c) + btn('randbeat', '', 'הפתיעו אותי', '', 'data-tip="מקצב אקראי שנשמע הגיוני"') + btn('human', '', 'אנושי', '', 'data-tip="שינויי עוצמה קטנים, כמו מתופף אמיתי"') + btn('clearnotes', 'trash', 'ניקוי') + '<span class="mut">לחיצה: חזק, חלש, כבוי</span>') +
    `<div class="grid">${PADS.map((_, p) => `<div class="gr"><button class="pad" data-a="pad" data-p="${p}">${padName(t.inst, p)}</button>${Array.from({ length: n }, (_, i) => { const v = on.get(p + '_' + i); return `<button class="st ${(i >> 2) % 2 ? 'q' : ''} ${v ? 'on' : ''} ${v && v < .6 ? 'lo' : ''}" data-p="${p}" data-i="${i}" aria-label="${padName(t.inst, p)} צעד ${i + 1}" aria-pressed="${!!v}"></button>`; }).join('')}</div>`).join('')}</div>`;
}
function stepSet(el, mode) {
  const { t, c } = selClip(), p = +el.dataset.p, i = +el.dataset.i, same = n => n.p === p && n.s < c.pl && stepOf(c, n) === i, k = c.notes.findIndex(same), cur = k < 0 ? 0 : c.notes[k].v, v = mode === 'cyc' ? (cur === 0 ? .85 : cur >= .6 ? .4 : 0) : mode;
  if (v === cur) return v; if (k >= 0) c.notes = c.notes.filter(n => !same(n)); if (v) { c.notes.push({ p, s: i / 4, l: .25, v }); if (!E.playing) E.preview(t, p); }
  el.classList.toggle('on', !!v); el.classList.toggle('lo', v > 0 && v < .6); el.setAttribute('aria-pressed', !!v); F.step = (F.step || 0) + 1; return v;
}
function stepDown(e, el) {
  if (e.pointerType === 'touch') return;                    // במגע מטפל אירוע click, כדי לא להפריע לגלילה
  e.preventDefault(); const v = stepSet(el, 'cyc'); el._done = 1; drag(e, (x, y, q) => { const n = document.elementFromPoint(q.clientX, q.clientY)?.closest('.st'); if (n) stepSet(n, v); }, () => { commit({ quiet: 1 }); renderArr(); });
}

/* ---- עורך תווים ---- */
const stepOf = (c, n) => Math.min(Math.round(c.pl * 4) - 1, Math.round(n.s * 4));
const R = { sel: new Set(), ppb: 46, rh: 17, lo: 0, hi: 127, kw: 52, vh: 46, chord: false, lock: true, q: .25 };
function editRoll(b, s) {
  const { t, c } = s; b.style.setProperty('--c', t.color);
  b.innerHTML = head(s, instSel(t) + lenSel(c) + sel('q', [[1, 'רשת: 1/4'], [.5, 'רשת: 1/8'], [.25, 'רשת: 1/16'], [1 / 3, 'רשת: טריולות'], [.125, 'רשת: 1/32']], R.q, 'רשת') + `<button class="btn" data-a="lock" aria-pressed="${R.lock}" data-tip="כשזה פעיל אי אפשר לטעות: רק תווים מהסולם של השיר">${ic(R.lock ? 'check' : 'x')}רק תווים מתאימים</button><button class="btn" data-a="chord" aria-pressed="${R.chord}" data-tip="כל לחיצה מוסיפה אקורד שלם במקום תו אחד">${ic(R.chord ? 'check' : 'plus')}אקורדים</button>` + btn('quant', '', 'יישור לקצב', '', 'data-tip="מזיז כל תו לנקודה הקרובה ברשת"') + btn('octup', '', 'אוקטבה +') + btn('octdn', '', 'אוקטבה −') + btn('human', '', 'אנושי') + btn('clearnotes', 'trash', 'ניקוי')) +
    `<div class="roll" data-tip="לחיצה מוסיפה תו. גרירה מזיזה, הקצה הימני מאריך, לחיצה ימנית מוחקת. Shift עם גרירה מסמן כמה תווים. הפסים למטה הם עוצמת התו"><div style="position:absolute;width:${R.kw + c.pl * R.ppb}px;height:${(R.hi - R.lo + 1) * R.rh + R.vh}px"></div><canvas></canvas></div>`;
  const el = $('.roll', b), cv = $('canvas', el), draw = () => drawRoll(el, cv, t, c); el.onscroll = draw; el._draw = draw;
  const m = c.notes.length ? c.notes.reduce((a, n) => a + n.p, 0) / c.notes.length : INST[t.inst]?.bass ? 40 : 64; el.scrollTop = (R.hi - m) * R.rh - el.clientHeight / 2 + R.vh; draw();
  cv.onpointerdown = e => rollDown(e, el, t, c); cv.oncontextmenu = e => e.preventDefault();
}
function drawRoll(el, cv, t, c) {
  const w = el.clientWidth, h = el.clientHeight, sx = el.scrollLeft, sy = el.scrollTop; if (w < 5 || h < 5) return; cv.style.width = w + 'px'; cv.style.height = h + 'px';
  const g = fit(cv, w, h), cs = getComputedStyle(document.documentElement), C = k => cs.getPropertyValue(k).trim(), bh = h - R.vh; g.fillStyle = C('--lane2'); g.fillRect(0, 0, w, h);
  for (let p = R.hi; p >= R.lo; p--) { const y = (R.hi - p) * R.rh - sy; if (y < -R.rh || y > bh) continue; g.fillStyle = inScale(p) ? C('--lane') : C('--lane2'); g.fillRect(R.kw, y, w, R.rh - 1); }
  for (let i = 0; i <= c.pl / R.q + .01; i++) { const b = i * R.q, x = R.kw + b * R.ppb - sx; if (x < R.kw || x > w) continue; g.fillStyle = Math.abs(b % 4) < .01 ? C('--mut') : Math.abs(b - Math.round(b)) < .01 ? C('--grid') : C('--grid2'); g.fillRect(x, 0, 1, bh); }
  g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(R.kw + c.pl * R.ppb - sx, 0, w, h); g.save(); g.beginPath(); g.rect(R.kw, 0, w - R.kw, h); g.clip();
  for (const n of c.notes) { const x = R.kw + n.s * R.ppb - sx, y = (R.hi - n.p) * R.rh - sy, W = Math.max(4, n.l * R.ppb - 1); if (y < bh) { g.save(); g.beginPath(); g.rect(R.kw, 0, w, bh); g.clip(); g.globalAlpha = .45 + .55 * n.v; g.fillStyle = t.color; g.beginPath(); g.roundRect ? g.roundRect(x, y, W, R.rh - 1, 4) : g.rect(x, y, W, R.rh - 1); g.fill(); g.globalAlpha = 1; if (R.sel.has(n)) { g.strokeStyle = C('--red'); g.lineWidth = 2.5; g.stroke(); } g.fillStyle = '#fff'; g.font = '600 12px "Segoe UI",sans-serif'; g.direction = 'ltr'; if (W > 28) g.fillText(pcName(n.p), x + 4, y + 13); g.restore(); } }
  g.fillStyle = C('--pan'); g.fillRect(R.kw, bh, w, R.vh); g.fillStyle = t.color; for (const n of c.notes) g.fillRect(R.kw + n.s * R.ppb - sx, h - n.v * (R.vh - 4), 7, n.v * (R.vh - 4)); g.restore();
  g.fillStyle = '#fff'; g.fillRect(0, 0, R.kw, bh); g.font = '13px "Segoe UI",sans-serif'; g.direction = 'ltr';
  for (let p = R.hi; p >= R.lo; p--) { const y = (R.hi - p) * R.rh - sy; if (y < -R.rh || y > bh) continue; const bl = [1, 3, 6, 8, 10].includes(p % 12); g.fillStyle = bl ? '#17181c' : '#fff'; g.fillRect(0, y, bl ? R.kw * .62 : R.kw - 1, R.rh - 1); if (!bl) { g.fillStyle = p % 12 === 0 ? '#17181c' : '#8a8a85'; g.fillText(pcName(p) + (p % 12 ? '' : p / 12 - 1), 24, y + 13); } if (p % 12 === P.key) { g.fillStyle = t.color; g.beginPath(); g.arc(8, y + R.rh / 2, 4, 0, 7); g.fill(); } }
  g.fillStyle = C('--pan'); g.fillRect(0, bh, R.kw, R.vh); g.fillStyle = C('--mut'); g.fillText('עוצמה', 6, bh + 27);
  if (el._box) { const [x0, y0, x1, y1] = el._box; g.fillStyle = 'rgba(39,71,214,.25)'; g.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)); }
  if (el._x != null) { g.fillStyle = C('--red'); g.fillRect(R.kw + el._x * R.ppb - sx, 0, 2, bh); }
}
function rollDown(e, el, t, c) {
  const cv = e.currentTarget, r = cv.getBoundingClientRect(), touch = e.pointerType === 'touch', at = q => ({ x: q.clientX - r.left, y: q.clientY - r.top, b: (q.clientX - r.left - R.kw + el.scrollLeft) / R.ppb, p: R.hi - Math.floor((q.clientY - r.top + el.scrollTop) / R.rh) }), m = at(e), done = () => { commit({ quiet: 1 }); renderArr(); }; e.preventDefault();
  const pan0 = [el.scrollLeft, el.scrollTop], pan = (dx, dy) => { el.scrollLeft = pan0[0] - dx; el.scrollTop = pan0[1] - dy; };
  if (m.y > el.clientHeight - R.vh) { if (m.x < R.kw) return; const f = q => { const z = at(q), v = clamp((el.clientHeight - z.y) / (R.vh - 4), .05, 1); c.notes.filter(n => Math.abs(n.s + 3.5 / R.ppb - z.b) < 7 / R.ppb).forEach(n => n.v = v); el._draw(); }; f(e); return drag(e, (x, y, q) => f(q), done); }
  if (m.x < R.kw) { E.preview(t, m.p); return drag(e, pan); }
  if (e.shiftKey && !touch && e.button === 0) { return drag(e, (x, y, q) => { const z = at(q); el._box = [m.x, m.y, z.x, z.y]; const b0 = Math.min(m.b, z.b), b1 = Math.max(m.b, z.b), p0 = Math.min(m.p, z.p), p1 = Math.max(m.p, z.p); R.sel = new Set(c.notes.filter(n => n.p >= p0 && n.p <= p1 && n.s < b1 && n.s + n.l > b0)); el._draw(); }, () => { el._box = null; el._draw(); }); }
  const hit = c.notes.findLast(n => n.p === m.p && m.b >= n.s - .04 && m.b <= n.s + Math.max(n.l, .12)), kill = () => { c.notes.splice(c.notes.indexOf(hit), 1); R.sel.delete(hit); el._draw(); done(); };
  if (hit && R.sel.has(hit) && R.sel.size > 1 && e.button === 0) {      // הזזת כל התווים המסומנים יחד
    const g = [...R.sel].map(n => [n, n.s, n.p]), s0 = Math.min(...g.map(x => x[1])), s1 = Math.max(...g.map(x => x[1])), p0 = Math.min(...g.map(x => x[2])), p1 = Math.max(...g.map(x => x[2]));
    return drag(e, (dx, dy) => { const ds = clamp(Math.round(dx / R.ppb / R.q) * R.q, -s0, c.pl - .05 - s1), dp = clamp(-Math.round(dy / R.rh), R.lo - p0, R.hi - p1); g.forEach(([n, s, p]) => { n.s = s + ds; n.p = R.lock ? toScale(p + dp) : p + dp; }); el._draw(); }, mv => { if (mv) done(); else { R.sel.clear(); el._draw(); } });
  }
  if (R.sel.size) { R.sel.clear(); el._draw(); }
  if (hit) {
    if (e.button === 2 || el._last === hit && Date.now() - el._lt < 320) return kill(); el._last = hit; el._lt = Date.now();
    const o = { ...hit }, edge = (o.s + o.l - m.b) * R.ppb < Math.min(12, o.l * R.ppb / 3); if (!E.playing) E.preview(t, hit.p); let lp = hit.p;
    return drag(e, (dx, dy) => { const d = dx / R.ppb; if (edge) hit.l = Math.max(R.q / 2, Math.round((o.l + d) / R.q) * R.q || R.q); else { hit.s = clamp(o.s + Math.round(d / R.q) * R.q, 0, c.pl - .05); let p = clamp(o.p - Math.round(dy / R.rh), R.lo, R.hi); if (R.lock) p = toScale(p); hit.p = p; if (p !== lp) { lp = p; if (!E.playing) E.preview(t, p); } } el._draw(); }, mv => mv && done());
  }
  if (e.button === 2) return; const add = z => { if (z.b < 0 || z.b >= c.pl) return []; const p = R.lock ? toScale(z.p) : z.p, s = Math.floor(z.b / R.q + 1e-6) * R.q; let ps = [p]; if (R.chord) { if (inScale(p)) { ps = []; let q = p; for (let k = 0; k < 5; k++) { while (!inScale(q)) q++; if (k % 2 === 0) ps.push(q); q++; } } else ps = [p, p + 4, p + 7]; } const ns = ps.filter(q => q <= R.hi).map(q => ({ p: q, s, l: Math.max(R.q, R.last || .5), v: .8 })); c.notes.push(...ns); if (!E.playing) ps.forEach(q => E.preview(t, q)); el._draw(); return ns; };
  if (touch) return drag(e, pan, mv => { if (!mv) { add(m); done(); } });
  const ns = add(m); if (ns.length) drag(e, dx => { const l = Math.max(R.q, Math.ceil((m.b + dx / R.ppb - ns[0].s) / R.q) * R.q); ns.forEach(n => n.l = l); R.last = l; el._draw(); }, done);
}

/* ---- עורך שמע ---- */
const W = { a: 0, b: 0, id: null };
const OPS = [['cutout', 'cut', 'חיתוך החוצה', 'מוחק את החלק המסומן וסוגר את הרווח'], ['keep', 'check', 'השארת הסימון', 'משאיר רק את החלק המסומן'], ['silence', '', 'השתקה', 'הופך את המסומן לשקט'], ['denoise', 'wave', 'ניקוי רעש', 'לומד את רחש הרקע ומנחית אותו'], ['normalize', '', 'חיזוק למקסימום', 'מגביר עד הרמה הבטוחה הגבוהה ביותר'], ['fadeIn', '', 'כניסה הדרגתית', ''], ['fadeOut', '', 'יציאה הדרגתית', ''], ['reverse', '', 'ניגון לאחור', 'הופך את הכיוון. נהדר למעברים'], ['fast', '', 'מהר יותר', 'מאיץ ב-10% בלי לשנות גובה'], ['slow', '', 'לאט יותר', 'מאט ב-10% בלי לשנות גובה'], ['up', '', 'חצי טון למעלה', 'משנה גובה בלי לשנות אורך'], ['down', '', 'חצי טון למטה', 'משנה גובה בלי לשנות אורך']];
function editAudio(b, s) {
  const { c } = s; if (W.id !== c.id || W.b > c.dur) Object.assign(W, { id: c.id, a: 0, b: 0 });
  b.innerHTML = head(s, `<label class="row" style="flex-wrap:nowrap">עוצמת הקטע<input type="range" id="cgain" min="0" max="3" step="0.01" value="${c.gain ?? 1}" style="width:130px"></label><span class="mut">${c.dur.toFixed(1)} שניות. גררו על הגל כדי לסמן חלק</span>`) + `<div class="wave"><canvas></canvas></div><div class="phd wops">${OPS.map(([k, i, n, tip]) => `<button class="btn" data-a="op" data-op="${k}" data-tip="${tip || n}">${i ? ic(i) : ''}${n}</button>`).join('')}</div>`;
  const cv = $('canvas', b); drawEdWave(cv, s);
  cv.onpointerdown = e => { const r = cv.getBoundingClientRect(), T = q => clamp((q.clientX - r.left) / r.width, 0, 1) * c.dur, a = T(e); drag(e, (x, y, q) => { const z = T(q); W.a = Math.min(a, z); W.b = Math.max(a, z); drawEdWave(cv, s); }, m => { if (!m) { W.a = W.b = 0; E.seek(c.start + a / spb()); placeHead(true); drawEdWave(cv, s); } }); };
}
function drawEdWave(cv, { t, c }) {
  const w = cv.clientWidth, h = cv.clientHeight; if (w < 5) return; const g = fit(cv, w, h); if (W.b > W.a) { g.fillStyle = 'rgba(39,71,214,.3)'; g.fillRect(W.a / c.dur * w, 0, (W.b - W.a) / c.dur * w, h); } drawWave(g, c, w, h, t.color);
  const p = ((E.ctx ? E.pos() : 0) - c.start) * spb(); if (p >= 0 && p <= c.dur) { g.fillStyle = '#e23a22'; g.fillRect(p / c.dur * w, 0, 2, h); }
}
async function audioOp(op) {
  const s = selClip(); if (!s || s.t.type !== 'audio') return; const { c } = s, b = BUFS.get(c.buf); if (!b) return; toast('מעבד…', 60000); await new Promise(r => setTimeout(r, 40));
  const sr = b.sampleRate, i0 = Math.floor(c.off * sr), n = Math.min(b.length - i0, Math.floor(c.dur * sr)); let d = [...Array(b.numberOfChannels)].map((_, k) => b.getChannelData(k).slice(i0, i0 + n)); const has = W.b - W.a > .01, a = has ? Math.floor(W.a * sr) : 0, z = has ? Math.min(n, Math.floor(W.b * sr)) : n;
  if ((op === 'cutout' || op === 'keep') && !has) { toast('קודם גררו על הגל כדי לסמן חלק'); return; }
  const f = { silence: EDIT.silence, denoise: x => EDIT.denoise(x, .9), normalize: EDIT.normalize, fadeIn: EDIT.fadeIn, fadeOut: EDIT.fadeOut, reverse: EDIT.reverse, fast: x => EDIT.stretch(x, 1 / 1.1, sr), slow: x => EDIT.stretch(x, 1.1, sr), up: x => EDIT.pitch(x, 1, sr), down: x => EDIT.pitch(x, -1, sr), cutout: x => x.map(() => new Float32Array(0)) }[op];
  if (op === 'keep') { d = d.map(x => x.slice(a, z)); c.start += a / sr / spb(); } else { const mid = f(d.map(x => x.slice(a, z))); d = d.map((x, k) => { const o = new Float32Array(a + mid[k].length + n - z); o.set(x.subarray(0, a)); o.set(mid[k], a); o.set(x.subarray(z), a + mid[k].length); return o; }); }
  if (d[0].length < 100) { S.clips.delete(c.id); s.t.clips = s.t.clips.filter(x => x !== c); toast('הקטע נמחק'); return commit({ audio: 1 }); }
  const nb = new AudioBuffer({ numberOfChannels: d.length, length: d[0].length, sampleRate: sr }); d.forEach((x, k) => nb.copyToChannel(x, k)); const id = uid(); BUFS.set(id, nb); Object.assign(c, { buf: id, off: 0, dur: nb.duration, fi: Math.min(c.fi, nb.duration / 2), fo: Math.min(c.fo, nb.duration / 2) }); delete c.src; carve(s.t, c); W.a = W.b = 0; F.op = 1; commit({ audio: 1 }); toast(OPS.find(o => o[0] === op)[2] + ': בוצע');
}

/* ---------- אפקטים ---------- */
const fxTarget = () => S.fxt === 'master' ? 'master' : S.track;
function renderFx(b, t) {
  const id = fxTarget(); if (!id) { b.innerHTML = empty('אין ערוצים', 'הוסיפו ערוץ כדי לשים עליו אפקטים.', btn('addtrack', 'plus', 'ערוץ חדש', 'pri')); return; } const list = fxList(id), M = id === 'master';
  b.innerHTML = `<div class="phd">${btn('addfx', 'plus', 'הוספת אפקט', 'pri')}${btn('recipes', 'check', 'צליל מוכן', '', 'data-tip="שרשרת אפקטים שלמה בלחיצה אחת"')}${P.tracks.map(x => `<button class="chip" data-a="fxt" data-id="${x.id}" aria-pressed="${!M && x.id === id}" style="--c:${x.color}">${esc(x.name)}</button>`).join('')}<button class="chip" data-a="fxt" data-id="master" style="--c:#6b6d75" aria-pressed="${M}" data-tip="אפקטים על השיר כולו">מאסטר</button></div>` +
    (list.length ? `<div class="cards">${list.map((f, i) => fxCard(id, f, i, list.length)).join('')}</div>` : empty(M ? 'המאסטר עוד נקי' : 'עוד אין כאן אפקטים', M ? 'כאן נותנים לשיר כולו את הגימור האחרון.' : 'לא יודעים מאיפה להתחיל? ״צליל מוכן״ בונה שרשרת שלמה בלחיצה.'));
  list.forEach(f => FX[f.type]?.eq && drawEQ(f.id));
}
function fxCard(id, f, i, n) {
  const d = FX[f.type]; if (!d) return ''; const adv = pref.adv; return `<article class="fx ${f.on ? '' : 'off'}" data-f="${f.id}" style="--c:${FXCOL[d.c]}"><div class="fxh"><h3>${d.n}</h3>${d.pre ? `<select data-s="fxpre" aria-label="ערכה מוכנה"><option value="">ערכות מוכנות</option>${Object.keys(d.pre).map(k => `<option>${k}</option>`).join('')}</select>` : ''}${i ? ib('fxup', 'back', 'להקדים בשרשרת') : ''}${i < n - 1 ? ib('fxdn', 'fwd', 'לאחר בשרשרת') : ''}${ib('fxon', 'pow', f.on ? 'כיבוי האפקט, להשוואה' : 'הפעלת האפקט', `aria-pressed="${f.on}"`)}${ib('fxdel', 'trash', 'הסרת האפקט')}</div><p>${d.d}</p>${E.ctx && !E.worklets && NEEDW.includes(f.type) ? '<p><b>לא פעיל כאן: הדפדפן חוסם את האפקט הזה כשהאפליקציה נפתחת כקובץ. במחשב עם Chrome או Edge הוא עובד.</b></p>' : ''}<div class="fxb">${d.eq ? `<canvas class="eq" data-eq="${f.id}" data-tip="גררו נקודה: למעלה מגביר, לצדדים משנה תדר"></canvas>` : ''}<div class="knobs">${d.p.filter(p => adv || !p.adv).map(p => p.opts ? `<label class="sel2">${sel('fxopt', p.opts.map((o, k) => [k, o]), f.p[p.k], p.n, `data-pk="${p.k}"`)}${p.n}</label>` : knob(`fx|${id}|${f.id}|${p.k}`, p, f.p[p.k])).join('')}</div></div></article>`;
}
const NEEDW = ['gate', 'deess', 'trans', 'crush', 'limit', 'pitch', 'tune', 'harm', 'doubler'];
let eqCtx = null;
function drawEQ(fid) {
  const cv = $(`[data-eq="${fid}"]`); if (!cv) return; const f = fxList(fxTarget()).find(x => x.id === fid), w = cv.clientWidth, h = cv.clientHeight; if (!f || w < 5) return; const g = fit(cv, w, h), cs = getComputedStyle(document.documentElement), n = 160, fr = new Float32Array(n).map((_, i) => 20 * Math.pow(1000, i / (n - 1))), tot = new Float32Array(n), m = new Float32Array(n), ph = new Float32Array(n); eqCtx = eqCtx || new OfflineAudioContext(1, 1, 44100);
  for (let i = 1; i <= 5; i++) { BQ(eqCtx, i === 1 ? 'lowshelf' : i === 5 ? 'highshelf' : 'peaking', f.p['f' + i], .9, f.p['g' + i]).getFrequencyResponse(fr, m, ph); for (let k = 0; k < n; k++) tot[k] += 20 * Math.log10(m[k]); }
  const Y = d => h / 2 - d / 20 * (h / 2 - 4), X = q => Math.log(q / 20) / Math.log(1000) * w; g.fillStyle = cs.getPropertyValue('--grid2'); [100, 1000, 10000].forEach(q => g.fillRect(X(q), 0, 1, h)); g.fillRect(0, h / 2, w, 1); g.fillStyle = cs.getPropertyValue('--mut'); g.font = '12px "Segoe UI",sans-serif'; g.direction = 'ltr'; [['100', 100], ['1k', 1000], ['10k', 10000]].forEach(([s, q]) => g.fillText(s, X(q) + 3, h - 4));
  g.beginPath(); for (let k = 0; k < n; k++) g.lineTo(k / (n - 1) * w, Y(tot[k])); g.strokeStyle = FXCOL.eq; g.lineWidth = 2.5; g.stroke(); g.lineTo(w, h / 2); g.lineTo(0, h / 2); g.globalAlpha = .22; g.fillStyle = FXCOL.eq; g.fill(); g.globalAlpha = 1;
  for (let i = 1; i <= 5; i++) { g.beginPath(); g.arc(X(f.p['f' + i]), Y(f.p['g' + i]), 7, 0, 7); g.fillStyle = FXCOL.eq; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); }
}
function eqDown(e, cv) {
  const f = fxList(fxTarget()).find(x => x.id === cv.dataset.eq); if (!f) return; const r = cv.getBoundingClientRect(), w = r.width, h = r.height, X = q => Math.log(q / 20) / Math.log(1000) * w, Y = d => h / 2 - d / 20 * (h / 2 - 4); let best = 1, bd = 1e9; for (let i = 1; i <= 5; i++) { const d = Math.hypot(X(f.p['f' + i]) - e.clientX + r.left, (Y(f.p['g' + i]) - e.clientY + r.top) * .5); if (d < bd) { bd = d; best = i; } }
  const D = FX.eq.p.find(p => p.k === 'f' + best); drag(e, (x, y, q) => { f.p['g' + best] = +clamp((h / 2 - (q.clientY - r.top)) / (h / 2 - 4) * 20, -18, 18).toFixed(1); f.p['f' + best] = Math.round(clamp(20 * Math.pow(1000, (q.clientX - r.left) / w), D.min, D.max)); E.sync(); drawEQ(f.id); F.knob = 1; }, m => { if (m) { commit({ quiet: 1 }); renderPanel(); } });
}
function fxBrowser() {
  const cat = fxBrowser.c || '', d = modal('בחירת אפקט', `<input type="search" id="fxq" placeholder="חיפוש: הד, רובוט, בס…" aria-label="חיפוש אפקט" style="width:100%;margin-bottom:10px"><div class="chips"><button class="chip" data-a="fxcat" data-k="" aria-pressed="${!cat}">הכול</button>${Object.entries(FXCATS).map(([k, n]) => `<button class="chip" data-a="fxcat" data-k="${k}" aria-pressed="${cat === k}" style="--c:${FXCOL[k]}">${n}</button>`).join('')}</div><div class="fxg" id="fxg"></div>`, 'w');
  const go = () => { const q = $('#fxq', d).value.trim(); $('#fxg', d).innerHTML = Object.entries(FX).filter(([, f]) => (!fxBrowser.c || f.c === fxBrowser.c) && (!q || (f.n + f.d + FXCATS[f.c] + Object.keys(f.pre || {}).join()).includes(q))).map(([k, f]) => `<button class="fxi" data-a="pickfx" data-k="${k}" style="--c:${FXCOL[f.c]}"><b>${f.n}</b><small>${f.d}</small></button>`).join('') || '<p class="mut">לא נמצא אפקט כזה. נסו מילה אחרת.</p>'; };
  $('#fxq', d).oninput = go; fxBrowser.go = go; go();
}
function recipeBox() {
  const M = fxTarget() === 'master', gs = [...new Set(RECIPES.filter(r => !!r.m === M).map(r => r.g))];
  modal('צליל מוכן', `<p class="mut">השרשרת תחליף את האפקטים הקיימים ${M ? 'במאסטר' : 'בערוץ ״' + esc(curTrack().name) + '״'}. תמיד אפשר לבטל.</p>` + gs.map(g => `<h3 style="margin:14px 0 7px">${g}</h3><div class="fxg">${RECIPES.filter(r => r.g === g).map(r => `<button class="fxi" data-a="pickrec" data-n="${r.n}" style="--c:${FXCOL[FX[r.fx[r.fx.length - 1][0]].c]}"><b>${r.n}</b><small>${r.d}</small></button>`).join('')}</div>`).join(''), 'w');
}

/* ---------- מיקסר ---------- */
const dbTxt = v => v < .001 ? '−∞ dB' : (20 * Math.log10(v)).toFixed(1) + ' dB';
function renderMix(b) {
  b.innerHTML = `<div class="mix">${P.tracks.map(t => `<div class="ch ${t.id === S.track ? 'sel' : ''}" data-t="${t.id}" style="--c:${t.color}"><button class="nm" data-a="seltrack">${esc(t.name)}</button><button class="fxn" data-a="gofx" data-tip="מעבר לאפקטים של הערוץ">${t.fx.length === 1 ? 'אפקט אחד' : t.fx.length ? t.fx.length + ' אפקטים' : 'אפקטים'}</button>${knob('pan|' + t.id, PAN, t.pan)}<div class="fd"><input type="range" min="0" max="1.25" step="0.005" value="${t.vol}" data-vol="${t.id}" aria-label="עוצמת ${esc(t.name)}"><div class="meter" data-m="${t.id}" data-v="1"><i></i></div></div><output>${dbTxt(t.vol)}</output><div class="row" style="gap:4px"><button class="mb m" data-a="mute" aria-pressed="${t.mute}" aria-label="השתקה">ש</button><button class="mb s" data-a="solo" aria-pressed="${t.solo}" aria-label="סולו">ל</button></div></div>`).join('')}
  <div class="ch master"><b class="nm">מאסטר</b><button class="fxn" data-a="gofx" data-id="master">${P.master.fx.length ? P.master.fx.length + ' אפקטים' : 'אפקטים'}</button><canvas id="spec" data-tip="ספקטרום: צלילים נמוכים משמאל, גבוהים מימין"></canvas><div class="fd"><input type="range" min="0" max="1.25" step="0.005" value="${P.master.vol}" data-vol="master" aria-label="עוצמת מאסטר"><div class="meter" data-m="L" data-v="1"><i></i></div><div class="meter" data-m="R" data-v="1"><i></i></div></div><output>${dbTxt(P.master.vol)}</output></div></div>`;
}

/* ---------- נגינה ---------- */
const K = { oct: 4, mode: 'keys', down: new Map() }, KMAP = 'KeyA KeyW KeyS KeyE KeyD KeyF KeyT KeyG KeyY KeyH KeyU KeyJ KeyK KeyO KeyL KeyP Semicolon'.split(' ');
function renderPlay(b, t) {
  if (!t || t.type === 'audio') { b.innerHTML = empty('בחרו ערוץ לנגינה', 'הקלידים והפדים מנגנים בערוץ של כלי נגינה או תופים.', btn('mk', 'keys', 'ערוץ כלי נגינה', 'pri', 'data-k="synth"') + btn('mk', 'drum', 'ערוץ תופים', 'pri', 'data-k="drums"')); return; }
  const dr = t.type === 'drums', hd = `<div class="phd"><h3><i class="dot"></i>${esc(t.name)}</h3>${instSel(t)}${dr ? '' : `<button class="chip" data-a="kmode" data-k="keys" aria-pressed="${K.mode === 'keys'}">קלידים</button><button class="chip" data-a="kmode" data-k="chords" aria-pressed="${K.mode === 'chords'}" data-tip="שבעת האקורדים שמתאימים לסולם. כל שילוב יישמע טוב">אקורדים</button>${btn('octdn2', '', 'אוקטבה −')}${btn('octup2', '', 'אוקטבה +')}`}${navigator.requestMIDIAccess ? btn('midi', '', E.midi ? 'קלידי MIDI מחוברים' : 'חיבור קלידי MIDI') : ''}<span class="mut">${isPhone() ? '' : dr ? 'במקלדת: 1 עד 0' : K.mode === 'keys' ? 'במקלדת: A עד L, ושורה עליונה לשחורים' : 'במקלדת: 1 עד 7'}</span></div>`;
  if (dr) b.innerHTML = hd + `<div class="pads">${PADS.map((_, i) => `<button data-pl="${i}">${padName(t.inst, i)}</button>`).join('')}</div>`;
  else if (K.mode === 'chords') b.innerHTML = hd + `<div class="pads ch7">${chords().map((c, i) => `<button data-pl="${c.p.join()}"><span>${c.n}</span><small>${['בית', 'רך', 'חולמני', 'פתוח', 'מתח', 'עצוב', 'מתוח'][i]}</small></button>`).join('')}</div>`;
  else {
    const o = isPhone() && innerWidth < 760 ? 1 : 2, n0 = 12 * (K.oct + 1), w = [], k = []; for (let p = n0; p <= n0 + 12 * o; p++) [1, 3, 6, 8, 10].includes(p % 12) ? k.push([p, w.length]) : w.push(p);
    b.innerHTML = hd + `<div class="keys">${w.map(p => `<div class="w ${inScale(p) ? 'sc' : ''}" data-pl="${p}">${pcName(p)}</div>`).join('')}${k.map(([p, i]) => `<div class="k ${inScale(p) ? 'sc' : ''}" data-pl="${p}" style="left:${(i - .3) / w.length * 100}%;width:${.6 / w.length * 100}%"></div>`).join('')}</div>`;
  }
}
function chords() { return SCALES[P.scale].s.map((_, i) => { const base = 12 * (K.oct - 4), p = [0, 2, 4].map(k => deg(P, i + k) + base), a = p[1] - p[0], c = p[2] - p[0]; return { p: [p[0] - 12, ...p], n: pcName(p[0]) + (a === 3 && c === 6 ? ' מוקטן' : c === 8 ? ' מוגדל' : a === 3 ? ' מינור' : ' מז׳ור') }; }); }
// תופים אלקטרוניים שולחים מספרי תו לפי התקן, וכאן הם מתורגמים לפדים
const GM = { 35: 0, 36: 0, 38: 1, 40: 1, 39: 2, 42: 3, 44: 3, 46: 4, 41: 5, 43: 5, 45: 5, 47: 6, 48: 6, 50: 6, 37: 7, 49: 8, 51: 8, 52: 8, 55: 8, 57: 8, 53: 9, 54: 9, 69: 9, 70: 9, 82: 9 };
const midiP = p => curTrack()?.type === 'drums' ? GM[p] ?? p % 12 % 10 : p, SUS = { on: false, held: new Map(), down: new Map() };
function onMidi([s, p, v]) {
  const c = s & 240; if (c === 144 && v) { const q = midiP(p); SUS.held.delete(p); SUS.down.set(p, q); hit(q, v / 127); }
  else if (c === 128 || c === 144) { const q = SUS.down.get(p) ?? midiP(p); SUS.down.delete(p); if (SUS.on) SUS.held.set(p, q); else lift(q); }
  else if (c === 176 && p === 64) { SUS.on = v >= 64; if (!SUS.on) { SUS.held.forEach(q => lift(q)); SUS.held.clear(); } }
  else if (c === 176 && (p === 120 || p === 123)) { [...SUS.held.values(), ...SUS.down.values()].forEach(q => lift(q)); SUS.held.clear(); SUS.down.clear(); }
}
function hit(v, vel = .8) { const t = curTrack(); if (!t || t.type === 'audio') return; String(v).split(',').forEach(p => E.noteOn(t, +p, vel)); F.note = (F.note || 0) + 1; $(`[data-pl="${v}"]`)?.classList.add('dn'); }
function lift(v) { String(v).split(',').forEach(p => E.noteOff(+p)); $(`[data-pl="${v}"]`)?.classList.remove('dn'); }
function playDown(e, el) {
  e.preventDefault(); try { el.releasePointerCapture(e.pointerId); } catch (x) { } const id = e.pointerId; let cur = el.dataset.pl; hit(cur); const slide = !!el.closest('.keys');
  const m = q => { if (q.pointerId !== id || !slide) return; const n = document.elementFromPoint(q.clientX, q.clientY)?.closest('.keys [data-pl]')?.dataset.pl; if (n && n !== cur) { lift(cur); cur = n; hit(n); } };
  const u = q => { if (q.pointerId !== id) return; lift(cur); removeEventListener('pointermove', m); removeEventListener('pointerup', u); removeEventListener('pointercancel', u); }; addEventListener('pointermove', m); addEventListener('pointerup', u); addEventListener('pointercancel', u);
}
function keyPlay(e, dn) {
  const t = curTrack(); if (S.tab !== 'play' || !t || t.type === 'audio' || (isPhone() && S.view !== 'panel')) return false; let v = null; const num = /^Digit(\d)$/.exec(e.code);
  if (t.type === 'drums') { if (num) v = String((+num[1] + 9) % 10); } else if (K.mode === 'chords') { if (num && +num[1] >= 1 && +num[1] <= 7) v = chords()[num[1] - 1].p.join(); } else { const i = KMAP.indexOf(e.code); if (i >= 0) v = String(12 * (K.oct + 1) + i); }
  if (dn) { if (v == null) return false; if (!e.repeat && !K.down.has(e.code)) { K.down.set(e.code, v); hit(v); } return true; }
  if (K.down.has(e.code)) { lift(K.down.get(e.code)); K.down.delete(e.code); } return true;
}
