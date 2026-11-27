import { LIFTS, LIFT_NAMES, DAYS, weekLabel, trainingMax, roundWeight, platesPerSide, e1rm, repsToBeat } from './program.js';
import * as S from './store.js';
import { state, save } from './store.js';
import * as T from './timer.js';
import { isBoostcampExport, convertBoostcamp, estimateMaxes } from './boostcamp.js';

const $app = document.getElementById('app');
const $timer = document.getElementById('timer');
const $nav = document.getElementById('nav');
const $dialog = document.getElementById('reps-dialog');
const $toast = document.getElementById('toast');

// ---------- helpers ----------

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtW = (n) => String(+(+n).toFixed(2));
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const fmtDateShort = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '');
const fmtSecs = (s) => {
  s = Math.max(0, Math.round(s));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const dayLifts = (day) => DAYS[day - 1].map((l) => LIFT_NAMES[l]).join(' + ');
const smallestPlate = () => Math.min(...state.settings.plates);
const increment = () => smallestPlate() * 2;

function platesText(weight) {
  const { plates, remainder } = platesPerSide(weight, state.settings.barWeight, state.settings.plates);
  if (!plates.length) return 'empty bar';
  return plates.map(fmtW).join(' · ') + (remainder > 0 ? ` (+${fmtW(remainder)}?)` : '');
}

function toast(msg, ms = 3000) {
  $toast.textContent = msg;
  $toast.classList.add('show');
  clearTimeout(toast.h);
  toast.h = setTimeout(() => $toast.classList.remove('show'), ms);
}

function download(filename, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function nextUndone(w) {
  for (let li = 0; li < w.lifts.length; li++) {
    const si = w.lifts[li].sets.findIndex((s) => !s.done);
    if (si >= 0) return { li, si };
  }
  return null;
}

function setLabel(lift, s) {
  return `${LIFT_NAMES[lift]} ${fmtW(s.weight)} × ${s.reps}${s.amrap ? '+' : ''}`;
}

// ---------- routing ----------

function route() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  return { name: parts[0] || 'home', args: parts.slice(1) };
}

function go(hash) {
  if (location.hash === hash) render();
  else location.hash = hash;
}

// ---------- views ----------

function render() {
  const r = route();
  let view;
  if (!S.currentCycle() && r.name !== 'settings') view = viewNewCycle(true);
  else if (r.name === 'workout') view = viewWorkout(S.getWorkout(r.args[0]));
  else if (r.name === 'preview') view = viewPreview(+r.args[0], +r.args[1]);
  else if (r.name === 'history') view = viewHistory();
  else if (r.name === 'progress') view = viewProgress();
  else if (r.name === 'settings') view = viewSettings();
  else if (r.name === 'new-cycle') view = viewNewCycle(false);
  else view = viewHome();
  $app.innerHTML = view;
  const tab = { home: 'home', preview: 'home', workout: 'home', 'new-cycle': 'home', history: 'history', progress: 'progress', settings: 'settings' }[r.name] || 'home';
  $nav.querySelectorAll('a').forEach((a) => a.classList.toggle('active', a.dataset.tab === tab));
  renderTimer();
  updateWakeLock();
  updateElapsed();
  updateTmPreviews();
  if (r.name === 'settings') setupBookmarklet();
}

function viewHome() {
  const cycle = S.currentCycle();
  const active = S.activeWorkout();
  const progress = S.cycleProgress(cycle);
  const next = S.nextSlot(cycle);
  const complete = S.isCycleComplete(cycle);

  let hero = '';
  if (active) {
    hero = `
      <div class="card hero">
        <div class="eyebrow">In progress</div>
        <h2>${weekLabel(active.week)} · Day ${active.day}</h2>
        <p class="muted">${dayLifts(active.day)} · started ${new Date(active.startedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</p>
        <a class="btn primary block" href="#/workout/${active.id}">Resume workout</a>
      </div>`;
  } else if (complete) {
    hero = `
      <div class="card hero">
        <div class="eyebrow">Cycle ${cycle.number} complete</div>
        <h2>Nice work.</h2>
        <p class="muted">Start the next cycle. Your maxes carry over and you can adjust them first.</p>
        <a class="btn primary block" href="#/new-cycle">Start cycle ${cycle.number + 1}</a>
      </div>`;
  } else if (next) {
    const preview = S.previewWorkout(cycle, next.week, next.day);
    hero = `
      <div class="card hero">
        <div class="eyebrow">Next workout</div>
        <h2>${weekLabel(next.week)} · Day ${next.day}</h2>
        <ul class="plain">
          ${preview.map((l) => {
            const top = l.sets.filter((s) => s.kind === 'main').at(-1);
            return `<li><strong>${LIFT_NAMES[l.lift]}</strong> <span class="muted">top set ${fmtW(top.weight)} × ${top.reps}${top.amrap ? '+' : ''}</span></li>`;
          }).join('')}
        </ul>
        <button class="btn primary block" data-action="start" data-week="${next.week}" data-day="${next.day}">Start workout</button>
        <a class="btn ghost block" href="#/preview/${next.week}/${next.day}">Preview sets</a>
      </div>`;
  }

  const weeks = [...new Set(progress.map((p) => p.week))];
  const grid = weeks.map((wk) => `
    <div class="grid-row">
      <div class="grid-label">${weekLabel(wk)}</div>
      ${progress.filter((p) => p.week === wk).map((p) => {
        const st = p.workout?.status || (next && next.week === p.week && next.day === p.day ? 'next' : 'todo');
        const href = p.workout && p.workout.status !== 'skipped' ? `#/workout/${p.workout.id}` : `#/preview/${p.week}/${p.day}`;
        const icon = { done: '✓', skipped: '–', active: '●', next: '›', todo: '' }[st];
        return `<a class="cell ${st}" href="${href}"><span>D${p.day}</span><span class="cell-icon">${icon}</span></a>`;
      }).join('')}
    </div>`).join('');

  const tmRows = LIFTS.map((l) => `
    <tr><td>${LIFT_NAMES[l]}</td><td class="num">${fmtW(cycle.oneRM[l])}</td>
    <td class="num">${fmtW(trainingMax(cycle.oneRM[l], cycle.tmPercent, increment()))}</td></tr>`).join('');

  return `
    <header class="page-head"><h1>Cycle ${cycle.number}</h1><span class="muted">since ${fmtDateShort(cycle.startedAt)}</span></header>
    ${hero}
    <section class="card">
      <h3>This cycle</h3>
      <div class="grid">${grid}</div>
      <label class="switch-row">
        <span>Include deload week</span>
        <input type="checkbox" data-field="cycle.deload" ${cycle.deload ? 'checked' : ''}>
      </label>
    </section>
    <section class="card">
      <div class="row-between"><h3>Maxes</h3><button class="btn small ghost" data-action="toggle-edit-maxes">Edit</button></div>
      <table class="table"><thead><tr><th>Lift</th><th class="num">1RM</th><th class="num">TM (${cycle.tmPercent}%)</th></tr></thead><tbody>${tmRows}</tbody></table>
      <div id="edit-maxes" hidden>
        ${maxInputs(cycle.oneRM)}
        <p class="muted small">Applies to workouts you haven't started yet.</p>
        <button class="btn primary block" data-action="save-maxes">Save maxes</button>
      </div>
    </section>
    ${!complete ? `<p class="center"><a class="muted small" href="#/new-cycle">End this cycle early and start a new one</a></p>` : ''}
  `;
}

function maxInputs(values) {
  return LIFTS.map((l) => `
    <div class="max-row">
      <label for="max-${l}">${LIFT_NAMES[l]}</label>
      <div class="stepper">
        <button class="btn icon" data-action="bump-max" data-lift="${l}" data-delta="-5" aria-label="minus 5">−</button>
        <input id="max-${l}" type="number" inputmode="decimal" step="2.5" min="0" value="${values?.[l] ?? ''}" data-max="${l}" placeholder="1RM">
        <button class="btn icon" data-action="bump-max" data-lift="${l}" data-delta="5" aria-label="plus 5">+</button>
      </div>
      <span class="muted small tm-preview" data-tm-for="${l}"></span>
    </div>`).join('');
}

function readMaxInputs() {
  const out = {};
  for (const l of LIFTS) {
    const v = parseFloat(document.querySelector(`[data-max="${l}"]`)?.value);
    if (!(v > 0)) return null;
    out[l] = v;
  }
  return out;
}

function updateTmPreviews() {
  const pct = S.currentCycle()?.tmPercent ?? state.settings.tmPercent;
  document.querySelectorAll('[data-max]').forEach((inp) => {
    const v = parseFloat(inp.value);
    const el = document.querySelector(`[data-tm-for="${inp.dataset.max}"]`);
    if (el) el.textContent = v > 0 ? `TM ${fmtW(trainingMax(v, pct, increment()))}` : '';
  });
}

function viewNewCycle(firstRun) {
  const cycle = S.currentCycle();
  // With no cycle yet, fall back to maxes estimated from imported Boostcamp history.
  const est = cycle ? null : estimateMaxes(state.workouts, state.settings.tmPercent, increment());
  const pctFor = { 1: 85, 2: 90, 3: 95 };
  const estNote = est ? `
      <p class="small est-note">Filled in from your latest Boostcamp top sets (${LIFTS.filter((l) => est.basis[l]).map((l) => {
        const b = est.basis[l];
        return `${LIFT_NAMES[l]} ${fmtW(b.weight)} at ${pctFor[b.week]}% on ${fmtDateShort(b.date)}`;
      }).join('; ')}). Check them before starting.</p>` : '';
  return `
    <header class="page-head"><h1>${firstRun ? 'Welcome' : `Start cycle ${(cycle?.number || 0) + 1}`}</h1></header>
    <section class="card">
      ${firstRun
        ? `<p>Enter your current 1-rep max for each lift. Training max is ${state.settings.tmPercent}% of that, rounded down to ${fmtW(increment())} lb, and all set weights are based on the training max.</p>`
        : `<p class="muted">These are your current maxes. Change any you want to adjust before starting.</p>`}
      ${estNote}
      ${maxInputs(cycle?.oneRM ?? est?.maxes)}
      <label class="switch-row">
        <span>Include deload week (week 4)</span>
        <input type="checkbox" id="new-deload">
      </label>
      <button class="btn primary block" data-action="create-cycle">Start cycle</button>
      ${!firstRun ? `<a class="btn ghost block" href="#/">Cancel</a>` : ''}
    </section>
    ${firstRun ? `<p class="center"><a class="muted small" href="#/settings">Settings &amp; import backup</a></p>` : ''}
  `;
}

function viewPreview(week, day) {
  const cycle = S.currentCycle();
  if (!(week >= 1 && day >= 1 && day <= 3)) return viewHome();
  const lifts = S.previewWorkout(cycle, week, day);
  const existing = S.findWorkout(cycle.id, week, day);
  const skipped = existing?.status === 'skipped';
  return `
    <header class="page-head"><a class="back" href="#/">‹</a><h1>${weekLabel(week)} · Day ${day}</h1></header>
    ${skipped ? `<p class="badge-row"><span class="badge">Skipped</span></p>` : ''}
    ${lifts.map((l) => liftCard(null, l, -1)).join('')}
    <div class="actions">
      <button class="btn primary block" data-action="start" data-week="${week}" data-day="${day}">Start workout</button>
      ${skipped
        ? `<button class="btn ghost block" data-action="unskip" data-week="${week}" data-day="${day}">Un-skip</button>`
        : `<button class="btn ghost block" data-action="skip" data-week="${week}" data-day="${day}">Skip this workout</button>`}
    </div>`;
}

function liftCard(w, l, li) {
  const editable = !!w;
  const next = w && w.status === 'active' ? nextUndone(w) : null;
  const groups = [
    ['warmup', 'Warm-up'],
    ['main', w ? 'Main sets' : 'Main sets'],
    ['fsl', 'First Set Last 5×5'],
  ];
  const rest = state.settings.rest[l.lift];
  const body = groups.map(([kind, title]) => {
    const rows = l.sets.map((s, si) => ({ s, si })).filter(({ s }) => s.kind === kind);
    if (!rows.length) return '';
    return `
      <div class="set-group ${kind}">
        <div class="group-title">${title}</div>
        ${rows.map(({ s, si }) => setRow(w, l, li, s, si, next && next.li === li && next.si === si, editable)).join('')}
      </div>`;
  }).join('');
  return `
    <section class="card lift">
      <div class="row-between">
        <h2>${LIFT_NAMES[l.lift]}</h2>
        <span class="muted small">${l.tm != null ? `TM ${fmtW(l.tm)} · rest ${fmtSecs(rest)}` : 'best set only'}</span>
      </div>
      ${body}
    </section>`;
}

function setRow(w, l, li, s, si, isNext, editable) {
  let extra = '';
  if (s.amrap) {
    const exclude = w?.id;
    const best = S.bestE1rm(l.lift, exclude);
    const lastAt = S.bestRepsAt(l.lift, s.weight, exclude);
    if (s.done && s.actual) {
      const prs = w ? S.prsFor(w, l.lift, s) : [];
      extra = `<div class="amrap-info">e1RM <strong>${fmtW(Math.round(e1rm(s.weight, s.actual)))}</strong>${prs.map((p) => ` <span class="pr">${p === 'rep' ? 'Rep PR' : 'e1RM PR'}</span>`).join('')}</div>`;
    } else {
      const bits = [];
      if (best > 0) bits.push(`${repsToBeat(s.weight, best)} reps beats best e1RM (${fmtW(Math.round(best))})`);
      if (lastAt > 0) bits.push(`best here: ${lastAt}`);
      if (bits.length) extra = `<div class="amrap-info muted">${bits.join(' · ')}</div>`;
    }
  }
  const missed = s.done && s.actual < s.reps;
  const btn = editable
    ? `<button class="check ${s.done ? 'done' : ''} ${missed ? 'missed' : ''}" data-action="set" data-li="${li}" data-si="${si}" aria-label="${s.done ? `Edit reps, ${s.actual} done` : 'Complete set'}">${s.done ? s.actual : '✓'}</button>`
    : '';
  return `
    <div class="set ${s.done ? 'is-done' : ''} ${isNext ? 'is-next' : ''} ${s.amrap ? 'is-amrap' : ''}">
      <div class="set-main">
        <div class="set-weight"><span class="w">${fmtW(s.weight)}</span><span class="unit">lb</span> <span class="x">× ${s.reps}${s.amrap ? '+' : ''}</span></div>
        <div class="set-sub muted small">${s.pct != null ? `${s.pct}% · ` : ''}${platesText(s.weight)}</div>
        ${extra}
      </div>
      ${btn}
    </div>`;
}

function viewWorkout(w) {
  if (!w) return `<p class="card">Workout not found. <a href="#/">Home</a></p>`;
  const isActive = w.status === 'active';
  let summary = '';
  if (w.status === 'done') {
    const prs = [];
    w.lifts.forEach((l) => l.sets.forEach((s) => S.prsFor(w, l.lift, s).forEach((p) => prs.push(`${LIFT_NAMES[l.lift]} ${p === 'rep' ? 'rep PR' : 'e1RM PR'}: ${fmtW(s.weight)} × ${s.actual}`))));
    summary = `
      <section class="card hero">
        <div class="eyebrow">Completed ${fmtDate(w.finishedAt)}</div>
        ${prs.length ? `<ul class="plain">${prs.map((p) => `<li>🏆 ${esc(p)}</li>`).join('')}</ul>` : '<p class="muted">Tap any set to correct the reps.</p>'}
      </section>`;
  }
  return `
    <header class="page-head">
      <a class="back" href="${isActive ? '#/' : '#/history'}">‹</a>
      <h1>${weekLabel(w.week)} · Day ${w.day}</h1>
      ${isActive ? `<span class="muted" data-elapsed="${w.startedAt}"></span>` : `<span class="muted">${w.source ? `From ${esc(w.source)}` : `Cycle ${w.cycleNumber}`}</span>`}
    </header>
    ${summary}
    ${w.lifts.map((l, li) => liftCard(w, l, li)).join('')}
    <section class="card">
      <label class="field"><span>Bodyweight (lb)</span>
        <input type="number" inputmode="decimal" step="0.1" data-field="workout.bodyweight" value="${w.bodyweight ?? ''}"></label>
      <label class="field"><span>Notes</span>
        <textarea rows="3" data-field="workout.notes" placeholder="How did it feel?">${esc(w.notes)}</textarea></label>
    </section>
    <div class="actions">
      ${isActive ? `<button class="btn primary block" data-action="finish">Finish workout</button>` : ''}
      <button class="btn danger-ghost block" data-action="delete-workout">${isActive ? 'Discard workout' : 'Delete workout'}</button>
    </div>`;
}

function viewHistory() {
  const done = state.workouts.filter((w) => w.status === 'done').sort((a, b) => (a.finishedAt < b.finishedAt ? 1 : -1));
  if (!done.length) return `<header class="page-head"><h1>History</h1></header><p class="card muted">No finished workouts yet.</p>`;
  return `
    <header class="page-head"><h1>History</h1></header>
    ${done.map((w) => {
      const amraps = [];
      let hasPR = false;
      w.lifts.forEach((l) => l.sets.forEach((s) => {
        if (s.amrap && s.done) {
          amraps.push(`${LIFT_NAMES[l.lift]} ${fmtW(s.weight)}×${s.actual}`);
          if (S.prsFor(w, l.lift, s).length) hasPR = true;
        }
      }));
      return `
        <a class="card history-item" href="#/workout/${w.id}">
          <div class="row-between"><strong>${fmtDate(w.finishedAt)}</strong><span class="muted small">${w.source ? esc(w.source) : `C${w.cycleNumber}`} · ${weekLabel(w.week)} · D${w.day}</span></div>
          <div class="muted small">${amraps.length ? esc(amraps.join(' · ')) : dayLifts(w.day)}${hasPR ? ' 🏆' : ''}${w.bodyweight ? ` · BW ${fmtW(w.bodyweight)}` : ''}</div>
          ${w.notes ? `<div class="small note">${esc(w.notes)}</div>` : ''}
        </a>`;
    }).join('')}`;
}

function chartSVG(points, tmPoints) {
  const W = 320, H = 140, P = { l: 36, r: 8, t: 10, b: 20 };
  const all = [...points, ...tmPoints];
  if (!all.length) return '';
  const xs = all.map((p) => +new Date(p.date));
  const ys = all.map((p) => p.y);
  let x0 = Math.min(...xs), x1 = Math.max(...xs);
  if (x0 === x1) { x0 -= 86400000; x1 += 86400000; }
  let y0 = Math.floor((Math.min(...ys) - 5) / 10) * 10, y1 = Math.ceil((Math.max(...ys) + 5) / 10) * 10;
  const X = (d) => P.l + ((+new Date(d) - x0) / (x1 - x0)) * (W - P.l - P.r);
  const Y = (v) => H - P.b - ((v - y0) / (y1 - y0)) * (H - P.t - P.b);
  const line = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.date).toFixed(1)},${Y(p.y).toFixed(1)}`).join('');
  const tmPath = tmPoints.length ? `<path d="${line(tmPoints)}" class="tm-line"/>` : '';
  return `
    <svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Estimated 1RM over time">
      <line x1="${P.l}" x2="${W - P.r}" y1="${Y(y0)}" y2="${Y(y0)}" class="axis"/>
      <line x1="${P.l}" x2="${W - P.r}" y1="${Y(y1)}" y2="${Y(y1)}" class="grid"/>
      <text x="${P.l - 4}" y="${Y(y1) + 4}" class="lbl" text-anchor="end">${y1}</text>
      <text x="${P.l - 4}" y="${Y(y0)}" class="lbl" text-anchor="end">${y0}</text>
      <text x="${P.l}" y="${H - 4}" class="lbl">${fmtDateShort(new Date(x0).toISOString())}</text>
      <text x="${W - P.r}" y="${H - 4}" class="lbl" text-anchor="end">${fmtDateShort(new Date(x1).toISOString())}</text>
      ${tmPath}
      ${points.length ? `<path d="${line(points)}" class="e1-line"/>` : ''}
      ${points.map((p) => `<circle cx="${X(p.date).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="3" class="e1-dot"><title>${fmtDateShort(p.date)}: ${p.label}</title></circle>`).join('')}
    </svg>`;
}

function viewProgress() {
  const cards = LIFTS.map((lift) => {
    const hist = S.amrapHistory(lift);
    const pts = hist.map((h) => ({ date: h.date, y: Math.round(h.e1rm), label: `${fmtW(h.weight)}×${h.reps} → ${Math.round(h.e1rm)}` }));
    const tm = state.cycles.map((c) => ({ date: c.startedAt, y: trainingMax(c.oneRM[lift], c.tmPercent, increment()) }));
    if (tm.length) tm.push({ date: new Date().toISOString(), y: tm.at(-1).y });
    const best = hist.reduce((b, h) => (h.e1rm > (b?.e1rm || 0) ? h : b), null);
    const recent = hist.slice(-5).reverse();
    return `
      <section class="card">
        <div class="row-between"><h2>${LIFT_NAMES[lift]}</h2>${best ? `<span class="small">Best e1RM <strong>${Math.round(best.e1rm)}</strong></span>` : ''}</div>
        ${hist.length ? chartSVG(pts, tm) + `<div class="legend small muted"><span class="key e1"></span>e1RM <span class="key tm"></span>Training max</div>` : '<p class="muted small">Log an AMRAP set to see progress.</p>'}
        ${recent.length ? `<table class="table small"><tbody>${recent.map((h) => `<tr><td>${fmtDateShort(h.date)}</td><td>${fmtW(h.weight)} × ${h.reps}</td><td class="num">${Math.round(h.e1rm)}</td></tr>`).join('')}</tbody></table>` : ''}
      </section>`;
  }).join('');
  return `<header class="page-head"><h1>Progress</h1></header>${cards}`;
}

const PLATE_OPTIONS = [55, 45, 35, 25, 15, 10, 5, 2.5, 1.25];

function viewSettings() {
  const st = state.settings;
  const restRow = (key, label, val) => `
    <div class="max-row">
      <label>${label}</label>
      <div class="stepper">
        <button class="btn icon" data-action="bump-rest" data-key="${key}" data-delta="-15">−</button>
        <output class="rest-val">${fmtSecs(val)}</output>
        <button class="btn icon" data-action="bump-rest" data-key="${key}" data-delta="15">+</button>
      </div>
    </div>`;
  const notifSupported = 'Notification' in window;
  return `
    <header class="page-head"><h1>Settings</h1></header>
    <section class="card">
      <h3>Rest timer</h3>
      ${LIFTS.map((l) => restRow(l, LIFT_NAMES[l], st.rest[l])).join('')}
      ${restRow('warmup', 'Warm-up sets', st.warmupRest)}
      <label class="switch-row"><span>Sound</span><input type="checkbox" data-field="settings.sound" ${st.sound ? 'checked' : ''}></label>
      <label class="switch-row"><span>Vibrate</span><input type="checkbox" data-field="settings.vibrate" ${st.vibrate ? 'checked' : ''}></label>
      ${notifSupported ? `<label class="switch-row"><span>Notification if app is in background<br><span class="muted small">Best effort; keep the screen on for reliable alerts.</span></span><input type="checkbox" data-field="settings.notify" ${st.notify ? 'checked' : ''}></label>` : ''}
      <button class="btn ghost block" data-action="test-beep">Test alert</button>
    </section>
    <section class="card">
      <h3>Program</h3>
      <label class="switch-row"><span>Warm-up sets (40/50/60%)</span><input type="checkbox" data-field="settings.warmups" ${st.warmups ? 'checked' : ''}></label>
      <label class="field"><span>Training max % of 1RM <span class="muted small">(applies to new cycles)</span></span>
        <input type="number" inputmode="numeric" min="50" max="100" step="1" data-field="settings.tmPercent" value="${st.tmPercent}"></label>
    </section>
    <section class="card">
      <h3>Equipment</h3>
      <label class="field"><span>Bar weight (lb)</span>
        <input type="number" inputmode="decimal" step="0.5" data-field="settings.barWeight" value="${st.barWeight}"></label>
      <div class="field"><span>Plates available (pairs)</span>
        <div class="chips">${PLATE_OPTIONS.map((p) => `<label class="chip"><input type="checkbox" data-plate="${p}" ${st.plates.includes(p) ? 'checked' : ''}><span>${p}</span></label>`).join('')}</div>
        <span class="muted small">Weights round to ${fmtW(increment())} lb (2 × smallest plate).</span>
      </div>
    </section>
    <section class="card">
      <h3>Import from Boostcamp</h3>
      <p class="muted small">Copies the best set of each squat, bench, deadlift and press from your Boostcamp history (that's your AMRAP set) so PRs and charts include it. Works from a desktop browser:</p>
      <ol class="small steps">
        <li>Drag this button to your bookmarks bar: <a class="btn small bookmarklet" id="bc-bookmarklet" href="#" title="Drag me to your bookmarks bar">531 Boostcamp export</a>
          <br><span class="muted">or <button class="linklike" data-action="copy-bc-script">copy the script</button> and paste it into the browser console.</span></li>
        <li>Log in at <a href="https://www.boostcamp.app/history" target="_blank" rel="noopener">boostcamp.app/history</a> and click the bookmark. It walks back through the calendar and downloads <code>boostcamp-history.json</code>.</li>
        <li>Get that file to this device and import it here. It's added to your history; nothing is replaced, and re-importing skips duplicates.</li>
      </ol>
      <button class="btn ghost block" data-action="import-json">Import Boostcamp file…</button>
    </section>
    <section class="card">
      <h3>Data</h3>
      <p class="muted small">Everything is stored only on this device. Export a backup now and then.</p>
      <button class="btn ghost block" data-action="export-json">Export backup (JSON)</button>
      <button class="btn ghost block" data-action="export-csv">Export sets (CSV)</button>
      <button class="btn ghost block" data-action="import-json">Import backup…</button>
      <input type="file" id="import-file" accept="application/json,.json" hidden>
      <p class="muted small" id="persist-status"></p>
    </section>
    <section class="card">
      <button class="btn danger-ghost block" data-action="reset">Erase all data</button>
    </section>
    <p class="center muted small">5/3/1 Tracker</p>`;
}

// ---------- timer bar ----------

function renderTimer() {
  const t = state.timer;
  if (!t) {
    $timer.hidden = true;
    document.body.classList.remove('has-timer');
    return;
  }
  const rem = T.remainingMs() / 1000;
  const over = rem <= 0;
  $timer.hidden = false;
  document.body.classList.add('has-timer');
  $timer.classList.toggle('over', over);
  const pct = over ? 100 : 100 * (1 - rem / t.duration);
  $timer.innerHTML = `
    <div class="timer-bar" style="width:${pct}%"></div>
    <div class="timer-inner">
      <button class="btn icon" data-action="timer-adjust" data-delta="-15">−15</button>
      <div class="timer-mid">
        <div class="timer-time">${over ? 'GO' : fmtSecs(Math.ceil(rem))}</div>
        <div class="timer-label">${t.label ? `Next: ${esc(t.label)}` : 'Rest'}</div>
      </div>
      <button class="btn icon" data-action="timer-adjust" data-delta="15">+15</button>
      <button class="btn icon" data-action="timer-stop" aria-label="Dismiss timer">✕</button>
    </div>`;
}
T.setTickHandler(renderTimer);

function updateElapsed() {
  document.querySelectorAll('[data-elapsed]').forEach((el) => {
    el.textContent = fmtSecs((Date.now() - new Date(el.dataset.elapsed)) / 1000);
  });
}
setInterval(updateElapsed, 1000);

// ---------- wake lock ----------

let wakeLock = null;
async function updateWakeLock() {
  const want = route().name === 'workout' && S.activeWorkout() && document.visibilityState === 'visible';
  if (want && !wakeLock && 'wakeLock' in navigator) {
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } catch {}
  } else if (!want && wakeLock) {
    wakeLock.release().catch(() => {});
    wakeLock = null;
  }
}
document.addEventListener('visibilitychange', () => {
  updateWakeLock();
  if (document.visibilityState === 'visible') renderTimer();
});

// ---------- reps dialog ----------

let dialogCtx = null;

function openRepsDialog(w, li, si) {
  const l = w.lifts[li];
  const s = l.sets[si];
  dialogCtx = { w, li, si, reps: s.done ? s.actual : s.reps };
  const best = s.amrap ? S.bestE1rm(l.lift, w.id) : 0;
  $dialog.innerHTML = `
    <form method="dialog">
      <h2>${LIFT_NAMES[l.lift]} ${fmtW(s.weight)} lb</h2>
      <p class="muted">Target ${s.reps}${s.amrap ? '+ (as many as possible)' : ''}${best ? ` · ${repsToBeat(s.weight, best)} beats best e1RM` : ''}</p>
      <div class="big-stepper">
        <button type="button" class="btn icon big" data-dlg="-1">−</button>
        <output id="dlg-reps">${dialogCtx.reps}</output>
        <button type="button" class="btn icon big" data-dlg="1">+</button>
      </div>
      <p class="center muted" id="dlg-e1rm"></p>
      <div class="dialog-actions">
        <button type="button" class="btn primary block" data-dlg="save">${s.done ? 'Save' : 'Done'}</button>
        ${s.done ? `<button type="button" class="btn ghost block" data-dlg="undo">Mark not done</button>` : ''}
        <button type="button" class="btn ghost block" data-dlg="cancel">Cancel</button>
      </div>
    </form>`;
  updateDialog();
  $dialog.showModal();
}

function updateDialog() {
  const { w, li, si, reps } = dialogCtx;
  const s = w.lifts[li].sets[si];
  $dialog.querySelector('#dlg-reps').textContent = reps;
  $dialog.querySelector('#dlg-e1rm').textContent = s.amrap && reps > 0 ? `e1RM ${Math.round(e1rm(s.weight, reps))}` : '';
}

$dialog.addEventListener('click', (e) => {
  const b = e.target.closest('[data-dlg]');
  if (!b) {
    if (e.target === $dialog) $dialog.close(); // backdrop tap
    return;
  }
  const a = b.dataset.dlg;
  if (a === '1' || a === '-1') {
    dialogCtx.reps = Math.max(0, dialogCtx.reps + +a);
    updateDialog();
    return;
  }
  const { w, li, si, reps } = dialogCtx;
  const s = w.lifts[li].sets[si];
  $dialog.close();
  if (a === 'save') {
    const wasDone = s.done;
    completeSet(w, li, si, reps, !wasDone);
  } else if (a === 'undo') {
    s.done = false;
    s.actual = null;
    save();
    render();
  }
});

function completeSet(w, li, si, reps, startRest) {
  const l = w.lifts[li];
  const s = l.sets[si];
  s.done = true;
  s.actual = reps;
  save();
  if (s.amrap) {
    const prs = S.prsFor(w, l.lift, s);
    if (prs.length) toast(`🏆 ${prs.map((p) => (p === 'rep' ? 'Rep PR' : 'e1RM PR')).join(' + ')}! ${LIFT_NAMES[l.lift]} ${fmtW(s.weight)} × ${reps}`, 4500);
  }
  if (startRest && w.status === 'active') {
    const nx = nextUndone(w);
    if (nx) {
      const ns = w.lifts[nx.li].sets[nx.si];
      const secs = s.kind === 'warmup' ? state.settings.warmupRest : state.settings.rest[l.lift];
      T.startTimer(secs, setLabel(w.lifts[nx.li].lift, ns));
    } else {
      T.stopTimer();
      toast('All sets done. Finish the workout when ready.');
    }
  }
  render();
}

// ---------- events ----------

document.addEventListener('pointerdown', T.onUserGesture, { capture: true });

document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const a = el.dataset.action;
  const cycle = S.currentCycle();
  const r = route();

  switch (a) {
    case 'start': {
      const active = S.activeWorkout();
      const wk = +el.dataset.week, dy = +el.dataset.day;
      if (active && !(active.cycleId === cycle.id && active.week === wk && active.day === dy)) {
        if (!confirm(`You have a workout in progress (${weekLabel(active.week)} · Day ${active.day}). Start this one anyway? The other stays in progress.`)) return;
      }
      const w = S.startWorkout(cycle, wk, dy);
      go(`#/workout/${w.id}`);
      break;
    }
    case 'skip':
      S.skipWorkout(cycle, +el.dataset.week, +el.dataset.day);
      go('#/');
      break;
    case 'unskip':
      S.unskipWorkout(cycle, +el.dataset.week, +el.dataset.day);
      render();
      break;
    case 'set': {
      const w = S.getWorkout(r.args[0]);
      const li = +el.dataset.li, si = +el.dataset.si;
      const s = w.lifts[li].sets[si];
      if (!s.done && !s.amrap) completeSet(w, li, si, s.reps, true);
      else openRepsDialog(w, li, si);
      break;
    }
    case 'finish': {
      const w = S.getWorkout(r.args[0]);
      const left = w.lifts.reduce((n, l) => n + l.sets.filter((s) => !s.done && s.kind !== 'warmup').length, 0);
      if (left && !confirm(`${left} working set${left > 1 ? 's' : ''} not marked done. Finish anyway?`)) return;
      S.finishWorkout(w);
      render();
      window.scrollTo(0, 0);
      if (S.isCycleComplete()) toast(`Cycle ${cycle.number} complete! Start the next one from Today.`, 5000);
      break;
    }
    case 'delete-workout': {
      const w = S.getWorkout(r.args[0]);
      if (!confirm(w.status === 'active' ? 'Discard this workout? Logged sets will be lost.' : 'Delete this workout from history?')) return;
      if (w.status === 'active') T.stopTimer();
      S.deleteWorkout(w);
      go(w.status === 'active' ? '#/' : '#/history');
      break;
    }
    case 'timer-adjust':
      T.adjustTimer(+el.dataset.delta);
      renderTimer();
      break;
    case 'timer-stop':
      T.stopTimer();
      renderTimer();
      break;
    case 'toggle-edit-maxes': {
      const box = document.getElementById('edit-maxes');
      box.hidden = !box.hidden;
      updateTmPreviews();
      break;
    }
    case 'bump-max': {
      const inp = document.querySelector(`[data-max="${el.dataset.lift}"]`);
      const v = parseFloat(inp.value) || 0;
      inp.value = Math.max(0, v + +el.dataset.delta);
      updateTmPreviews();
      break;
    }
    case 'save-maxes': {
      const vals = readMaxInputs();
      if (!vals) return toast('Enter a 1RM for every lift.');
      cycle.oneRM = vals;
      save();
      render();
      toast('Maxes updated.');
      break;
    }
    case 'create-cycle': {
      const vals = readMaxInputs();
      if (!vals) return toast('Enter a 1RM for every lift.');
      const active = S.activeWorkout();
      if (active && !confirm('A workout is still in progress. It will stay in the old cycle. Continue?')) return;
      S.startCycle(vals, document.getElementById('new-deload').checked);
      navigator.storage?.persist?.();
      go('#/');
      break;
    }
    case 'bump-rest': {
      const k = el.dataset.key, d = +el.dataset.delta;
      if (k === 'warmup') state.settings.warmupRest = Math.max(0, state.settings.warmupRest + d);
      else state.settings.rest[k] = Math.max(0, state.settings.rest[k] + d);
      save();
      el.parentElement.querySelector('output').textContent = fmtSecs(k === 'warmup' ? state.settings.warmupRest : state.settings.rest[k]);
      break;
    }
    case 'test-beep':
      T.testBeep();
      break;
    case 'export-json':
      download(`531-backup-${new Date().toISOString().slice(0, 10)}.json`, S.exportJSON(), 'application/json');
      break;
    case 'export-csv':
      download(`531-sets-${new Date().toISOString().slice(0, 10)}.csv`, toCSV(), 'text/csv');
      break;
    case 'copy-bc-script':
      try {
        bcScript = bcScript || await (await fetch('tools/boostcamp-export.js')).text();
        await navigator.clipboard.writeText(bcScript);
        toast('Script copied. Paste it into the console on boostcamp.app/history.');
      } catch {
        toast('Could not copy the script.');
      }
      break;
    case 'import-json':
      document.getElementById('import-file').click();
      break;
    case 'reset':
      if (confirm('Erase ALL workouts, cycles and settings on this device?') && confirm('Really erase everything? This cannot be undone.')) {
        T.stopTimer();
        S.replaceState({});
        go('#/');
      }
      break;
  }
});

