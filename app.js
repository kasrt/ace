import * as S from './store.js';
import { compute, isDeload, setCal, weekState, statusOf, missedCount, missStreak, realWeekAt, sessionInfo, nextSession, programEnd, weekDates, weekOf, weekSessions, NSESS, SPW, blockOf, isLogged, setProgram, PROGRAMS, PROGRAM as P } from './engine.js';
import { bodyMap, focusText } from './bodymap.js';
import { toCSV, fromCSV } from './bridge.js';
import { SAT } from './sat.js';
import { analyze, pullRoad, targetWeek } from './adapt.js';

const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad2 = (n) => String(n).padStart(2, '0');
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const fmtD = (d) => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const SDKEY = () => (S.getProg() === 'C' ? 'startDate' : 'startDate' + S.getProg());
const startDate = () => S.state.settings[SDKEY()] || P.startDate;
let toastT; const toast = (m) => { const t = document.getElementById('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600); };

const surya = (w) => (w <= 2 ? 6 : w <= 4 ? 12 : w <= 8 ? 18 : 24);
let peekRows = [], peekK = 0;
const ui = { tab: 'today', viewK: null, planW: null, work: null, sheet: null, lib: '', progSlot: null, authMsg: '', showCode: false };
let ver = 0, cache = null;
function sessions(upTo, viewK, travel) {
  setCal(S.state.settings);
  const stg = S.state.settings; const key = [ver, upTo, viewK, travel, JSON.stringify([stg.resumes || '', stg.sync || '', stg.forceDeload || '', stg.extra || '', stg.ladderStart || '', stg.startLoads || ''])].join('|');
  if (cache && cache.key === key) return cache.v;
  const v = compute(S.state.logs, S.state.settings, upTo, viewK, travel); cache = { key, v }; return v;
}
const curK = () => Math.min(NSESS, Math.max(1, ui.viewK || nextSession(S.state.logs, S.getType())));
const isTravel = () => S.getMode() === 'TRAVEL';
const isBW = () => S.getProg() === 'C';
const isHY = () => S.getProg() === 'T' || S.getProg() === 'Q' || S.getProg() === 'H';
const isCoach = () => isHY() || isBW();   // the adaptive coach runs on the Hybrid plans and the Bodyweight plan (also in Travel mode)
// ---- switching between the two Hybrid plans (5 workouts / 4 workouts): the exercises are identical, so the first time you open a plan that has no log yet,
// your current loads and ladder levels are carried over from the other one. Each plan then keeps its own log.
const HYB = (p) => p === 'H' || p === 'Q' || p === 'T';
const PN = { T: '3-day', Q: '4-day', H: '5-day' };
const doneKeys = (p) => { const lg = S.state.progs[p].logs; return Object.keys(lg).map(Number).filter((q) => isLogged(lg[q])); };
const SDK2 = (p) => 'startDate' + p;
// the loads and ladder levels the other plan would give you at its next workouts (one value per exercise slot)
function collectSync(from) {
  const st = S.state.settings; const lg = S.state.progs[from].logs;
  setProgram(from); setCal(st);
  const lastDone = Math.max(...doneKeys(from));
  const upTo = Math.min(NSESS, lastDone + 2 * SPW + 2);
  const sess = compute(lg, st, upTo, 0, false);
  const v = {}; const loads = []; let nLad = 0;
  for (let k = lastDone + 1; k <= upTo; k++) {
    const sn = sess[k - 1]; if (!sn || sn.deload) continue;
    for (const r of sn.rows) {
      if (v[r.slot]) continue;
      if (r.kind === 'ladder') { v[r.slot] = { rung: r.rung }; nLad++; }
      else { v[r.slot] = { code: r.code, load: r.load, t: sn.type }; loads.push(`${r.name}: ${r.load} lb`); }
    }
  }
  return { v, loads, nLad };
}
function applySync(from, to, c, targetHasLog) {
  const st = S.state.settings;
  setProgram(to); setCal(st);
  const sdTo = targetHasLog ? (st[SDK2(to)] || PROGRAMS[to].startDate) : freshStart(to, st[SDK2(from)] || PROGRAMS[from].startDate);
  const K = nextSession(S.state.progs[to].logs, S.getType(), sdTo);
  const cw = Math.max(1, weekState(S.state.progs[to].logs, S.getType(), sdTo).cw || 1);
  const list = ((st.sync || {})[to] || []).filter((e) => e.k !== K); list.push({ k: K, v: c.v });
  const patch = { sync: { ...(st.sync || {}), [to]: list } };
  if (!targetHasLog) { patch[SDK2(to)] = sdTo; patch.joinWeek = { ...(st.joinWeek || {}), [to]: cw }; }
  S.saveSettings(patch);
}
// first join of a Monday-week plan: week 1 starts on the Monday of the current week (never before the plan's own start date)
function freshStart(to, fallback) {
  if (!PROGRAMS[to].mondayStart) return fallback;
  const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const iso = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  return iso < PROGRAMS[to].startDate ? PROGRAMS[to].startDate : iso;
}
// workouts already done THIS week in the plan you are leaving are carried over to the matching workout letter of the new plan (only the exercises both plans have)
function importWeek(from, to) {
  const st = S.state.settings; const lgF = S.state.progs[from].logs; const sd = st[SDK2(to)] || PROGRAMS[to].startDate;
  const d0 = new Date(sd + 'T00:00:00'); const d1 = new Date(d0); d1.setDate(d1.getDate() + 6); const dm = new Date(d0); dm.setDate(dm.getDate() - 1);   // a workout done on the Sunday just before week 1 still counts as week 1's first workout
  const iso = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; const a = iso(dm) < '2026-12-29' ? '2026-12-29' : iso(dm), b = iso(d1);   // the plan starts fresh on Tue 29 Dec 2026: nothing logged before then is carried over
  setProgram(from); const letters = {}; Object.keys(lgF).map(Number).forEach((k) => { const l = lgF[k]; if (isLogged(l) && l.date >= a && l.date <= b && k <= NSESS) letters[sessionInfo(k).sd] = l; });
  setProgram(to); let n = 0; const tl = S.state.progs[to].logs;
  for (const [L, l] of Object.entries(letters)) {
    const k = weekSessions(1).find((q) => sessionInfo(q).sd === L); if (!k || isLogged(tl[k])) continue;
    const rows = compute({}, st, k, k, false)[k - 1].rows; const entries = {};
    rows.forEach((r) => { const e = l.entries && l.entries[r.slot]; if (e && e.code === r.code && !(l.travel === 'Y')) entries[r.slot] = e; });
    if (!Object.keys(entries).length) continue;
    const prev = S.getProg(); S.setProg(to); S.saveLog(k, { k, date: l.date, travel: 'N', notes: (l.notes || '') + (l.notes ? ' · ' : '') + 'carried over from the ' + PN[from] + ' plan', entries }); S.setProg(prev); n++;
  }
  return n;
}
const weekDoneCount = (p) => { const lg = S.state.progs[p].logs; setProgram(p); setCal(S.state.settings); const cw = weekState(lg, S.getType(), S.state.settings[SDK2(p)] || PROGRAMS[p].startDate).cw; const n = weekSessions(cw).filter((q) => isLogged(lg[q])).length; return n; };

const ICON = {
  today: '<svg viewBox="0 0 24 24"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
  plan: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  progress: '<svg viewBox="0 0 24 24"><path d="M3 20h18M6 16v-5M11 16V6M16 16v-8M21 16V4"/></svg>',
  library: '<svg viewBox="0 0 24 24"><path d="M2 12h3M19 12h3M5 8v8M19 8v8M8 6v12M16 6v12M8 12h8"/></svg>',
  settings: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/></svg>',
};
const TABS = [['today', 'TODAY'], ['plan', 'PLAN'], ['progress', 'PROGRESS'], ['library', 'LIBRARY'], ['settings', 'MORE']];

function restSec(t) {
  t = String(t || ''); let m = t.match(/(\d+(?:\.\d+)?)\s*min/i); if (m) return Math.round(parseFloat(m[1]) * 60);
  m = t.match(/(\d+)\s*s\b/i); if (m) return +m[1]; if (/straight/i.test(t)) return 30; return 90;
}
const loadTxt = (r) => r.travel ? 'BW' : r.kind === 'ladder' ? `Level ${r.rung}/${r.rungMax}` : (r.cls === 'CARRY' ? `${r.load} lb · sec` : `${r.load} lb`);
const setsTxt = (r) => `${r.sets} × ${r.target}${r.unit === 'sec' ? ' s' : ''}`;

/* ---------- header ---------- */
function header() {
  const sy = S.sync; const lab = sy.user ? 'Synced' : sy.configured ? 'Sign in' : 'Local';
  return `<div class="top"><div class="brand"><b>ELITE PERFORMANCE</b><span class="pill">TRAINING</span></div>
  <div class="sync" data-act="goSettings" title="${esc(sy.text)}"><span class="dot ${sy.level}"></span>${esc(sy.user ? (sy.level === 'ok' ? 'Synced' : sy.level === 'err' ? 'Error' : 'Syncing') : lab)}</div></div>`;
}
const nav = () => `<nav class="nav">${TABS.map(([k, l]) => `<button data-act="tab" data-v="${k}" class="${ui.tab === k ? 'on' : ''}">${ICON[k === 'library' ? 'library' : k]}${l}</button>`).join('')}</nav>`;


const paused = () => !!(S.state.settings.pause && S.state.settings.pause.since);
const fmtDay = (d) => d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });
function remindHTML() {
  const l = missStreak(S.state.logs, startDate()); const m = missedCount(S.state.logs, startDate());
  const rem = l.length ? `<div class="card" style="border-color:var(--warn)"><b>⚠ Missed ${l.map((x) => (P.dayNames ? P.dayNames[x] : 'Workout ' + x)).join(' & ')} three weeks running</b><p class="note" style="margin:6px 0 0">Consider fitting ${l.length > 1 ? 'these' : 'it'} in earlier in the week, swapping days, or using Travel mode on a busy day. Missed workouts are not repeated.</p></div>` : '';
  return rem + (m ? `<p class="note" style="margin:6px 2px">Missed so far in this programme: <b>${m}</b> (never repeated - the plan simply moves on).</p>` : '');
}
/* ---------- Today ---------- */
const dnm = (w, sd) => (w === 1 && P.wk1Day && P.wk1Day[sd]) || (P.dayNames ? P.dayNames[sd] : 'Workout ' + sd);
const ttl = (w, sd) => (w === 1 && P.wk1Day && P.wk1Day[sd]) ? P.wk1Day[sd] + P.names[sd].slice(3) : P.names[sd];

