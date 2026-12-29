'use strict';
// ציר הזמן, ספריית המקטעים ולוח הלימוד
const peakCache = new WeakMap();
function peaks(b) {
  let p = peakCache.get(b); if (p) return p; p = new Float32Array(Math.ceil(b.length / 256));
  for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < p.length; i++) { let m = p[i]; for (let j = i * 256, e = Math.min(b.length, j + 256); j < e; j += 2) { const a = Math.abs(d[j]); if (a > m) m = a; } p[i] = m; } }
  peakCache.set(b, p); return p;
}
function fit(cv, w, h) { const r = Math.min(2, devicePixelRatio || 1), W = Math.max(1, Math.min(4000, Math.round(w * r))), Hh = Math.max(1, Math.round(h * r)); cv.width = W; cv.height = Hh; const g = cv.getContext('2d'); g.scale(W / w, Hh / h); return g; }
function drawWave(g, cl, w, h, col) {
  const b = BUFS.get(cl.buf); if (!b) return; g.fillStyle = col; const p = peaks(b), k = b.sampleRate / 256, step = w > 2000 ? 2 : 1;
  for (let x = 0; x < w; x += step) {
    const t0 = x / w * cl.dur, i0 = Math.floor((cl.off + t0) * k), i1 = Math.max(i0 + 1, Math.floor((cl.off + (x + step) / w * cl.dur) * k)); let m = 0; for (let i = i0; i < i1; i++) if (p[i] > m) m = p[i];
    m *= (cl.gain ?? 1) * Math.min(1, cl.fi ? t0 / cl.fi : 1, cl.fo ? (cl.dur - t0) / cl.fo : 1); m = clamp(m, .008, 1); g.fillRect(x, h / 2 - m * h / 2, step, m * h);
  }
}
function drawClip(cv, t, c) {
  const w = clipLen(t, c) * S.ppb, h = isPhone() ? 47 : 51; if (w < 2) return; const g = fit(cv, w, h), W = 'rgba(255,255,255,.88)';
  if (t.type === 'audio') return drawWave(g, c, w, h, W); if (!c.notes.length) return;
  const dr = t.type === 'drums', ps = c.notes.map(n => n.p), lo = dr ? 0 : Math.min(...ps) - 1, hi = dr ? 9 : Math.max(...ps) + 1, rh = Math.max(2, h / (hi - lo + 1));
  for (let k = 0; k * c.pl - (c.po || 0) < c.len; k++) {
    const o = k * c.pl - (c.po || 0); g.globalAlpha = 1; if (o > 0) { g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(o * S.ppb, 0, 1.5, h); } g.fillStyle = W;
    for (const n of c.notes) if (n.s < c.pl) { g.globalAlpha = .4 + .6 * n.v; g.fillRect((o + n.s) * S.ppb, dr ? n.p * rh : (hi - n.p) * rh, Math.max(2, (dr ? .18 : n.l) * S.ppb - 1), Math.max(2, rh - 1)); }
  }
}
const totalBeats = () => Math.max(64, Math.ceil((songEnd() + 32) / 16) * 16);
function clipHTML(t, c) {
  const a = t.type === 'audio', w = clipLen(t, c) * S.ppb, k = S.ppb / spb();
  return `<div class="clip ${S.clips.has(c.id) ? 'sel' : ''}" data-c="${c.id}" style="left:${c.start * S.ppb}px;width:${w}px"><canvas></canvas><b>${esc(c.name || '')}</b><i class="h l" data-h="l"></i><i class="h r" data-h="r"></i>${a ? `<i class="f" data-h="fi" style="left:${clamp((c.fi || 0) * k, 7, w)}px" data-tip="כניסה הדרגתית (פייד). גררו פנימה"></i><i class="f" data-h="fo" style="left:${clamp(w - (c.fo || 0) * k, 0, w - 7)}px" data-tip="יציאה הדרגתית (פייד). גררו פנימה"></i>` : ''}</div>`;
}
function autoSVG(t) {
  const W = totalBeats() * S.ppb, HH = isPhone() ? 74 : 78, y = v => HH - 6 - v / 1.2 * (HH - 12), a = t.auto || [], pts = a.length ? [[0, y(a[0].v)], ...a.map(p => [p.b * S.ppb, y(p.v)]), [W, y(a[a.length - 1].v)]] : [[0, y(1)], [W, y(1)]];
  return `<svg class="auto" data-auto="${t.id}" data-tip="קו העוצמה: לחיצה מוסיפה נקודה, גרירה מזיזה, לחיצה כפולה מוחקת"><polyline points="${pts.map(p => p.join()).join(' ')}"/>${a.map((p, i) => `<circle data-i="${i}" cx="${p.b * S.ppb}" cy="${y(p.v)}" r="8"/>`).join('')}</svg>`;
}
function renderArr() {
  const el = $('#arr'), B = totalBeats(), sx = el.scrollLeft, sy = el.scrollTop, ev = S.ppb < 9 ? 4 : S.ppb < 16 ? 2 : 1, lp = P.loop;
  let r = ''; for (let i = 0; i < B / 4; i += ev) r += `<span style="left:${i * 4 * S.ppb}px">${i + 1}</span>`;
  el.innerHTML = `<div class="in" style="--ppb:${S.ppb}px;width:calc(var(--hw) + ${B * S.ppb}px)"><div class="ruler"><div class="corner mut" dir="rtl">${P.tracks.length} ערוצים</div><div class="rlane" data-tip="לחיצה מעבירה את הסמן. הפס למעלה הוא אזור הלולאה"><div class="lp ${lp.on ? 'on' : ''}" style="left:${lp.start * S.ppb}px;width:${(lp.end - lp.start) * S.ppb}px"><i data-h="l"></i><i data-h="r"></i></div>${r}<i class="phr"></i></div></div>` +
    P.tracks.map(t => `<div class="trow ${t.id === S.track ? 'sel' : ''} ${audible(t) ? '' : 'dim'}" data-t="${t.id}" style="--c:${t.color}"><div class="thead" data-a="seltrack"><i class="col"></i><div class="nm">${ic(TI[t.type])}<span>${esc(t.name)}</span></div><div class="ms"><button class="mb m" data-a="mute" aria-pressed="${t.mute}" aria-label="השתקה" data-tip="ש: השתקת הערוץ">ש</button><button class="mb s" data-a="solo" aria-pressed="${t.solo}" aria-label="סולו" data-tip="ל: לשמוע רק את הערוץ הזה">ל</button><button class="mb tm" data-a="trackmenu" aria-label="אפשרויות ערוץ" data-tip="אפשרויות: שם, צבע, כלי, אוטומציה, מחיקה">${ic('more')}</button></div><div class="vl"><input type="range" min="0" max="1.25" step="0.01" value="${t.vol}" data-vol="${t.id}" aria-label="עוצמת ${esc(t.name)}" data-tip="עוצמת הערוץ"><div class="meter" style="width:52px" data-m="${t.id}"><i></i></div></div></div><div class="lane">${t.clips.map(c => clipHTML(t, c)).join('')}${t.showAuto ? autoSVG(t) : ''}</div></div>`).join('') +
    `<div class="addrow">${btn('addtrack', 'plus', 'ערוץ חדש')}${btn('import', 'file', 'ייבוא קובץ שמע')}</div><i id="ph"></i></div>`;
  P.tracks.forEach(t => t.clips.forEach(c => { const n = $(`[data-c="${c.id}"] canvas`, el); if (n) drawClip(n, t, c); }));
  el.scrollLeft = sx; el.scrollTop = sy; placeHead(true); renderBar();
}
function renderBar() {
  const n = S.clips.size, s = selClip(), t = curTrack();
  $('#bar').innerHTML = btn('addtrack', 'plus', 'ערוץ חדש') + `<select id="snap" aria-label="הצמדה לרשת" data-tip="הצמדה: לאן קטעים נצמדים כשגוררים">${[[4, 'הצמדה: תיבה'], [1, 'הצמדה: פעימה'], [.25, 'הצמדה: 1/16'], [0, 'בלי הצמדה']].map(([v, x]) => `<option value="${v}" ${S.snap === v ? 'selected' : ''}>${x}</option>`).join('')}</select>` + ib('zout', 'minus', 'הקטנת התצוגה') + ib('zin', 'plus', 'הגדלת התצוגה') + '<i class="sep"></i>' +
    (n && s ? btn('split', 'cut', 'חיתוך', '', 'data-tip="חותך את הקטע במקום שבו עומד הסמן (S)"') + btn('dup', 'copy', 'שכפול', '', 'data-tip="שכפול הקטע (Ctrl+D)"') + btn('delclip', 'trash', 'מחיקה', '', 'data-tip="מחיקת הקטע (Delete)"') + btn('copyclip', 'copy', 'העתקה', '', 'data-tip="העתקה (Ctrl+C)"') + (n === 1 ? btn('openclip', 'edit', s.t.type === 'audio' ? 'עריכת שמע' : 'עריכת תווים') : '') : t && t.type !== 'audio' ? btn('newclip', 'plus', 'קטע ריק בסמן') : `<span class="mut">${P.tracks.length ? 'בחרו קטע כדי לערוך אותו' : 'הוסיפו ערוץ כדי להתחיל'}</span>`) + (S.cb ? btn('pasteclip', 'file', 'הדבקה בסמן', '', 'data-tip="הדבקה במקום הסמן (Ctrl+V)"') : '');
}
let lastHead = -1;
function placeHead(force) {
  const x = (E.ctx ? E.pos() : 0) * S.ppb; if (!force && x === lastHead) return; lastHead = x; const h = $('#ph'); if (!h) return;
  const hw = $('.corner').offsetWidth; h.style.transform = `translateX(${hw + x}px)`; $('.phr').style.transform = `translateX(${x}px)`;
  if (E.playing && !force && !dragging) { const a = $('#arr'), v = a.clientWidth - hw; if (v > 0 && (x > a.scrollLeft + v - 40 || x < a.scrollLeft)) a.scrollLeft = Math.max(0, x - 60); }
}