document.addEventListener('input', (e) => {
  if (e.target.matches('[data-max]')) updateTmPreviews();
});

document.addEventListener('change', async (e) => {
  const el = e.target;
  if (el.id === 'import-file') return importFile(el.files[0]);
  if (el.dataset.plate) {
    const plates = [...document.querySelectorAll('[data-plate]')].filter((c) => c.checked).map((c) => +c.dataset.plate);
    if (!plates.length) { el.checked = true; return toast('Keep at least one plate.'); }
    state.settings.plates = plates;
    save();
    render();
    return;
  }
  const f = el.dataset.field;
  if (!f) return;
  const val = el.type === 'checkbox' ? el.checked : el.type === 'number' ? (el.value === '' ? null : parseFloat(el.value)) : el.value;
  const [scope, key] = f.split('.');
  if (scope === 'settings') {
    if (key === 'notify' && val && 'Notification' in window && Notification.permission !== 'granted') {
      const p = await Notification.requestPermission();
      if (p !== 'granted') { el.checked = false; return toast('Notifications were not allowed.'); }
    }
    if (val === null) return;
    state.settings[key] = val;
    save();
    if (key === 'barWeight') render();
  } else if (scope === 'workout') {
    const w = S.getWorkout(route().args[0]);
    w[key] = val;
    save();
  } else if (scope === 'cycle') {
    const c = S.currentCycle();
    if (key === 'deload' && !val && S.workoutsForCycle(c.id).some((w) => w.week === 4)) {
      el.checked = true;
      return toast('Deload week already has logged workouts.');
    }
    c[key] = val;
    save();
    render();
  }
});