// ---- adaptive coach (Hybrid plans): suggestions from your logs; nothing changes unless you tap a button ----
function coachCtx() {
  setCal(S.state.settings);
  const lg = S.state.logs; const ks = Object.keys(lg).map(Number).filter((q) => isLogged(lg[q])); if (!ks.length) return null;
  const lastK = Math.max(...ks); const upTo = Math.min(NSESS, lastK + SPW + 2);
  const wst = weekState(lg, S.getType(), startDate()); const stg = S.state.settings;
  return { P, sessions: sessions(upTo, 0, false), logs: lg, isLogged, isDeload, cw: wst.cw, weekHasLog: weekSessions(wst.cw).some((q) => isLogged(lg[q])),
    coach: (stg.coach || {})[P.id] || {}, extra: (stg.extra || {})[P.id] || {}, lastK };
}
function coachItems() { if (!isCoach()) return []; try { const c = coachCtx(); return c ? analyze(c) : []; } catch (e) { return []; } }
function coachHTML() {
  const items = coachItems().slice(0, 2); if (!items.length) return '';
  return `<div class="sec"><h3>COACH</h3><small>from your logs · you decide</small></div>` + items.map((it) => `<div class="card" style="border-color:var(--warn)"><h4>${esc(it.title)}</h4><p class="note" style="margin:6px 0 10px">${esc(it.text)}</p><div style="display:flex;gap:8px;flex-wrap:wrap">${it.actions.map((a, i) => `<button class="btn sm" data-act="coach" data-v="${esc(it.id)}|${i}">${esc(a.label)}</button>`).join('')}<button class="btn sm sec2" data-act="coachNo" data-v="${esc(it.id)}">Not now</button></div></div>`).join('');
}
function addSync(K, v) {
  const st = S.state.settings; const list = ((st.sync || {})[P.id] || []).map((e) => ({ ...e }));
  const ex = list.find((e) => e.k === K); if (ex) ex.v = { ...ex.v, ...v }; else list.push({ k: K, v });
  return { sync: { ...(st.sync || {}), [P.id]: list } };
}
function applyCoach(op, ctx) {
  const st = S.state.settings; const nextK = nextSession(S.state.logs, S.getType(), startDate());
  if (op.type === 'sync') { const v = {}; v[op.slot] = op.rung !== undefined ? { rung: op.rung } : { code: op.code, load: op.load, t: op.t }; return addSync(nextK, v); }
  if (op.type === 'force') return { forceDeload: { ...(st.forceDeload || {}), [P.id]: [...new Set([...((st.forceDeload || {})[P.id] || []), op.week])].sort((a, b) => a - b) } };
  if (op.type === 'extra') { const w0 = targetWeek(ctx); const cur = { ...((st.extra || {})[P.id] || {}) }; op.slots.forEach((sl) => { cur[sl] = { from: w0, to: w0 + 3 }; }); return { extra: { ...(st.extra || {}), [P.id]: cur } }; }
  return {};
}
function coachDone(it, ctx) { const st = S.state.settings; return { coach: { ...(st.coach || {}), [P.id]: { ...((st.coach || {})[P.id] || {}), [it.key]: ctx.lastK } } }; }
function pullHTML() {
  if (!isCoach()) return '';
  let pr = null; try { const c = coachCtx(); pr = c ? pullRoad(c) : null; } catch (e) { pr = null; }
  if (!pr) return '';
  return `<div class="sec"><h3>ROAD TO ${pr.goal} PULL-UPS</h3></div><div class="card"><h4>${esc(pr.name)} · level ${pr.rung} of ${pr.rungMax}</h4><div style="height:10px;background:#0d1627;border:1px solid var(--line);border-radius:6px;margin:10px 0;overflow:hidden"><div style="height:100%;width:${Math.round(pr.pct * 100)}%;background:linear-gradient(90deg,#1fbba8,#34e0cb)"></div></div><p class="note" style="margin:0">${esc(pr.msg)}${pr.done ? ' · goal reached' : ''}</p></div>`;
}
// ---- planned rest days (no workout scheduled; the app never counts them as missed because it only schedules by week) ----
const DEFAULT_REST = ['2026-12-28', '2026-12-30', '2027-01-01'];
const restDays = () => ((S.state.settings.restDays || DEFAULT_REST).slice());
// the plan you were using before (first time on this plan): the Hybrid plan that has logged workouts
function migSource() {
  const me = S.getProg(); if (!HYB(me) || doneKeys(me).length || (S.state.settings.migrated || {})[me]) return null;
  let best = null, bd = '';
  for (const p of ['Q', 'H', 'T']) { if (p === me) continue; const lg = S.state.progs[p].logs; const ds = Object.keys(lg).filter((q) => isLogged(lg[q])).map((q) => lg[q].date || '').sort(); if (ds.length && ds[ds.length - 1] >= bd) { best = p; bd = ds[ds.length - 1]; } }
  return best;
}
function migHTML() {
  const from = migSource(); if (!from) return '';
  return `<div class="card" style="border-color:var(--teal)"><b>Bring your numbers over?</b><p class="note" style="margin:6px 0 10px">You have workouts logged in the ${PN[from]} plan. Copy your current weights and levels here, and carry over the workouts you already did this week?</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm" data-act="join" data-v="copy">Yes, copy them</button><button class="btn sm sec2" data-act="join" data-v="fresh">No, start fresh</button></div></div>`;
}
function restHTML() {
  const t = todayISO(); if (!restDays().includes(t)) return '';
  return `<div class="card" style="border-color:var(--good)"><b>Planned rest day</b><p class="note" style="margin:6px 0 0">Nothing is scheduled today. Your next workout is ready whenever you want it - the plan never counts a rest day as missed.</p></div>`;
}
function todayView() {
  const k = curK(), tr = isTravel(), ath = S.getType() === 'A';
  const all = sessions(k, k, tr); const cur = all[k - 1]; const sd = cur.sd;
  const [ws] = weekDates(cur.w, startDate()); const next = nextSession(S.state.logs, S.getType(), startDate()); const wst = weekState(S.state.logs, S.getType(), startDate()); const stt = statusOf(k, S.state.logs, wst.cw); const pz = paused(); const optS = (P.optional || []).includes(sd);
  peekRows = cur.rows; peekK = k;
  const [nws] = weekDates(Math.min(P.weeks, wst.cw + 1), startDate());
  const banner = pz ? `<div class="card" style="border-color:var(--warn)"><b>⏸ Plan paused since ${esc(fmtD(new Date(S.state.settings.pause.since + 'T00:00:00')))}</b><p class="note" style="margin:6px 0 8px">Your plan is on hold. When you are back, resume - each exercise ladder drops one level to ease you in.</p><button class="btn sm" data-act="resume">Resume plan</button></div>` : wst.complete && !ui.viewK ? `<div class="card" style="border-color:var(--good)"><b>✔ Week ${wst.cw} complete</b><p class="note" style="margin:6px 0 0">${wst.ended ? 'Programme finished.' : P.earlyUnlock ? `Week ${wst.cw + 1} is unlocked - start it whenever you are ready.` : `Next workout unlocks ${esc(fmtDay(nws))}. Below is a preview.`}</p></div>` : '';
  const sw = (act, on, l, r, color) => `<div class="sw seg ${on ? 't' : ''}" data-act="${act}" role="switch" aria-checked="${on}" tabindex="0" aria-label="${l} or ${r}"><i style="${on && color ? 'background:' + color : ''}"></i><span>${l}</span><span>${r}</span></div>`;
  const startBtn = pz ? '' : stt === 'future' ? `<button class="btn go" disabled style="opacity:.5">Unlocks ${esc(fmtDay(weekDates(cur.w, startDate())[0]))}</button>` : `<button class="btn go" data-act="start">${cur.logged ? 'EDIT WORKOUT' : stt === 'missed' ? 'LOG LATE (MISSED)' : stt === 'skipped' ? 'LOG LATE (OPTIONAL)' : optS ? 'START OPTIONAL SESSION' : 'START WORKOUT'}</button>`;
  const state = cur.logged ? 'Completed' : stt === 'missed' ? 'Missed (week over)' : stt === 'skipped' ? 'Optional · skipped' : optS && stt === 'open' ? 'Optional' : stt === 'future' ? 'Upcoming' : k === next ? 'Up next' : 'This week';
  return `${header()}${banner}${migHTML()}${restHTML()}${remindHTML()}
  <div class="wkbar ${sd}"><button data-act="step" data-v="-1" ${k <= 1 ? 'disabled' : ''} aria-label="Previous session">‹</button>
    <div class="mid"><div class="l1">Week ${cur.w}<span> / ${P.weeks}</span> · <em>${esc(dnm(cur.w, sd))}</em></div><div class="l2">${esc(fmtD(ws))} · ${state} · #${k}</div></div>
    <button data-act="step" data-v="1" ${k >= NSESS ? 'disabled' : ''} aria-label="Next session">›</button></div>
  <div class="hero ${sd}">${bodyMap(sd, S.getProg())}<div class="ht"><h2>${esc(ttl(cur.w, sd))}</h2><p>${esc(focusText(sd, S.getProg()))}</p>
   <div class="chips"><span class="chip">⏱ ~${cur.est} min</span><span class="chip">${esc(P.typeNames[cur.type])}</span>${optS ? '<span class="chip" style="color:var(--warn)">OPTIONAL</span>' : ''}${cur.deload ? '<span class="chip dl">DELOAD</span>' : ''}${cur.logged ? '<span class="chip" style="color:var(--good)">✔ Logged</span>' : ''}</div></div></div>
  ${startBtn}
  ${coachHTML()}
  <div class="sec"><h3>EXERCISES</h3><small>${cur.rows.length} exercises</small></div>
  <div class="list ${sd}">${cur.rows.map((r) => `<div class="row tap" data-act="peek" data-v="${esc(r.slot)}" role="button" tabindex="0"><div class="tag">${esc(r.tag)}</div><div class="nm"><b>${esc(r.name)}</b><small>${setsTxt(r)}${r.deload ? ' · deload' : ''}</small></div><div class="ld">${r.kind === 'ladder' && !r.travel ? '' : esc(loadTxt(r)) + '<small>' + (r.travel ? 'bodyweight' : 'start load') + '</small>'}${r.video ? `<a class="vl" data-act="vid" data-v="${esc(r.video)}" href="${esc(r.video)}" target="_blank" rel="noopener">▶ video</a>` : ''}</div><div class="chev">›</div></div>`).join('')}</div>
  ${k !== next ? `<p class="note"><a href="#" data-act="goNext" style="color:var(--teal)">Jump to next session →</a></p>` : ''}
  <div class="sec"><h3>SESSION SETUP</h3></div>
  <div class="ctl">
   <div class="rw pgrow"><div class="lbl"><small>PROGRAMME</small><b>${S.getProg() === 'T' ? 'Hybrid · 3 a week' : S.getProg() === 'Q' ? 'Hybrid · 4 a week' : S.getProg() === 'H' ? 'Hybrid · 5 a week' : 'Bodyweight · calisthenics'}</b></div><div class="seg3" role="group" aria-label="Programme">${[['T', 'HYBRID 3'], ['Q', 'HYBRID 4'], ['C', 'BODYWEIGHT']].map(([v, l]) => `<button data-act="prog" data-v="${v}" class="${S.getProg() === v ? 'on' : ''}" aria-pressed="${S.getProg() === v}">${l}</button>`).join('')}</div></div>
   <div class="rw"><div class="lbl"><small>MODE</small><b>${tr ? 'No equipment' : isHY() ? 'Bar, weights & bands' : 'Bar, towel & bat'}</b></div>${sw('mode', tr, 'HOME', 'TRAVEL', '#F5B94A')}</div>
   ${isHY() ? '' : `<div class="rw"><div class="lbl"><small>WORKOUT TYPE</small><b>${ath ? 'Speed, jumps, isometrics' : 'Calisthenics'}</b></div>${sw('wtype', ath, 'STRENGTH', 'ATHLETIC', '#FB923C')}</div>`}
   <div class="rw"><div class="lbl"><small>PLAN</small><b>${pz ? 'Paused' : 'Running'}</b></div>${sw('pausetoggle', pz, 'RUNNING', 'PAUSED', '#F5B94A')}</div>
  </div>`;
}

