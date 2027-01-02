// Progression engine: a faithful port of the Excel tracker's Log-sheet logic, for both programmes.
import PC from './program_c.js';
import PF from './program_f.js';
import PQ from './program_q.js';
import PT from './program_t.js';
export const MAX_REPS_SLOTS = 5;
// Calendar state shared by both programmes: pauses shift the calendar; resumes list session numbers after which each ladder drops one rung.
const CAL = { shift: 0, pause: null, resumes: { C: [], F: [], Q: [], T: [] }, join: {}, force: {}, now: null };
export function setCal(st = {}) {
  CAL.shift = Number(st.shiftWeeks) || 0; CAL.pause = st.pause && st.pause.since ? st.pause.since : null;
  CAL.resumes = { T: (st.resumes && st.resumes.T) || [], C: (st.resumes && st.resumes.C) || [], F: (st.resumes && st.resumes.F) || [], Q: (st.resumes && st.resumes.Q) || [] }; CAL.join = st.joinWeek || {}; CAL.force = st.forceDeload || {}; CAL.now = st.now || null;
}
export const calState = () => ({ ...CAL });
function make(P) {

const SPW = P.spw || 4;
// week 1 and the last week are short (edgeLen sessions); every other week has SPW sessions
const SESSW = [], SESSL = [], WSTART = [0];
for (let w = 1; w <= P.weeks; w++) { const n = w === 1 ? (P.firstLen || P.edgeLen || SPW) : w === P.weeks ? (P.edgeLen || SPW) : SPW; WSTART[w] = SESSW.length + 1; const lets = (w === 1 && P.wk1) ? P.wk1 : (w === P.weeks && P.wkLast) ? P.wkLast : P.let; for (let i = 0; i < n; i++) { SESSW.push(w); SESSL.push(lets[i]); } }
const NSESS = SESSW.length;
const weekOf = (k) => SESSW[Math.min(NSESS, Math.max(1, k)) - 1];
const weekSessions = (w) => { const a = WSTART[w], b = WSTART[w + 1] || NSESS + 1; return Array.from({ length: b - a }, (_, i) => a + i); };


const RW = (P.id === 'F' || P.id === 'Q' || P.id === 'T') ? 'level' : 'rung';
const JW = () => Math.max(1, Number(CAL.join[P.id]) || 1);   // week this programme was joined (earlier weeks are not counted as missed)
const variant = (slot, t, w = 1) => (P.variants && P.variants[slot]) ? P.variants[slot].map[String(w % P.variants[slot].mod)] : P.id !== 'W' ? slot :
  slot === 'B1' ? (['T3', 'T4', 'T5'].includes(t) ? 'B1J' : 'B1P')
  : slot === 'C1' ? (['T3', 'T5'].includes(t) ? 'C1C' : 'C1P')
  : slot;

const isDl = (w) => (w <= P.lastBuild && w % 4 === 0 && w >= (P.firstDeload || 4)) || ((CAL.force[P.id] || []).indexOf(w) >= 0);   // + weeks the coach moved forward early
function blockOf(w) { if (P.adapt && w <= P.adapt) return P.blockAdapt; return w <= P.lastBuild ? P.blocks[Math.floor((w - 1) / 4)] : P.blocks[P.blocks.length - 1]; }
function groupsFor(sd, w) {
  const g = P.groups[sd].slice();
  if (P.rotg[sd]) g.push(P.rotg[sd][w % 2 === 1 ? 0 : 1]);
  if (P.xg && P.xg[sd]) { const x = P.xg[sd]; g.splice(x.at, 0, ...(isDl(w) ? x.deload : x.normal)); }
  return g;
}
function sessionInfo(k) {
  const w = SESSW[k - 1];
  const sd = SESSL[k - 1];
  const b = blockOf(w);
  return { k, w, sd, block: b, type: b.type, deload: isDl(w), title: (w === 1 && P.wk1Day && P.wk1Day[sd]) ? P.wk1Day[sd] + P.names[sd].slice(3) : P.names[sd], est: P.est[k - 1],
           groups: groupsFor(sd, w) };
}
function tagsFor(sd, w) {
  const m = {};
  groupsFor(sd, w).forEach(([cs], gi) => cs.forEach((c, ci) => { m[c] = cs.length === 1 ? `${gi + 1}` : `${gi + 1}${'abc'[ci]}`; }));
  return m;
}
const nums = (arr) => (arr || []).filter((x) => x !== null && x !== undefined && x !== '' && Number.isFinite(Number(x))).map(Number);
const allTop = (p) => { const r = nums(p.reps); return r.length === p.sets && Math.min(...r) >= p.max; };
const belowMin = (p) => { const r = nums(p.reps); return r.length > 0 && Math.min(...r) < p.min; };
const rangeTxt = (a, b) => (a === b ? `${a}` : `${a}-${b}`);

function isLogged(log) {
  if (!log || !log.entries) return false;
  return Object.values(log.entries).some((e) => nums(e.reps).reduce((a, b) => a + b, 0) > 0);
}

/**
 * Compute every exercise row for sessions 1..upTo.
 * logs: {k: {travel:'Y'|'N', date, entries:{slot:{code, reps:[..]}}}}
 * settings: {startLoads:{code:lb}, ladderStart:{slot:rung}}
 * viewK / viewTravel: the unlogged session on screen and the current Home/Travel mode.
 */
function compute(logs, settings, upTo, viewK = 0, viewTravel = false) {
  const last = {};
  const sessions = [];
  const st = settings || {};
  // sync points: "copy my current weights/levels from the other Hybrid plan" - an override applied once per exercise slot at the first normal (non-deload, non-travel) session on or after the sync session
  const SY = (st.sync && st.sync[P.id]) || []; const syUsed = new Set();
  const syFor = (slot, k) => { let best = null; SY.forEach((e, i) => { if (e.k <= k && e.v && e.v[slot] && !syUsed.has(i + '|' + slot) && (!best || e.k >= best.e.k)) best = { e, i }; }); return best; };
  // temporary extra set the coach added for a few weeks: {slot:{from,to}}
  const XS = (st.extra && st.extra[P.id]) || {};
  const xset = (slot, w, off) => (!off && XS[slot] && w >= XS[slot].from && w <= XS[slot].to) ? 1 : 0;
  const syUse = (slot, k) => SY.forEach((e, i) => { if (e.k <= k) syUsed.add(i + '|' + slot); });
  for (let k = 1; k <= upTo; k++) {
    const si = sessionInfo(k);
    const log = logs[k];
    const travel = log ? log.travel === 'Y' : (k === viewK && viewTravel);
    const tags = tagsFor(si.sd, si.w);
    const rows = [];
    for (const [cs] of si.groups) for (const slot of cs) {
      const t = si.type;
      const reps = log && log.entries && log.entries[slot] ? log.entries[slot].reps : [];
      const manRaw = log && log.entries && log.entries[slot] ? log.entries[slot].man : undefined;
      const hasMan = !travel && manRaw !== undefined && manRaw !== null && manRaw !== '' && Number.isFinite(Number(manRaw));
      let row;
      if (P.ladders[slot]) {
        const L = P.ladders[slot]; const maxRung = L.items.length;
        const start = (st.ladderStart && st.ladderStart[(P.id === 'W' ? '' : P.id + '.') + slot]) || L.start;
        const p = last[slot];
        let rung;
        if (!p) rung = start;
        else if (si.deload) rung = p.rung;
        else if (p.travel) rung = p.rung;
        else rung = (P.id === 'C' && p.w <= 4) ? p.rung : allTop(p) ? Math.min(maxRung, p.rung + 1) : p.rung;   // tendon base: no rung changes in weeks 1-4 (bodyweight)
        if (p && (CAL.resumes[P.id] || []).some((b) => p.k <= b && b < k)) rung = Math.max(1, rung - 1);   // returned from a pause: drop one rung
        if (!travel && !si.deload) { const b = syFor(slot, k); if (b) { if (!hasMan) rung = Math.min(maxRung, Math.max(1, Math.round(Number(b.e.v[slot].rung)))); syUse(slot, k); } }
        if (hasMan) rung = Math.min(maxRung, Math.max(1, Math.round(Number(manRaw))));
        const it = L.items[rung - 1];
        const sets = (travel ? L.bws : (si.deload || (P.adapt && si.w <= P.adapt)) ? Math.max(2, it.sets - 1) : it.sets) + xset(slot, si.w, travel || si.deload);
        row = { k, w: si.w, sd: si.sd, slot, code: slot, kind: 'ladder', tag: tags[slot], deload: si.deload, travel,
          name: travel ? L.bw : it.name, video: travel ? L.bwVideo : it.video, sets, target: travel ? L.bwTarget : it.target,
          rung, rungMax: maxRung, man: hasMan ? Number(manRaw) : null, load: null, min: it.min, max: it.max, unit: it.unit, rest: L.rest, reps, harder: L.bwHarder,
          cues: L.cues, title: L.title, nextName: rung < maxRung ? L.items[rung].name : null };
        let nx;
        const r = nums(reps);
        if (travel) nx = 'Travel - bodyweight alternative';
        else if (si.deload) nx = 'Deload - no progression';
        else if (r.length === 0) nx = 'Planned';
        else if (r.length === sets && Math.min(...r) >= row.max) nx = rung >= maxRung ? ('Top ' + RW + ' reached') : (P.id === 'C' && si.w <= 4) ? ('✓ Top of range - tendon base: ' + RW + ' upgrades from week 5') : `⬆ UPGRADE next time → ${row.nextName}`;
        else nx = ('= Hold ' + RW + ' - build reps/time');
        row.next = nx;
        if (!si.deload) last[slot] = { code: slot, type: t, rung, reps, sets, max: row.max, min: row.min, travel, load: 0, w: si.w, k };
      } else {
        const code = variant(slot, t, si.w); const e = P.ex[code];
        const [s, mn, mx] = P.scheme[e.cls][t];
        const sets = (travel ? e.bws : si.deload ? Math.max(2, s - 1) : s) + xset(slot, si.w, travel || si.deload);
        // inc/cap come from the active stage (below)
        const slb = (st.startLoadsBy && st.startLoadsBy[P.id]) || {};
        const start = (slb[code] !== undefined && slb[code] !== '') ? Number(slb[code]) : (st.startLoads && st.startLoads[code] !== undefined && st.startLoads[code] !== '') ? Number(st.startLoads[code]) : e.start;
        const p = last[slot];
        const stOf = (cd, n) => { const x = P.ex[cd]; if (n === 1) return { name: x.name, video: x.video, inc: x.inc, cap: x.cap, trig: x.trig, carry: 1 }; return x.stages[n - 2]; };
        let load, stage;
        if (!p) { load = start; stage = 1; }
        else if (si.deload) { stage = p.stage; load = Math.max(0, Math.round(p.load * P.deloadFactor / stOf(code, stage).inc) * stOf(code, stage).inc); }
        else {
          const ps = stOf(p.code, p.stage), pmax = 1 + (P.ex[p.code].stages || []).length;
          let base;
          if (p.travel) { stage = p.stage; base = p.load; }
          else if (allTop(p) && p.load + ps.inc > ps.cap && p.stage < pmax) {
            stage = p.stage + 1; const ns = stOf(code, stage);
            base = Math.max(ns.inc, Math.min(ns.cap, Math.round(p.load * ns.carry / ns.inc) * ns.inc));
          } else {
            stage = p.stage; const cs = stOf(code, stage);
            if (allTop(p)) base = Math.min(cs.cap, p.load + cs.inc);
            else if (belowMin(p)) base = Math.max(cs.inc, p.load - cs.inc);
            else base = p.load;
          }
          if (p.code !== code || p.type !== t) {
            const pe = P.ex[p.code]; const cs = stOf(code, stage);
            base = Math.max(0, Math.min(cs.cap, Math.round(base * P.factor[e.cls][t] / P.factor[pe.cls][p.type] * e.ratio / pe.ratio / cs.inc) * cs.inc));
          }
          load = base;
        }
        if (!travel && !si.deload) {
          const b = syFor(slot, k);
          if (b) {
            if (!hasMan) {
              const v = b.e.v[slot]; const pe = P.ex[v.code] || e; let ld = Number(v.load); const ic = stOf(code, stage).inc;
              if (v.code !== code || v.t !== t) { ld = ld * e.ratio / pe.ratio * P.factor[e.cls][t] / P.factor[pe.cls][v.t || t]; ld = Math.round(ld / ic) * ic; }
              load = Math.max(0, ld); stage = 1;
            }
            syUse(slot, k);
          }
        }
        if (hasMan) load = Number(manRaw);
        const cur = stOf(code, stage), mxs = 1 + (e.stages || []).length;
        const inc = cur.inc, cap = cur.cap;
        const nextStageName = stage < mxs ? e.stages[stage - 1].name : '';
        row = { k, w: si.w, sd: si.sd, slot, code, kind: 'load', tag: tags[slot], deload: si.deload, travel,
          name: travel ? e.bw : cur.name, video: travel ? e.bwVideo : cur.video, sets, target: travel ? e.bwTarget : rangeTxt(mn, mx),
          rung: null, stage, stageMax: mxs, man: hasMan ? Number(manRaw) : null, load, min: mn, max: mx, unit: e.cls === 'CARRY' ? 'sec' : 'reps', rest: e.rest, reps, harder: e.bwHarder,
          cues: e.cues, title: cur.name, inc, cap, upg: e.upg, trig: cur.trig, cls: e.cls, nextStageName };
        const r = nums(reps);
        let nx;
        if (travel) nx = 'Travel - bodyweight alternative';
        else if (si.deload) nx = 'Deload - no progression';
        else if (r.length === 0) nx = 'Planned';
        else if (r.length === sets && Math.min(...r) >= mx) {
          if (load + inc > cap) nx = mxs > 1 ? (stage < mxs ? `⬆ UPGRADE next time → ${nextStageName}` : 'Top stage reached - load capped') : `⬆ UPGRADE → ${e.upg}`;
          else if (load >= cur.trig) nx = `▲ +${inc} lb next` + (mxs > 1 ? (stage < mxs ? ` · ⬆ next stage: ${nextStageName}` : '') : ` · ⬆ consider: ${e.upg}`);
          else nx = `▲ +${inc} lb next`;
        }
        else if (Math.min(...r) < mn) nx = `▼ -${inc} lb next (below min reps)`;
        else nx = '= Hold load - add reps';
        row.next = nx;
        row.volume = travel ? 0 : (e.cls === 'CARRY' ? load * r.length : load * r.reduce((a, b) => a + b, 0));
        if (!si.deload) last[slot] = { code, type: t, load, reps, sets, max: mx, min: mn, travel, stage };
      }
      rows.push(row);
    }
    sessions.push({ ...si, travel, rows, logged: isLogged(log), date: log ? log.date : null });
  }
  return sessions;
}

// ---- calendar-week model: a workout can be done any time in its own calendar week; unlogged workouts of past weeks are Missed and never repeated.
const OPTL = P.optional || [];
const isOpt = (k) => OPTL.includes(SESSL[k - 1]);
const typeOk = (k, type) => (P.fixedDays || P.noTypes) ? true : ((SESSL[k - 1] === 'D') === (type === 'A'));
const dayLetter = (now) => { const d = (now ? new Date(now) : CAL.now ? new Date(CAL.now + 'T00:00:00') : new Date()).getDay(); return (P.let || 'ABCDE')[Math.min(d === 0 ? 7 : d, 5) - 1]; };
function progWeek(startDate = P.startDate, now = CAL.now ? new Date(CAL.now + 'T00:00:00') : new Date()) {
  const fm = weekStart(2, startDate, true); let T = CAL.pause ? new Date(CAL.pause + 'T00:00:00') : new Date(now);
  T = new Date(T.getFullYear(), T.getMonth(), T.getDate());
  if ((P.mondayStart || P.rolling) && T < weekStart(1, startDate, true)) return 0;   // before the programme starts: nothing is open yet
  const rw = T < fm ? 1 : Math.floor(Math.round((T - fm) / 86400000) / 7) + 2;
  return Math.min(P.weeks, Math.max(1, rw - CAL.shift));
}
const realWeekAt = (dstr, startDate = P.startDate) => { const fm = weekStart(2, startDate, true); const T = new Date(dstr + 'T00:00:00'); return T < fm ? 1 : Math.floor(Math.round((T - fm) / 86400000) / 7) + 2; };
const weekDoneAt = (w, logs) => weekSessions(w).every((x) => isOpt(x) || isLogged(logs[x]));
const statusOf = (k, logs, cw) => isLogged(logs[k]) ? 'done' : SESSW[k - 1] < cw ? (isOpt(k) ? 'skipped' : 'missed') : SESSW[k - 1] === cw ? 'open' : (P.earlyUnlock && SESSW[k - 1] > 1 && weekDoneAt(SESSW[k - 1] - 1, logs)) ? 'open' : 'future';   // next week opens the moment the last workout of the week is logged
function weekState(logs, type = 'S', startDate = P.startDate, now) {
  const cw = progWeek(startDate, now);
  if (cw === 0) return { cw, next: 1, complete: false, notStarted: true };
  // today's own workout first (this includes the optional Thursday session on a Thursday)
  if (P.fixedDays) { const dl = (cw === 1 && P.wk1Days) ? P.wk1Days[(now ? new Date(now) : CAL.now ? new Date(CAL.now + 'T00:00:00') : new Date()).getDay()] : dayLetter(now); const kk = weekSessions(cw).find((x) => SESSL[x - 1] === dl && !isLogged(logs[x])); if (kk) return { cw, next: kk, complete: false }; }
  // otherwise the first unlogged REQUIRED workout of this week (optional ones never hold a week open)
  for (const k of weekSessions(cw)) if (typeOk(k, type) && !isLogged(logs[k]) && !isOpt(k)) return { cw, next: k, complete: false };
  for (let k = WSTART[cw + 1] || NSESS + 1; k <= NSESS; k++) if (typeOk(k, type) && !isLogged(logs[k]) && !isOpt(k)) return { cw, next: k, complete: true };
  return { cw, next: NSESS, complete: true, ended: true };
}
const nextSession = (logs, type = 'S', startDate, now) => weekState(logs, type, startDate, now).next;
const missedCount = (logs, startDate, now) => { const cw = progWeek(startDate, now); let n = 0; for (let k = 1; k <= NSESS; k++) if (SESSW[k - 1] < cw && SESSW[k - 1] >= JW() && !isLogged(logs[k]) && !isOpt(k)) n++; return n; };
// workout letters missed in each of the last three programme weeks
function missStreak(logs, startDate, now) {
  const cw = progWeek(startDate, now); const out = [];
  for (const L of P.let) {
    if (OPTL.includes(L)) continue;
    let ok = true;
    for (let w = cw - 1; w >= cw - 3; w--) {
      if (w < JW()) { ok = false; break; }
      const k = weekSessions(w).find((x) => SESSL[x - 1] === L);
      if (!k || isLogged(logs[k])) { ok = false; break; }
    }
    if (ok) out.push(L);
  }
  return out;
}
// Week 1 runs from the start date to the following Sunday; week 2 starts on the first Monday after the start date; the last week is 3 days long.
const isoDay = (d) => d.getDay() || 7;
const normStart = (sd) => { if (!P.mondayStart) return sd; const d = new Date(sd + 'T00:00:00'); d.setDate(d.getDate() + ((8 - isoDay(d)) % 7)); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };   // Hybrid starts on a Monday: any other date rounds forward to the next Monday
function weekStart(w, startDate = P.startDate, raw = false) {
  const s = new Date(normStart(startDate) + 'T00:00:00');
  if (P.rolling) {   // week 1 runs from the start date to the first Saturday at least 4 days later; every later week is Sunday-Saturday
    if (w === 1) return s;
    const d0 = 6 - s.getDay(); s.setDate(s.getDate() + (d0 < 4 ? d0 + 7 : d0) + 1 + (w - 2 + (raw ? 0 : CAL.shift)) * 7); return s;
  }
  if (w > 1) s.setDate(s.getDate() + (8 - isoDay(s)) + (w - 2 + (raw ? 0 : CAL.shift)) * 7);
  else if (P.sunStart) s.setDate(s.getDate() - 1);   // week 1 opens on the Sunday before the first Monday
  return s;
}
function programEnd(startDate = P.startDate) {
  const s = weekStart(P.weeks, startDate); s.setDate(s.getDate() + (P.endSun ? 6 : (P.edgeLen || SPW) - 1)); return s;
}
function weekDates(w, startDate = P.startDate) {
  const s = weekStart(w, startDate);
  const e = new Date(s);
  if (w === 1) { if (P.rolling) { const d0 = 6 - s.getDay(); e.setDate(e.getDate() + (d0 < 4 ? d0 + 7 : d0)); } else e.setDate(e.getDate() + (P.sunStart ? 7 : 7 - isoDay(s))); } else e.setDate(e.getDate() + 6);
  const end = programEnd(startDate);
  return [s, e > end ? end : e];
}


return { isDeload: isDl, P, SPW, NSESS, weekOf, weekSessions, blockOf, groupsFor, sessionInfo, tagsFor, isLogged, compute, nextSession, programEnd, weekDates, variant, progWeek, realWeekAt, statusOf, weekState, missedCount, missStreak };
}
const ENG = { T: make(PT), C: make(PC), F: make(PF), Q: make(PQ) };
let cur = 'T';
export let SPW = ENG.F.SPW, NSESS = ENG.F.NSESS;
export const setProgram = (k) => { cur = ENG[k] ? k : 'T'; SPW = ENG[cur].SPW; NSESS = ENG[cur].NSESS; };
export const weekOf = (...a) => ENG[cur].weekOf(...a);
export const weekSessions = (...a) => ENG[cur].weekSessions(...a);
export const getProgramKey = () => cur;
export const PROGRAMS = { T: PT, C: PC, F: PF, Q: PQ };
export const PROGRAM = new Proxy({}, { get: (_, k) => ENG[cur].P[k], has: (_, k) => k in ENG[cur].P });
export const blockOf = (...a) => ENG[cur].blockOf(...a);
export const groupsFor = (...a) => ENG[cur].groupsFor(...a);
export const sessionInfo = (...a) => ENG[cur].sessionInfo(...a);
export const tagsFor = (...a) => ENG[cur].tagsFor(...a);
export const isLogged = (...a) => ENG.T.isLogged(...a);
export const compute = (...a) => ENG[cur].compute(...a);
export const isDeload = (...a) => ENG[cur].isDeload(...a);
export const nextSession = (...a) => ENG[cur].nextSession(...a);
export const programEnd = (...a) => ENG[cur].programEnd(...a);
export const weekDates = (...a) => ENG[cur].weekDates(...a);
export const progWeek = (...a) => ENG[cur].progWeek(...a);
export const realWeekAt = (...a) => ENG[cur].realWeekAt(...a);
export const statusOf = (...a) => ENG[cur].statusOf(...a);
export const weekState = (...a) => ENG[cur].weekState(...a);
export const missedCount = (...a) => ENG[cur].missedCount(...a);
export const missStreak = (...a) => ENG[cur].missStreak(...a);
export const variant = (...a) => ENG[cur].variant(...a);
export const computeFor = (k, ...a) => ENG[k].compute(...a);