function toCSV() {
  const rows = [['date', 'cycle', 'week', 'day', 'lift', 'kind', 'set', 'weight', 'target_reps', 'amrap', 'reps_done', 'e1rm', 'bodyweight', 'notes']];
  const done = state.workouts.filter((w) => w.status === 'done').sort((a, b) => (a.finishedAt < b.finishedAt ? -1 : 1));
  for (const w of done) {
    for (const l of w.lifts) {
      l.sets.forEach((s, i) => {
        if (!s.done) return;
        rows.push([w.finishedAt.slice(0, 10), w.source || w.cycleNumber, w.week, w.day, l.lift, s.kind, i + 1, s.weight, s.reps, s.amrap ? 1 : 0, s.actual,
          s.amrap ? Math.round(e1rm(s.weight, s.actual)) : '', w.bodyweight ?? '', w.notes || '']);
      });
    }
  }
  return rows.map((r) => r.map((c) => (/[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : c)).join(',')).join('\n');
}

async function importFile(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (isBoostcampExport(data)) return importBoostcamp(data);
    if (!Array.isArray(data.cycles) || !Array.isArray(data.workouts)) throw new Error('Not a 5/3/1 Tracker backup');
    if (!confirm(`Replace all data on this device with this backup (${data.cycles.length} cycles, ${data.workouts.length} workouts)?`)) return;
    T.stopTimer();
    S.replaceState(data);
    toast('Backup imported.');
    go('#/');
  } catch (err) {
    alert(`Import failed: ${err.message}`);
  }
}