/* ---------- Workout overlay ---------- */
const dkey = () => 'esa_all_draft_v1_' + S.getProg();
function openWorkout() {
  const k = curK(), tr = isTravel(); const cur = sessions(k, k, tr)[k - 1];
  const ex = S.state.logs[k]; let draft = null;
  try { const d = JSON.parse(localStorage.getItem(dkey()) || 'null'); if (d && d.k === k && d.travel === (ex ? ex.travel : (tr ? 'Y' : 'N'))) draft = d; } catch {}
  if (!draft) {
    draft = { k, date: (ex && ex.date) || todayISO(), travel: ex ? ex.travel : (tr ? 'Y' : 'N'), notes: (ex && ex.notes) || '', entries: {} };
    cur.rows.forEach((r) => { const e = ex && ex.entries && ex.entries[r.slot]; draft.entries[r.slot] = { code: r.code, reps: e ? e.reps.slice() : [] }; if (e && e.man !== undefined && e.man !== null) draft.entries[r.slot].man = e.man; });
  }
  ui.work = { k, draft, rows: cur.rows, si: cur, rest: { left: 0, total: 0, t: null } };
  renderWork();
}
function filled(w, r) { const a = w.draft.entries[r.slot].reps; let n = 0; for (let i = 0; i < r.sets; i++) if (a[i] !== '' && a[i] !== undefined && a[i] !== null) n++; return n; }
function renderWork() {
  const w = ui.work; if (!w) { document.getElementById('ov')?.remove(); return; }
  let el = document.getElementById('ov'); if (!el) { el = document.createElement('div'); el.id = 'ov'; el.className = 'ov'; document.body.appendChild(el); }
  const { si, rows, draft } = w;
  el.className = 'ov ' + si.sd;
  el.innerHTML = `<div class="in"><div class="wh"><div class="l1"><div><b style="font-size:15px">${esc(ttl(si.w, si.sd))}</b><div style="color:var(--mut);font-size:12px">Week ${si.w} · Session ${w.k} · ${draft.travel === 'Y' ? 'Travel' : 'Home'}${si.deload ? ' · DELOAD' : ''}</div></div><button class="x" data-act="closeWork">Close</button></div><div class="prog"><i id="pg"></i></div></div>
  <p class="note" style="margin-bottom:0">Type the weight you used (LB box) and the reps or seconds for each set.</p>
  ${rows.map((r, i) => `<div class="card" id="c-${r.slot}"><div class="hd"><div class="tag">${esc(r.tag)}</div><div><h4>${esc(r.name)}</h4><div class="meta">${esc(r.kind === 'ladder' ? 'Level ' + r.rung + ' of ' + r.rungMax + ' · ' : (r.stageMax > 1 && !r.travel ? 'Version ' + r.stage + ' of ' + r.stageMax + ' · ' : ''))}${esc(r.rest)}</div></div>${r.video ? `<a class="vid" href="${esc(r.video)}" target="_blank" rel="noopener">▶ Video</a>` : ''}</div>
   <div class="tg"><div class="tgt">${r.travel ? 'BODYWEIGHT' : r.kind === 'ladder' ? 'LADDER' : 'LOAD'}<b>${r.travel ? 'Bodyweight' : r.kind === 'ladder' ? 'Level ' + r.rung : r.load + ' lb'}</b></div><div class="tgt">TARGET<b>${setsTxt(r)}</b></div></div>
   <div class="sets" style="--n:${r.sets + (r.travel || r.kind === 'ladder' ? 0 : 1)}">${r.travel || r.kind === 'ladder' ? '' : `<div class="wc"><label>LB</label><input id="m-${r.slot}" type="number" inputmode="decimal" min="0" max="999" step="2.5" data-man="${r.slot}" placeholder="${r.load}" value="${draft.entries[r.slot].man !== undefined && draft.entries[r.slot].man !== null ? draft.entries[r.slot].man : ''}" aria-label="Weight used in pounds"></div>`}${Array.from({ length: r.sets }, (_, j) => { const v = draft.entries[r.slot].reps[j]; return `<div><label>SET ${j + 1}</label><input type="number" inputmode="numeric" min="0" max="999" data-slot="${r.slot}" data-i="${j}" value="${v === undefined || v === null ? '' : v}" class="${v !== undefined && v !== '' && v !== null ? 'ok' : ''}"></div>`; }).join('')}</div>
   ${r.travel ? '' : r.kind === 'ladder' ? `<div class="man"><label for="m-${r.slot}">LEVEL - change only to move up or down</label><select id="m-${r.slot}" data-man="${r.slot}">${((P.ladders[r.slot] || {}).items || []).map((it, ix) => `<option value="${ix + 1}" ${(draft.entries[r.slot].man !== undefined && draft.entries[r.slot].man !== null ? Number(draft.entries[r.slot].man) : r.rung) === ix + 1 ? 'selected' : ''}>${esc(it[0] || it.name || '')}${ix + 1 === r.rung ? '  (planned)' : ''}</option>`).join('')}</select></div>` : ''}
   <div class="nx n">${esc(r.next === 'Planned' ? 'Previous result drives the next load automatically.' : r.next)}</div>
   <details class="cue"><summary>Form cues${r.travel && r.harder ? ' & progression' : ''}</summary><p style="margin:6px 0 0">${esc(r.cues)}</p>${r.travel && r.harder ? `<p style="margin:6px 0 0">${esc(r.harder)}</p>` : ''}</details></div>`).join('')}
  <div class="fld"><label>DATE</label><input type="date" id="wdate" value="${esc(draft.date)}"></div>
  <div class="fld"><label>NOTES (OPTIONAL)</label><textarea id="wnotes" placeholder="How it felt, wrist/shoulder comments…">${esc(draft.notes)}</textarea></div></div>
  <div class="foot"><div class="in"><div class="rest" id="rest" data-act="restToggle"><small>REST</small><b id="restb">--:--</b></div><button class="btn" data-act="saveWork">SAVE WORKOUT</button></div></div>`;
  updProg(); updRest();
}
function updProg() {
  const w = ui.work; if (!w) return; let d = 0;
  w.rows.forEach((r) => { const n = filled(w, r), full = n >= r.sets; if (full) d++; document.getElementById('c-' + r.slot)?.classList.toggle('done', full); });
  const pg = document.getElementById('pg'); if (pg) pg.style.width = (100 * d / w.rows.length) + '%';
}
const mmss = (s) => `${pad2(Math.floor(s / 60))}:${pad2(s % 60)}`;
function updRest() {
  const w = ui.work; if (!w) return; const el = document.getElementById('rest'), b = document.getElementById('restb'); if (!el) return;
  const r = w.rest; el.classList.toggle('run', r.left > 0); el.classList.toggle('end', r.total > 0 && r.left === 0);
  b.textContent = r.total === 0 ? '--:--' : r.left > 0 ? mmss(r.left) : 'GO!';
}
function startRest(sec) {
  const w = ui.work; if (!w || !sec) return; clearInterval(w.rest.t); w.rest.total = sec; w.rest.left = sec; updRest();
  w.rest.t = setInterval(() => { w.rest.left--; if (w.rest.left <= 0) { w.rest.left = 0; clearInterval(w.rest.t); try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch {} } updRest(); }, 1000);
}
function saveWork() {
  const w = ui.work; const out = { k: w.k, date: w.draft.date || todayISO(), travel: w.draft.travel, notes: w.draft.notes || '', entries: {} }; let any = false;
  w.rows.forEach((r) => {
    const reps = w.draft.entries[r.slot].reps.slice(0, r.sets).map((x) => (x === '' || x === undefined || x === null ? '' : Number(x)));
    while (reps.length && reps[reps.length - 1] === '') reps.pop();
    if (reps.some((x) => x !== '')) { any = true; out.entries[r.slot] = { code: r.code, reps }; const mv = w.draft.entries[r.slot].man; if (mv !== undefined && mv !== null && mv !== '' && Number.isFinite(Number(mv)) && w.draft.travel !== 'Y') out.entries[r.slot].man = Number(mv); }
  });
  if (!any) { toast('Enter at least one set first'); return; }
  S.saveLog(w.k, out); try { localStorage.removeItem(dkey()); } catch {}
  clearInterval(w.rest.t); ui.work = null; ui.viewK = null; renderWork(); render(); toast('Workout saved ✔ — next session is ready');
}
function closeWork() {
  const w = ui.work; if (!w) return; clearInterval(w.rest.t); ui.work = null; renderWork(); render();
}
function persistDraft() { try { localStorage.setItem(dkey(), JSON.stringify(ui.work.draft)); } catch {} }