/* ---------- אינטראקציה ---------- */
function selectClip(id, add) {
  const f = findClip(id); if (!f) return; if (add) { S.clips.has(id) ? S.clips.delete(id) : S.clips.add(id); } else S.clips = new Set([id]); S.track = f.t.id; S.fxt = 'track';
  $$('.clip').forEach(c => c.classList.toggle('sel', S.clips.has(c.dataset.c))); $$('.trow').forEach(r => r.classList.toggle('sel', r.dataset.t === S.track)); renderBar(); renderPanel();
}
function arrDown(e) {
  if (e.button > 0) return; const el = e.target, touch = e.pointerType === 'touch', lp = el.closest('.lp');
  if (lp) {
    const h = el.dataset.h, o = { ...P.loop };
    return drag(e, dx => { const d = dx / S.ppb, q = v => Math.max(0, Math.round(v)); if (h === 'l') P.loop.start = Math.min(o.end - 1, q(o.start + d)); else if (h === 'r') P.loop.end = Math.max(o.start + 1, q(o.end + d)); else { P.loop.start = q(o.start + d); P.loop.end = P.loop.start + o.end - o.start; } lp.style.left = P.loop.start * S.ppb + 'px'; lp.style.width = (P.loop.end - P.loop.start) * S.ppb + 'px'; }, m => { if (!m) return ACT.loop(); commit(); if (P.loop.on && E.playing && !E.rec) { const p = E.pos(); E.seek(p < P.loop.start || p >= P.loop.end ? P.loop.start : p); } });
  }
  const rl = el.closest('.rlane');
  if (rl) { const f = q => { E.seek(snap(Math.max(0, (q.clientX - rl.getBoundingClientRect().left) / S.ppb))); placeHead(true); clock(); }; f(e); return drag(e, (x, y, q) => { if (!E.playing) f(q); }); }
  const au = el.closest('svg.auto'); if (au) return autoDown(e, au);
  const ce = el.closest('.clip'); if (!ce) return; const id = ce.dataset.c;
  if (touch && !S.clips.has(id)) return;                    // במגע: קודם בוחרים ואז גוררים, כדי שאפשר יהיה לגלול
  const was = S.clips.has(id), add = e.shiftKey || e.ctrlKey || e.metaKey; if (!was) selectClip(id, add);
  const { t, c } = findClip(id), h = el.dataset.h, o = { ...c }, k = spb(), els = [...S.clips].map(i => ({ ...findClip(i), el: $(`[data-c="${i}"]`) })).filter(x => x.c), st = els.map(x => x.c.start); let to = null;
  drag(e, (dx, dy, q) => {
    const d = dx / S.ppb, A = t.type === 'audio';
    if (h === 'l') { const s = clamp(snap(o.start + d), Math.max(0, A ? o.start - o.off / k : o.start - (o.po || 0)), o.start + (A ? o.dur / k : o.len) - .1), x = s - o.start; c.start = s; if (A) { c.off = Math.max(0, o.off + x * k); c.dur = o.dur - x * k; } else { c.po = (o.po || 0) + x; c.len = o.len - x; } }
    else if (h === 'r') { if (A) c.dur = clamp((snap(o.start + o.dur / k + d) - o.start) * k, .05, (BUFS.get(c.buf)?.duration ?? o.dur) - o.off); else c.len = Math.max(.25, snap(o.start + o.len + d) - o.start); }
    else if (h === 'fi') c.fi = clamp(o.fi + d * k, 0, c.dur - c.fo); else if (h === 'fo') c.fo = clamp(o.fo - d * k, 0, c.dur - c.fi);
    else {
      const ds = Math.max(snap(o.start + d) - o.start, -Math.min(...st)); els.forEach((x, i) => { x.c.start = st[i] + ds; x.el.style.left = x.c.start * S.ppb + 'px'; });
      if (els.length === 1) { ce.style.pointerEvents = 'none'; const row = document.elementFromPoint(q.clientX, q.clientY)?.closest('.trow'); ce.style.pointerEvents = ''; $$('.lane.drop').forEach(l => l.classList.remove('drop')); to = null; if (row && row.dataset.t !== t.id) { const T = P.tracks.find(z => z.id === row.dataset.t); if (T.type === t.type) { to = T; $('.lane', row).classList.add('drop'); } } }
      return;
    }
    const w = clipLen(t, c) * S.ppb, fk = S.ppb / k; ce.style.left = c.start * S.ppb + 'px'; ce.style.width = w + 'px';
    if (A) { $('[data-h=fi]', ce).style.left = clamp(c.fi * fk, 7, w) + 'px'; $('[data-h=fo]', ce).style.left = clamp(w - c.fo * fk, 0, w - 7) + 'px'; } drawClip($('canvas', ce), t, c);
  }, m => { if (!m) { if (was && add) selectClip(id, true); else if (was && S.clips.size > 1) selectClip(id); return; } if (to) { t.clips = t.clips.filter(x => x !== c); to.clips.push(c); S.track = to.id; } if (h !== 'fi' && h !== 'fo') els.forEach(x => carve(to || x.t, x.c)); S.clips = new Set([...S.clips].filter(findClip)); commit({ audio: 1 }); });
}
let aTap = [null, 0];
function autoDown(e, svg) {
  const t = P.tracks.find(x => x.id === svg.dataset.auto), r = svg.getBoundingClientRect(), HH = r.height, val = q => ({ b: Math.max(0, snap((q.clientX - r.left) / S.ppb)), v: clamp((HH - 6 - (q.clientY - r.top)) / (HH - 12) * 1.2, 0, 1.2) }), i = e.target.dataset.i; t.auto = t.auto || []; let p;
  const re = () => { const n = $(`[data-auto="${t.id}"]`); if (n) n.outerHTML = autoSVG(t); }, sort = () => t.auto.sort((a, b) => a.b - b.b);
  if (i != null) { p = t.auto[+i]; if (aTap[0] === p && Date.now() - aTap[1] < 380) { t.auto.splice(+i, 1); aTap = [null, 0]; return commit(); } } else { p = val(e); t.auto.push(p); sort(); re(); }
  aTap = [p, Date.now()]; drag(e, (x, y, q) => { Object.assign(p, val(q)); sort(); re(); }, () => commit({ quiet: 1 }));
}