function importBoostcamp(data) {
  const list = convertBoostcamp(data);
  if (!list.length) throw new Error('No 5/3/1 workouts with squat, bench, deadlift or press found in this file');
  const have = new Set(state.workouts.map((w) => w.id));
  const fresh = list.filter((w) => !have.has(w.id));
  if (!fresh.length) return toast('Already imported: nothing new in this file.');
  const first = fmtDate(fresh[0].finishedAt), last = fmtDate(fresh.at(-1).finishedAt);
  if (!confirm(`Add ${fresh.length} Boostcamp workouts (${first} – ${last}) to your history?`)) return;
  const n = S.mergeWorkouts(fresh);
  toast(`Imported ${n} workouts from Boostcamp.`);
  go(S.currentCycle() ? '#/history' : '#/');
}

// Load the exporter source into the bookmarklet link and copy button.
let bcScript = null;
async function setupBookmarklet() {
  const a = document.getElementById('bc-bookmarklet');
  if (!a) return;
  try {
    bcScript = bcScript || await (await fetch('tools/boostcamp-export.js')).text();
    a.href = `javascript:${encodeURIComponent(`(()=>{${bcScript}\n})()`)}`;
  } catch {
    a.removeAttribute('href');
    a.title = 'Unavailable offline';
  }
  a.addEventListener('click', (e) => { e.preventDefault(); toast('Drag this to your bookmarks bar, then click it on boostcamp.app/history.'); });
}

async function showPersistStatus() {
  const el = document.getElementById('persist-status');
  if (!el || !navigator.storage?.persisted) return;
  el.textContent = (await navigator.storage.persisted()) ? 'Storage is persistent (the browser won’t auto-clear it).' : 'Storage may be cleared by the browser under pressure. Installing the app to your home screen helps.';
}

// ---------- boot ----------

window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); showPersistStatus(); });
T.restoreTimer();
render();
showPersistStatus();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('SW registration failed', e));
}