/* ---------- Plan ---------- */
function planView() {
  setCal(S.state.settings); const next = nextSession(S.state.logs, S.getType(), startDate()); const nw = weekOf(next); const cw = weekState(S.state.logs, S.getType(), startDate()).cw;
  if (ui.planW === null) ui.planW = Math.max(1, cw - 1);
  const w0 = Math.min(Math.max(1, ui.planW), P.weeks - 7); const wk = Array.from({ length: 8 }, (_, i) => w0 + i);
  const rhythm = S.getProg() === 'T' ? `<div class="sec"><h3>SUGGESTED WEEK</h3></div><div class="card"><div class="chk"><span class="tagd"><b>Week 1</b> · Tue W1 · Thu W2 · Sat W3</span><span class="tagd"><b>From week 2</b> · Mon W1 · Wed W2 · Fri W3</span></div><p class="note" style="margin:10px 0 0">The days between stay light (yoga, an easy jog or a walk, breathing work). Sunday is your game. Leave at least one day between workouts, and keep Saturday easy before a Sunday game once you move to Mon / Wed / Fri. Every workout trains the whole body, so a missed day costs little: do it on the next free day - never two in one day.</p></div>` : S.getProg() === 'Q' ? `<div class="sec"><h3>SUGGESTED WEEK</h3></div><div class="card"><div class="chk"><span class="tagd"><b>Week 1</b> · Tue W2 · Thu W3 · Sat W4</span><span class="tagd"><b>From week 2</b> · Mon W1 lower · Tue W2 upper · Thu W3 lower · Fri W4 upper</span></div><p class="note" style="margin:10px 0 0">The other days stay light (yoga, an easy jog or a walk, breathing work). Sunday is your game. If a workout is missed, do it on the next free day - never two in one day.</p></div>` : '';
  return `${header()}${rhythm}<div class="sec"><h3>8-WEEK VIEW</h3><small>${P.weeks} weeks · ${fmtD(new Date(startDate() + 'T00:00:00'))} → ${fmtD(programEnd(startDate()))}</small></div>
  <div class="stepper"><button data-act="planStep" data-v="-8" ${w0 <= 1 ? 'disabled' : ''}>‹</button><div><b>Weeks ${w0}–${w0 + 7}</b><small><a href="#" data-act="planNow" style="color:var(--teal)">Jump to current</a></small></div><button data-act="planStep" data-v="8" ${w0 >= P.weeks - 7 ? 'disabled' : ''}>›</button></div>
  ${wk.map((w) => { const b = blockOf(w); const [a, e] = weekDates(w, startDate()); const dl = isDeload(w);
    return `<div class="wk"><h4><span style="color:var(--tx)">Week ${w}${dl ? ' · DELOAD' : ''}</span><span>${esc(P.typeNames[b.type])} · ${a.getDate()} ${a.toLocaleString(undefined, { month: 'short' })}</span></h4>
    <div class="ss" style="--spw:${SPW}">${weekSessions(w).map((k) => { const sd = sessionInfo(k).sd; const lg = isLogged(S.state.logs[k]); const op = (P.optional || []).includes(sd); const ms = !lg && w < cw && !op; return `<div class="ses ${sd} ${lg ? 'lg' : ''} ${ms ? 'ms' : ''} ${k === next ? 'cur' : ''}" data-act="openK" data-v="${k}">${esc(dnm(w, sd).replace('Workout ', 'W'))}<small>${lg ? '✔' : ms ? 'missed' : op ? 'optional' : '#' + k}</small></div>`; }).join('')}</div></div>`; }).join('')}`;
}