/* ---------- ספרייה ולימוד ---------- */
const glossHTML = q => GLOSS.filter(g => (g[0] + g[1]).toLowerCase().includes(q.toLowerCase())).map(g => `<dt>${g[0]}</dt><dd>${g[1]}</dd>`).join('') || '<dd>לא נמצא מונח כזה.</dd>';
function renderSide() {
  $('#stabs').innerHTML = [['lib', 'lib', 'ספרייה'], ['learn', 'book', 'לימוד']].map(([k, i, n]) => `<button data-a="side" data-k="${k}" aria-selected="${S.side === k}">${ic(i)}${n}</button>`).join('');
  const el = $('#sidebody'), sc = el._k === S.side ? el.scrollTop : 0; el._k = S.side;
  if (S.side === 'lib') {
    const cats = [['drums', 'תופים', 0], ['בס', 'בס', 1], ['אקורדים', 'אקורדים', 3], ['מנגינה', 'מנגינות', 5]], col = COLORS[cats.find(c => c[0] === S.cat)[2]];
    el.innerHTML = `<div class="chips">${cats.map(([k, n, c]) => `<button class="chip" data-a="cat" data-k="${k}" aria-pressed="${S.cat === k}" style="--c:${COLORS[c]}">${n}</button>`).join('')}</div><p class="mut" style="font-size:14px;margin-bottom:8px">הכול מותאם לבד לקצב ולסולם של השיר.</p>` +
      LOOPS.filter(l => S.cat === 'drums' ? l.t === 'drums' : l.g === S.cat).map(l => { const on = E.aud?.i === l.i; return `<div class="loop ${on ? 'on' : ''}" draggable="true" data-l="${l.i}" style="--c:${col}"><button class="pl" data-a="aud" aria-label="האזנה ל${l.n}">${ic(on ? 'pause' : 'play')}</button><div>${l.n}<small>${l.t === 'drums' ? KITS[l.kit].n : INST[l.inst].n}</small></div><button class="ib" data-a="addloop" aria-label="הוספת ${l.n} לשיר" data-tip="הוספה לשיר במקום הסמן">${ic('plus')}</button></div>`; }).join('');
  } else if (S.lesson) {
    const Ls = S.lesson, l = LESSONS[Ls.i], s = l.s[Ls.s], nx = LESSONS[Ls.i + 1];
    el.innerHTML = `<div class="row"><h3>${l.n}</h3><span class="sp"></span>${ib('endlesson', 'x', 'יציאה מהשיעור')}</div>` + (s ? `<div class="step"><h2>${s.t}</h2><p>${s.h}</p><div class="dots">${l.s.map((_, i) => `<i class="${i < Ls.s ? 'y' : ''}"></i>`).join('')}</div></div><div class="row">${btn('showme', '', 'הראו לי איפה', 'pri')}${btn('skipstep', '', 'דילוג על הצעד', 'ghost')}</div>` : `<div class="step"><h2>סיימתם את השיעור</h2><p>${nx ? 'השיעור הבא: ' + nx.n : 'עברתם את כל השיעורים. עכשיו נשאר ליצור.'}</p></div>${nx ? btn('lesson', '', 'לשיעור הבא', 'pri', `data-i="${Ls.i + 1}"`) : ''}`);
  } else el.innerHTML = `<h2 style="margin-bottom:4px">לומדים תוך כדי יצירה</h2><p class="mut" style="margin-bottom:12px">כל שיעור קורה בתוך השיר שלכם, צעד אחר צעד.</p>` + LESSONS.map((l, i) => `<button class="les" data-a="lesson" data-i="${i}"><b>${l.n}</b><small>${l.d}</small>${pref.done?.includes(i) ? '<span class="d">הושלם</span>' : ''}</button>`).join('') + `<h3 style="margin-top:18px">מילון מונחים</h3><input type="search" id="gloss" placeholder="חיפוש מונח" aria-label="חיפוש מונח" style="width:100%;margin-top:8px"><dl id="gl">${glossHTML('')}</dl>`;
  el.scrollTop = sc;
}
const clearHint = () => $$('.hint').forEach(x => x.classList.remove('hint'));
function nextStep() {
  const Ls = S.lesson; Ls.s++; Ls.b = JSON.parse(JSON.stringify(P)); F = {}; clearHint();
  if (!LESSONS[Ls.i].s[Ls.s]) { pref.done = [...new Set([...(pref.done || []), Ls.i])]; savePref(); toast('כל הכבוד, השיעור הושלם'); } else toast('הצעד הבא: ' + LESSONS[Ls.i].s[Ls.s].t, 3500);
  renderSide();
}
function lessonTick() { const Ls = S.lesson, s = Ls && LESSONS[Ls.i].s[Ls.s]; if (!s) return; let ok = false; try { ok = s.ok(Ls.b); } catch (e) { } if (ok) nextStep(); }