/* ---------- Progress ---------- */
function progressView() {
  const logged = Object.keys(S.state.logs).map(Number).filter((k) => isLogged(S.state.logs[k])).sort((a, b) => a - b);
  if (!logged.length) return `${header()}${remindHTML()}<div class="sec"><h3>PROGRESS</h3></div><div class="list"><div class="row"><div class="nm"><b>No workouts logged yet</b><small>Finish your first session and your strength curves appear here.</small></div></div></div>`;
  const lastK = logged[logged.length - 1]; const all = sessions(lastK, 0, false);
  let vol = 0, sets = 0; const series = {};
  logged.forEach((k) => { all[k - 1].rows.forEach((r) => { if (r.travel || r.deload) return; const n = (r.reps || []).filter((x) => x !== '' && x !== null).length; if (!n) return;
    sets += n; vol += isBW() ? (r.reps || []).reduce((q, x) => q + (Number(x) || 0), 0) : (r.volume || 0); (series[r.slot] = series[r.slot] || []).push({ k, y: r.kind === 'ladder' ? r.rung : r.load, name: r.name, kind: r.kind }); }); });
  const slots = Object.keys(series); if (!ui.progSlot || !series[ui.progSlot]) ui.progSlot = slots[0];
  const pts = series[ui.progSlot] || []; const first = pts[0], last = pts[pts.length - 1];
  const wks = new Set(logged.map((k) => weekOf(k))).size;
  return `${header()}${remindHTML()}<div class="sec"><h3>YOUR PROGRESS</h3><small>through session ${lastK}</small></div>
  <div class="stat3"><div class="tile"><small>SESSIONS</small><b>${logged.length}</b></div><div class="tile"><small>WEEKS</small><b>${wks}</b></div><div class="tile"><small>${isBW() ? 'TOTAL REPS' : 'TONNAGE'}</small><b>${vol >= 1000 ? (vol / 1000).toFixed(1) + 'k' : vol}${isBW() ? '' : '<span> lb</span>'}</b></div></div>
  ${pullHTML()}
  <div class="sec"><h3>${isBW() ? 'LADDER PROGRESS' : 'STRENGTH CURVE'}</h3></div>
  <div class="sel"><select id="pslot">${slots.map((s) => `<option value="${s}" ${s === ui.progSlot ? 'selected' : ''}>${esc(series[s][series[s].length - 1].name)} (${s})</option>`).join('')}</select></div>
  <div class="chart">${chartSvg(pts)}</div>
  <p class="note">${first ? `${esc(last.kind === 'ladder' ? 'Level' : 'Load')}: ${first.y} → <b style="color:var(--teal)">${last.y}</b>${last.kind === 'ladder' ? '' : ' lb'} across ${pts.length} session${pts.length > 1 ? 's' : ''} (deload & travel sessions excluded).` : ''}</p>`;
}
function chartSvg(pts) {
  if (!pts.length) return '<p class="note">No data yet.</p>';
  const W = 460, H = 220, L = 38, R = 12, T = 14, B = 26; const ys = pts.map((p) => p.y); let lo = Math.min(...ys), hi = Math.max(...ys); if (lo === hi) { lo -= 1; hi += 1; }
  const x = (i) => L + (pts.length === 1 ? (W - L - R) / 2 : i * (W - L - R) / (pts.length - 1)); const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const grid = [0, .5, 1].map((f) => { const v = lo + (hi - lo) * f; return `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#22304D"/><text x="${L - 6}" y="${y(v) + 4}" fill="#8C9BB5" font-size="11" text-anchor="end">${Math.round(v * 10) / 10}</text>`; }).join('');
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.y).toFixed(1)}`).join(' ');
  return `<svg viewBox="0 0 ${W} ${H}">${grid}<path d="${d}" fill="none" stroke="#2DD4BF" stroke-width="2.5" stroke-linejoin="round"/>${pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.y)}" r="3.5" fill="#0B1220" stroke="#2DD4BF" stroke-width="2"/>`).join('')}<text x="${L}" y="${H - 6}" fill="#8C9BB5" font-size="11">S${pts[0].k}</text><text x="${W - R}" y="${H - 6}" fill="#8C9BB5" font-size="11" text-anchor="end">S${pts[pts.length - 1].k}</text></svg>`;
}

/* ---------- Library ---------- */
function libraryView() {
  const q = ui.lib.toLowerCase();
  const items = [...Object.entries(P.ex).map(([c, e]) => ({ id: 'ex:' + c, name: e.name, sub: `${e.cls} · ${e.focus}`, hay: `${e.name} ${e.focus} ${e.cls} ${e.equip}` })),
    ...Object.entries(P.ladders).map(([s, l]) => ({ id: 'lad:' + s, name: l.title, sub: `Ladder · ${l.focus}`, hay: `${l.title} ${l.focus} ladder ` + l.items.map((i) => i.name).join(' ') }))]
    .filter((i) => !q || i.hay.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
  return `${header()}<div class="sec"><h3>EXERCISE LIBRARY</h3><small>${items.length} shown</small></div>
  <div class="search"><input id="libq" type="search" placeholder="Search exercises, muscles, equipment…" value="${esc(ui.lib)}"></div>
  <div class="list" style="margin-top:12px">${items.map((i) => `<div class="row" data-act="libOpen" data-v="${esc(i.id)}" style="cursor:pointer"><div class="nm"><b>${esc(i.name)}</b><small>${esc(i.sub)}</small></div><span style="color:var(--mut)">›</span></div>`).join('') || '<div class="row"><div class="nm"><small>No matches</small></div></div>'}</div>`;
}
function satSheet() {
  const cw = weekState(S.state.logs, S.getType(), startDate()).cw, i = ((cw - 1) % 4 + 4) % 4, L = SAT.lifts[i];
  const item = (x, sr, cue, v) => `<div class="kv"><small>${esc(sr)}</small><p><b>${esc(x)}</b><br>${esc(cue)}${v ? ` <a href="${esc(v)}" target="_blank" rel="noopener">▶ video</a>` : ''}</p></div>`;
  return `<div class="sheet" data-act="closeSheet"><div class="box"><h3>Saturday Power Day</h3><div class="chips"><span class="chip">Week ${cw}</span><span class="chip">${i === 3 ? 'Easy week' : 'Rotation ' + (i + 1) + ' of 3'}</span><span class="chip">~35 min · not logged</span></div>
   <div class="kv"><small>1 · WARM-UP</small><p>8-10 min: wrists, shoulders, hips, a few Surya Namaskars, empty-bar drills.</p></div>
   ${item(L.n, L.sr + ' · ' + L.load, L.cue, L.v)}
   ${i < 3 ? item(SAT.second[0].n, SAT.second[0].sr, SAT.second[0].cue, SAT.second[0].v) : ''}
   <div class="kv"><small>WRIST &amp; SHOULDER (weighted)${i === 3 ? ' · use 1 set each this week' : ''}</small></div>
   ${SAT.wrist.map((w) => item(w.n, w.sr, w.cue, w.v)).join('')}
   <div class="kv"><small>RULES</small><p>${esc(SAT.rules)}</p></div>
   <div class="kv"><small>ROTATION</small><p>Week 1 Power Clean · Week 2 Push Press · Week 3 Push Jerk · Week 4 easy Clean &amp; Jerk technique week, then repeat.</p></div>
   <p class="note">Video links open the exercise demonstration on YouTube.</p>
   <button class="btn sec2" style="width:100%;margin:12px 0 0" data-act="closeSheet">Close</button></div></div>`;
}
function peekSheet(slot) {
  const r = peekRows.find((x) => x.slot === slot); if (!r) return '';
  const lvl = r.travel ? 'Bodyweight (travel)' : r.kind === 'ladder' ? 'Level ' + r.rung + ' of ' + r.rungMax : 'Load ' + r.load + ' lb';
  const vid = r.video ? `<p style="margin-top:14px"><a class="btn" style="text-decoration:none;display:block;text-align:center" href="${esc(r.video)}" target="_blank" rel="noopener">▶ Watch the video</a></p>` : '<p class="note">No video link for this step.</p>';
  return `<div class="sheet" data-act="closeSheet"><div class="box"><h3>${esc(r.name)}</h3><div class="chips"><span class="chip">${esc(lvl)}</span><span class="chip">${esc(setsTxt(r))}</span><span class="chip">Session ${peekK}</span></div>
   <div class="kv"><small>FORM CUES</small><p>${esc(r.cues || 'No cues listed.')}</p></div>
   ${r.travel && r.harder ? `<div class="kv"><small>PROGRESSION</small><p>${esc(r.harder)}</p></div>` : ''}
   ${r.next && r.next !== 'Planned' ? `<div class="kv"><small>WHAT HAPPENS NEXT</small><p>${esc(r.next)}</p></div>` : ''}
   ${vid}<button class="btn sec2" style="width:100%;margin:12px 0 0" data-act="closeSheet">Close</button></div></div>`;
}
function libSheet(id) {
  if (id.startsWith('peek:')) return peekSheet(id.slice(5));
  if (id === 'sat') return satSheet();
  const [t, c] = id.split(':'); let h = '';
  const kv = (a, b) => b ? `<div class="kv"><small>${a}</small><p>${esc(b)}</p></div>` : '';
  const vid = (u, l) => u ? `<p style="margin-top:12px"><a class="btn sm" style="text-decoration:none" href="${esc(u)}" target="_blank" rel="noopener">▶ ${l}</a></p>` : '';
  if (t === 'ex') { const e = P.ex[c]; h = `<h3>${esc(e.name)}</h3><div class="chips"><span class="chip">${esc(e.cls)}</span><span class="chip">Slot ${esc(e.slot)}</span></div>${kv('EQUIPMENT', e.equip)}${kv('TRAINS', e.focus)}${kv('SPORT TRANSFER', e.transfer)}${kv('FORM CUES', e.cues)}${kv('REST', e.rest)}${kv('PROGRESSION', `Starts at ${e.start} lb · +${e.inc} lb when all sets hit the top of the rep range · cap ${e.cap} lb.`)}${(e.stages || []).length ? kv('AUTOMATIC UPGRADE PATH', 'At the cap, once all sets hit the top reps, the next session switches to: ' + e.stages.map((x, i) => (i + 1) + '. ' + x.name).join('  →  ')) + e.stages.map((x) => vid(x.video, 'Video: ' + x.name)).join('') : kv('UPGRADE', e.upg)}${vid(e.video, 'Watch form video')}${kv('TRAVEL ALTERNATIVE', e.bw + ' — ' + e.bwTarget + ' × ' + e.bws + ' sets')}${kv('MAKE IT HARDER', e.bwHarder)}${vid(e.bwVideo, 'Alternative video')}`; }
  else { const l = P.ladders[c]; h = `<h3>${esc(l.title)}</h3><div class="chips"><span class="chip">Ladder · Slot ${esc(c)}</span></div>${kv('TRAINS', l.focus)}${kv('SPORT TRANSFER', l.transfer)}${kv('FORM CUES', l.cues)}${kv('REST', l.rest)}<div class="kv"><small>PROGRESSION LADDER (move up when all sets reach the top)</small><p>${l.items.map((i, n) => `${n + 1}. ${esc(i.name)} — ${i.sets} × ${esc(i.target)}${i.unit === 'sec' ? ' s' : ''}${i.video ? ` <a href="${esc(i.video)}" target="_blank" rel="noopener" style="color:var(--teal)">▶</a>` : ''}`).join('<br>')}</p></div>${kv('TRAVEL ALTERNATIVE', l.bw + ' — ' + l.bwTarget + ' × ' + l.bws + ' sets')}${kv('MAKE IT HARDER', l.bwHarder)}${vid(l.bwVideo, 'Alternative video')}`; }
  return `<div class="sheet" data-act="closeSheet"><div class="box">${h}<button class="btn sec2" style="width:100%;margin:18px 0 0" data-act="closeSheet">Close</button></div></div>`;
}

/* ---------- Settings ---------- */
function settingsView() {
  const sy = S.sync, st = S.state.settings;
  const loadEx = Object.entries(P.ex).sort((a, b) => a[1].name.localeCompare(b[1].name));
  const acct = !sy.configured
    ? `<div class="card"><b>Cloud sync is not set up yet</b><p class="note" style="margin:6px 0 0">Your data is saved on this device only. Follow README.md (Firebase setup, ~10 minutes) and paste your config into <code>firebase-config.js</code> to sync phone ↔ iPad ↔ laptop.</p></div>`
    : sy.user ? `<div class="card"><div class="hd"><div class="tag">☁</div><div><h4>${esc(sy.user.email)}</h4><div class="meta">${esc(sy.text)}</div></div></div><button class="btn sec2 sm" style="margin-top:12px" data-act="signout">Sign out</button></div>`
    : `<div class="card auth"><h4 style="margin-bottom:10px">Sign in to sync</h4><button class="btn" style="width:100%" data-act="google">Sign in</button>
       <div class="note" style="margin:8px 0 0">${esc(ui.authMsg || sy.text)}</div></div>`;
  return `${header()}<div class="sec"><h3>ACCOUNT & SYNC</h3></div>${acct}
  <div class="sec"><h3>PROGRAMME</h3></div>
  <div class="ctl">
   <div class="rw"><div class="lbl"><small>START DATE</small><b>Ends ${esc(fmtD(programEnd(startDate())))}</b></div><input type="date" id="sdate" value="${esc(startDate())}" class="dt"></div>
   <div class="rw"><div class="lbl"><small>PLAN</small><b>${paused() ? 'Paused since ' + esc(fmtD(new Date(S.state.settings.pause.since + 'T00:00:00'))) : 'Running'}</b></div>${`<div class="sw seg ${paused() ? 't' : ''}" data-act="pausetoggle" role="switch" aria-checked="${paused()}" tabindex="0"><i style="${paused() ? 'background:#F5B94A' : ''}"></i><span>RUNNING</span><span>PAUSED</span></div>`}</div>
  </div>
  <p class="note" style="margin:8px 18px 0">Pause when you travel somewhere you cannot train: nothing counts as missed, and on return the calendar moves on and each ladder drops one level (only if you were away a full calendar week). For trips where you can train, use Travel mode instead.</p>
  ${loadEx.length ? `<details class="card"><summary style="cursor:pointer;font-weight:800">Starting loads (lb)</summary><p class="note" style="margin:8px 0">Change a starting load before you first log that exercise. Later loads follow your logged results.</p>
   ${loadEx.map(([c, e]) => `<div class="fld" style="margin:8px 0"><label>${esc(e.name)} (${c})</label><input type="number" inputmode="decimal" data-sl="${c}" placeholder="${e.start}" value="${st.startLoads && st.startLoads[c] !== undefined ? st.startLoads[c] : ''}"></div>`).join('')}</details>` : ''}
  <div class="sec"><h3>REST DAYS</h3></div>
  <div class="card"><p class="note" style="margin:0 0 10px">Days you will not train (travel, family, a game). They are only a reminder on the Today screen - nothing is rescheduled and nothing counts as missed.</p>
   <div class="chk">${restDays().filter((d) => d >= todayISO()).map((d) => `<span class="tagd">${esc(fmtD(new Date(d + 'T00:00:00')))} <a href="#" data-act="restDel" data-v="${esc(d)}" style="color:var(--warn);margin-left:6px" aria-label="Remove">✕</a></span>`).join('') || '<span class="note" style="margin:0">None coming up</span>'}</div>
   <div style="display:flex;gap:8px;margin-top:12px"><input type="date" id="restdate" class="dt" style="flex:1"><button class="btn sm" data-act="restAdd">Add</button></div></div>
  <div class="sec"><h3>EXCEL TRACKER</h3></div>
  <div class="card"><p class="note" style="margin:0 0 10px">Your Excel file stays your master copy. Export the web log as CSV and run <b>ImportWebLog</b> in Excel (see README) — or export from Excel with <b>ExportWebLog</b> and import it here.</p>
   <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm" data-act="expCSV">Export CSV for Excel</button><button class="btn sec2 sm" data-act="impCSV">Import CSV from Excel</button></div>
   ${sy.user ? `<div style="margin-top:14px;border-top:1px solid var(--line);padding-top:12px"><b>Excel link (automatic refresh)</b><p class="note" style="margin:6px 0 10px">Lets the Excel tracker pull your logs straight from your own cloud copy (Windows desktop Excel). The code only opens your own workout logs - not any other account or file. Paste it into the EXCEL LINK CODE box on Excel's Home screen. Treat it like a password: don't share it.</p>
   <button class="btn sec2 sm" data-act="showCode">${ui.showCode ? 'Hide link code' : 'Show link code'}</button>
   ${ui.showCode ? `<textarea id="linkcode" readonly rows="4" style="width:100%;margin-top:10px;background:#0b1424;border:1px solid var(--line);border-radius:12px;color:var(--tx);padding:10px;font-size:12px">${esc(S.linkCode())}</textarea><button class="btn sm" style="margin-top:8px" data-act="copyCode">Copy code</button>` : ''}</div>` : ''}</div>
  <div class="sec"><h3>BACKUP</h3></div>
  <div class="card"><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sec2 sm" data-act="expJSON">Download backup (.json)</button><button class="btn sec2 sm" data-act="impJSON">Restore backup</button></div>
   <p class="note" style="margin:10px 0 0">Tip: tap Share → <b>Add to Home Screen</b> to install the app. Download a backup now and then — browsers can clear site data if a device is very low on storage.</p></div>
  <div class="sec"><h3>DANGER ZONE</h3></div><div class="card"><button class="btn danger sm" data-act="wipe">Erase data on this device</button><p class="note" style="margin:8px 0 0">${sy.user ? 'Signed in: your cloud copy is NOT deleted and will re-download.' : 'This permanently deletes local logs.'}</p></div>
  <input type="file" id="fileIn" accept=".csv,.json,text/csv,application/json" hidden>`;
}

/* ---------- render ---------- */
function render() {
  if (ui.work) return;
  setCal(S.state.settings);
  const scroll = window.scrollY;
  const body = { today: todayView, plan: planView, progress: progressView, library: libraryView, settings: settingsView }[ui.tab]();
  $app.innerHTML = body + nav() + (ui.sheet ? libSheet(ui.sheet) : '');
  if (ui.keep) { window.scrollTo(0, scroll); ui.keep = false; }
}
function download(name, text, type) {
  const blob = new Blob([text], { type }); const file = new File([blob], name, { type });
  if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) { navigator.share({ files: [file], title: name }).catch(() => {}); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
let pickMode = null;
const act = {
  tab: (v) => { ui.tab = v; ui.sheet = null; window.scrollTo(0, 0); render(); },
  goSettings: () => act.tab('settings'),
  step: (v) => { ui.viewK = Math.min(NSESS, Math.max(1, curK() + +v)); render(); },
  goNext: () => { ui.viewK = null; render(); },
  coach: (v) => { const [id, i] = v.split('|'); const c = coachCtx(); if (!c) return; const it = analyze(c).find((x) => x.id === id); if (!it || !it.actions[Number(i)]) return;
    S.saveSettings({ ...applyCoach(it.actions[Number(i)].op, c), ...coachDone(it, c) }); ver++; cache = null; render(); toast('Done - your next workouts are updated'); },
  coachNo: (v) => { const c = coachCtx(); if (!c) return; const it = analyze(c).find((x) => x.id === v); if (!it) return; S.saveSettings(coachDone(it, c)); ver++; cache = null; render(); toast('OK - I will look again after your next workouts'); },
  showCode: () => { ui.showCode = !ui.showCode; render(); },
  copyCode: async () => { const t = S.linkCode(); try { await navigator.clipboard.writeText(t); toast('Link code copied'); } catch { const el = document.getElementById('linkcode'); if (el) { el.select(); document.execCommand('copy'); toast('Link code copied'); } } },
  wtype: () => { S.setType(S.getType() === 'A' ? 'S' : 'A'); ui.viewK = null; },
  mode: () => { S.setMode(isTravel() ? 'HOME' : 'TRAVEL'); },
  prog: (v) => { const to = (v === 'T' || v === 'Q' || v === 'C') ? v : 'T'; const from = S.getProg(); if (to === from) return; let note = '';
    if (HYB(from) && HYB(to) && doneKeys(from).length) {
      const tHas = doneKeys(to).length > 0; const fn = PN[from], tn = PN[to];
      if (!tHas) { const n = weekDoneCount(from); setProgram(from); setCal(S.state.settings); if (n > 0 && !confirm(`You have already done ${n} workout(s) this week in the ${fn} plan. They will be carried over to the ${tn} plan where the exercises match, and you continue from the next workout. Switch?`)) return; }
      const c = collectSync(from);
      const shown = c.loads.slice(0, 12).join('\n') + (c.loads.length > 12 ? `\n+ ${c.loads.length - 12} more lifts` : '') + `\n+ ${c.nLad} bodyweight ladder levels`;
      const msg = `Copy your CURRENT weights and levels from the ${fn} plan to the ${tn} plan?\n\n${shown}\n\nOK = copy them` + (tHas ? ` (replaces the ${tn} plan's own current weights and levels from its next workout; its history stays)` : '') + `.\nCancel = ` + (tHas ? `keep the ${tn} plan's own numbers.` : `start the ${tn} plan from the standard starting weights.`);
      setProgram(from);
      if (confirm(msg)) { applySync(from, to, c, tHas); note = ' · current weights and levels copied'; }
      else { note = tHas ? " · kept this plan's own numbers" : ''; if (!tHas) { const st = S.state.settings; S.saveSettings({ [SDK2(to)]: freshStart(to, st[SDK2(from)] || PROGRAMS[from].startDate), joinWeek: { ...(st.joinWeek || {}), [to]: 1 } }); } }
      if (!tHas) { const m = importWeek(from, to); if (m) note += ` · ${m} finished workout(s) carried over`; }
    }
    setProgram(to); S.setProg(to); ui.viewK = null; ui.planW = null; ui.progSlot = null; ui.sheet = null; ver++; cache = null; window.scrollTo(0, 0); toast((to === 'C' ? 'Bodyweight programme' : 'Hybrid ' + PN[to] + ' plan') + note); },
  join: (v) => {   // first time on the 3-day plan: bring numbers and this week's finished workouts from the plan you were using
    const from = migSource(); const to = S.getProg(); if (!from) return;
    if (v === 'copy') { const c = collectSync(from); applySync(from, to, c, false); const m = importWeek(from, to); S.saveSettings({ migrated: { ...(S.state.settings.migrated || {}), [to]: 1 } }); ver++; cache = null; render(); toast('Done - weights copied' + (m ? ` · ${m} finished workout(s) carried over` : '')); }
    else { const st = S.state.settings; S.saveSettings({ migrated: { ...(st.migrated || {}), [to]: 1 }, [SDK2(to)]: freshStart(to, PROGRAMS[to].startDate), joinWeek: { ...(st.joinWeek || {}), [to]: 1 } }); ver++; cache = null; render(); toast('Starting from the standard weights'); }
  },
  restAdd: () => { const el = document.getElementById('restdate'); const v = el && el.value; if (!v) return toast('Pick a date first'); const cur = restDays(); if (!cur.includes(v)) cur.push(v); S.saveSettings({ restDays: cur.sort() }); render(); toast('Rest day added'); },
  restDel: (v) => { S.saveSettings({ restDays: restDays().filter((d) => d !== v) }); render(); },
  start: openWorkout,
  pausetoggle: () => (paused() ? act.resume() : act.pause()),
  pause: () => { if (!paused()) { S.saveSettings({ pause: { since: todayISO() } }); ui.viewK = null; toast('Plan paused'); } },
  resume: () => {
    const st = S.state.settings; if (!st.pause || !st.pause.since) return;
    const sd = startDate(); const rw = (d) => realWeekAt(d, sd);
    const add = Math.max(0, rw(todayISO()) - rw(st.pause.since)); const res = { T: [...((st.resumes || {}).T || [])], C: [...((st.resumes || {}).C || [])], H: [...((st.resumes || {}).H || [])], Q: [...((st.resumes || {}).Q || [])] };
    for (const key of ['T', 'C', 'H', 'Q']) { const lg = S.state.progs[key].logs; const done = Object.keys(lg).map(Number).filter((q) => isLogged(lg[q])); if (done.length) res[key].push(Math.max(...done)); }
    if (add > 0) S.saveSettings({ shiftWeeks: (st.shiftWeeks || 0) + add, resumes: res, pause: null }); else S.saveSettings({ pause: null });
    ui.viewK = null; ui.planW = null; ver++; cache = null; toast(add > 0 ? 'Welcome back - ladders dropped one level' : 'Welcome back - away under a week, nothing changes');
  },
  closeWork, saveWork,
  restToggle: () => { const w = ui.work; if (w.rest.left > 0) { clearInterval(w.rest.t); w.rest = { left: 0, total: 0, t: null }; updRest(); } else { const r = w.rows.find((x) => document.activeElement && document.activeElement.dataset.slot === x.slot) || w.rows[0]; startRest(restSec(r.rest)); } },
  planStep: (v) => { ui.planW = Math.min(P.weeks - 7, Math.max(1, (ui.planW || 1) + +v)); render(); },
  planNow: () => { ui.planW = null; render(); },
  openK: (v) => { ui.viewK = +v; ui.tab = 'today'; window.scrollTo(0, 0); render(); },
  libOpen: (v) => { ui.sheet = v; render(); },
  vid: (u) => { window.open(u, '_blank', 'noopener'); },
  peek: (v) => { ui.sheet = 'peek:' + v; render(); },
  closeSheet: () => { ui.sheet = null; render(); },
  signin: async () => { try { await S.auth.signIn(v('em'), v('pw')); ui.authMsg = ''; } catch (e) { ui.authMsg = nice(e); } render(); },
  signup: async () => { try { await S.auth.signUp(v('em'), v('pw')); ui.authMsg = ''; } catch (e) { ui.authMsg = nice(e); } render(); },
  google: async () => { try { await S.auth.google(); } catch (e) { ui.authMsg = nice(e); render(); } },
  resetpw: async () => { try { await S.auth.reset(v('em')); ui.authMsg = 'Password-reset email sent (check spam).'; } catch (e) { ui.authMsg = nice(e); } render(); },
  signout: async () => { ui.showCode = false; await S.auth.out(); render(); },
  expCSV: () => { const n = Object.keys(S.state.logs).length; if (!n) return toast('Nothing logged yet'); download(`Elite_${S.getProg() === 'Q' ? 'HYBRID4' : S.getProg() === 'T' ? 'HYBRID3' : 'BODYWEIGHT'}_web_log_${todayISO()}.csv`, toCSV(S.state.logs), 'text/csv'); },
  expJSON: () => download(`Elite_backup_${todayISO()}.json`, JSON.stringify({ app: 'elite-strength', v: 2, prog: S.getProg(), exported: new Date().toISOString(), logs: S.state.logs, settings: S.state.settings }, null, 1), 'application/json'),
  impCSV: () => { pickMode = 'csv'; document.getElementById('fileIn').click(); },
  impJSON: () => { pickMode = 'json'; document.getElementById('fileIn').click(); },
  wipe: () => { if (confirm('Erase ALL logs stored on this device?') && confirm('Really erase? Download a backup first if unsure.')) { S.resetLocal(); toast('Local data erased'); } },
};
const v = (id) => (document.getElementById(id) || {}).value || '';
const nice = (e) => { const c = (e && e.code) || ''; return ({ 'auth/invalid-credential': 'Wrong email or password.', 'auth/invalid-email': 'Enter a valid email.', 'auth/email-already-in-use': 'Account exists — use Sign in.', 'auth/weak-password': 'Password needs 6+ characters.', 'auth/popup-closed-by-user': 'Sign-in cancelled.', 'auth/network-request-failed': 'No connection — try again online.', 'auth/missing-password': 'Enter your password.' })[c] || (c || String(e)); };

document.addEventListener('click', (ev) => {
  const t = ev.target.closest('[data-act]'); if (!t) return; if (t.classList.contains('sheet') && ev.target !== t) return; ev.preventDefault();
  const f = act[t.dataset.act]; if (f) f(t.dataset.v);
});
document.addEventListener('keydown', (ev) => { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.dataset && (['mode', 'wtype', 'pausetoggle', 'pause', 'resume', 'peek'].includes(ev.target.dataset.act))) { ev.preventDefault(); act[ev.target.dataset.act](); } });
document.addEventListener('input', (ev) => {
  const t = ev.target;
  if (t.dataset && t.dataset.slot && ui.work) {
    const e = ui.work.draft.entries[t.dataset.slot]; const i = +t.dataset.i; while (e.reps.length < i) e.reps.push('');
    e.reps[i] = t.value === '' ? '' : Math.max(0, Math.min(999, Math.floor(Number(t.value)))); t.classList.toggle('ok', t.value !== ''); updProg(); persistDraft();
  } else if (t.dataset && t.dataset.man && ui.work) {
    const e = ui.work.draft.entries[t.dataset.man]; if (t.value === '' || (t.tagName === 'SELECT' && Number(t.value) === (ui.work.rows.find((x) => x.slot === t.dataset.man) || {}).rung)) delete e.man; else e.man = Number(t.value); persistDraft();
  } else if (t.id === 'wdate' && ui.work) { ui.work.draft.date = t.value; persistDraft(); }
  else if (t.id === 'wnotes' && ui.work) { ui.work.draft.notes = t.value; persistDraft(); }
  else if (t.id === 'libq') { ui.lib = t.value; const pos = t.selectionStart; ui.keep = true; render(); const n = document.getElementById('libq'); n.focus(); n.setSelectionRange(pos, pos); }
});
document.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.dataset && t.dataset.slot && ui.work && t.value !== '') { const r = ui.work.rows.find((x) => x.slot === t.dataset.slot); startRest(restSec(r.rest)); }
  else if (t.id === 'pslot') { ui.progSlot = t.value; render(); }
  else if (t.id === 'sdate2' && t.value) { S.saveSettings({ [SDKEY()]: t.value }); }
  else if (t.id === 'sdate') { S.saveSettings({ [SDKEY()]: t.value || null }); }
  else if (t.dataset && t.dataset.sl !== undefined) { const sl = { ...(S.state.settings.startLoads || {}) }; if (t.value === '') delete sl[t.dataset.sl]; else sl[t.dataset.sl] = Number(t.value); S.saveSettings({ startLoads: sl }); }
  else if (t.id === 'fileIn' && t.files[0]) {
    const f = t.files[0]; const rd = new FileReader();
    rd.onload = () => { try {
      if (pickMode === 'csv') { const r = fromCSV(String(rd.result)); const n = Object.keys(r.logs).length; if (!n) return toast('No usable rows found'); if (!confirm(`Import ${r.rows} exercise rows from ${n} session(s)${r.skipped ? ` (${r.skipped} skipped)` : ''}? Existing sessions with the same number are overwritten.`)) return; Object.entries(r.logs).forEach(([k, l]) => S.saveLog(+k, l)); toast(`Imported ${n} session(s)`); }
      else { const j = JSON.parse(String(rd.result)); if (!j.logs) throw new Error('not a backup file'); if ((j.prog || 'T') !== S.getProg()) throw new Error('this backup belongs to the ' + ((j.prog || 'T') === 'C' ? 'BODYWEIGHT' : (j.prog || 'T') === 'H' ? 'HYBRID 5' : (j.prog || 'T') === 'Q' ? 'HYBRID 4' : (j.prog || 'T') === 'T' ? 'HYBRID 3' : 'another') + ' programme - switch programme first'); if (!confirm(`Restore ${Object.keys(j.logs).length} sessions from backup?`)) return; S.replaceAll(j.logs, j.settings); toast('Backup restored'); }
    } catch (e) { toast('Import failed: ' + e.message); } t.value = ''; };
    rd.readAsText(f);
  }
});
let lastTouch = 0, pending = null;
document.addEventListener('touchstart', () => { lastTouch = Date.now(); }, { passive: true });
document.addEventListener('pointerdown', () => { lastTouch = Date.now(); }, { passive: true });
// iPhone/iPad home-screen apps drop the keyboard if the page is redrawn while you tap a field, so redraws wait for a quiet moment.
function safeRender() {
  if (ui.work) return;
  const a = document.activeElement;
  if ((a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && a.id !== 'libq') || Date.now() - lastTouch < 1500) { clearTimeout(pending); pending = setTimeout(safeRender, 800); return; }
  render();
}
// make sure a tap on a field always focuses it (needed in iOS standalone mode)
document.addEventListener('touchend', (ev) => { const t = ev.target.closest && ev.target.closest('input:not([type=file]),textarea'); if (t && document.activeElement !== t && !t.readOnly) { try { t.focus({ preventScroll: false }); } catch {} } }, { passive: true });
S.onChange(() => { ver++; safeRender(); });
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
render();
setProgram(S.getProg());
S.init().then(() => { setProgram(S.getProg()); ver++; render(); });
window.__app = { ui, S, act };
