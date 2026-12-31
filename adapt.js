// Adaptive coach: reads what you logged and proposes changes. It never changes anything by itself - every suggestion is a card you accept or dismiss.
// Pure functions: everything comes in through `ctx`, nothing is read from the page or storage.
export const STALL_N = 3;                         // a lift/level that has not moved for this many logged sessions is "stalled"
export const PUSH = ['A1', 'A2', 'D2', 'E3'];
export const PULL = ['C1', 'C2', 'C3', 'C4', 'D8', 'B8'];
export const PULLUP_SLOTS = ['C1', 'D8'];         // the two vertical-pull ladders (slow negatives -> chin-ups -> pull-ups -> weighted)
export const PULLUP_GOAL = 10;
// which exercise slots mean what, per plan family (Hybrid 3/4/5-day share one set; Bodyweight has its own)
const CFG = {
  hy: { push: PUSH, pull: PULL, pullup: PULLUP_SLOTS, rows: ['C2', 'B8'], pushLag: ['A1', 'A2'], pullLag: ['C2', 'C3'], road: 'C1', chin: 2, strict: 3 },
  bw: { push: ['A1', 'A2', 'D5'], pull: ['B1', 'B2', 'B3'], pullup: ['B1'], rows: ['B2'], pushLag: ['A1', 'A2'], pullLag: ['B2', 'B3'], road: 'B1', chin: 2, strict: 3 },
};
const cfgOf = (ctx) => (ctx.P && ctx.P.id === 'C' ? CFG.bw : CFG.hy);
const planSlots = (ctx) => { const o = new Set(); ctx.sessions.forEach((s) => s.rows.forEach((r) => o.add(r.slot))); return o; };
const nums = (a) => (a || []).filter((x) => x !== '' && x !== null && x !== undefined).map(Number).filter(Number.isFinite);
const val = (r) => (r.kind === 'ladder' ? r.rung : r.load);
const allTopRow = (r) => { const n = nums(r.reps); return n.length === r.sets && Math.min(...n) >= r.max; };
const rest = (n) => Math.round(n * 10) / 10;

// every logged, normal (not travel, not deload) appearance of a slot, oldest first
export function history(ctx, slot) {
  const out = [];
  ctx.sessions.forEach((s, i) => {
    const k = i + 1; if (!ctx.logs[k] || !ctx.isLogged(ctx.logs[k])) return;
    const r = s.rows.find((x) => x.slot === slot); if (!r || r.travel || r.deload || !nums(r.reps).length) return;
    out.push({ k, row: r, type: s.type, w: s.w });
  });
  return out;
}
// the first planned (not deload) appearance after session k
function planned(ctx, slot, afterK) {
  for (let k = afterK + 1; k <= ctx.sessions.length; k++) { const s = ctx.sessions[k - 1]; const r = s.rows.find((x) => x.slot === slot); if (r && !r.deload && !r.travel) return { k, row: r, type: s.type, w: s.w }; }
  return null;
}
const coachK = (ctx, key) => Number((ctx.coach || {})[key]) || 0;

// how many times a week a slot appears (the daily forearm block appears every workout, so it needs proportionally more sessions before it counts as stalled)
const perWeek = (ctx, slot) => { const by = {}; ctx.sessions.forEach((s) => { if (s.rows.some((x) => x.slot === slot)) by[s.w] = (by[s.w] || 0) + 1; }); return Math.max(1, ...Object.values(by)); };
function stallFor(ctx, slot) {
  const NN = STALL_N * perWeek(ctx, slot);
  const h = history(ctx, slot).filter((a) => a.k > coachK(ctx, slot));
  if (h.length < NN) return null;
  const a = h.slice(-NN); const nx = planned(ctx, slot, a[NN - 1].k); if (!nx) return null;
  const v0 = val(a[0].row);
  if (!a.every((x) => val(x.row) === v0 && x.row.code === a[0].row.code && x.type === a[0].type)) return null;
  if (val(nx.row) !== v0 || nx.row.code !== a[0].row.code) return null;           // it moved (or changed lift): not stalled
  if (a.some((x) => allTopRow(x.row))) return null;
  const r = a[NN - 1].row;
  if (r.kind === 'ladder' ? r.rung >= r.rungMax : false) return null;
  return { a, nx, r };
}

// the first week that has not been started yet (a coach change should never touch sessions you already logged)
export function targetWeek(ctx) {
  const lastK = ctx.lastK; const lastS = ctx.sessions[lastK - 1]; const nxt = ctx.sessions[lastK];
  if (!lastS) return ctx.cw; if (!nxt) return lastS.w + 1;
  return nxt.w === lastS.w ? lastS.w + 1 : nxt.w;
}

export function analyze(ctx) {
  const items = []; const P = ctx.P; const cfg = cfgOf(ctx); const here = planSlots(ctx);
  // ---- 1) plateau: 3 stalled sessions on a lift or a ladder level
  const slots = []; ctx.sessions.forEach((s) => s.rows.forEach((r) => { if (!slots.includes(r.slot)) slots.push(r.slot); }));
  for (const slot of slots) {
    const st = stallFor(ctx, slot); if (!st) continue;
    const { a, nx, r } = st; const best = Math.max(...a.map((x) => Math.max(...nums(x.row.reps))));
    const worst = rest(a.reduce((q, x) => q + Math.min(...nums(x.row.reps)), 0) / a.length);
    const target = `${r.min}-${r.max}${r.unit && r.unit !== 'reps' ? ' ' + r.unit : ''}`;
    const isPull = cfg.pullup.includes(slot);
    if (r.kind === 'ladder') {
      const acts = [];
      if (r.rung > 1) acts.push({ label: `Drop to level ${r.rung - 1} and rebuild`, op: { type: 'sync', slot, rung: r.rung - 1 } });
      const sup = isPull ? cfg.rows.filter((q) => here.has(q)) : [slot];
      if (sup.length) acts.push({ label: isPull ? 'Add 1 extra row set for 4 weeks' : 'Add 1 extra set for 4 weeks', op: { type: 'extra', slots: sup } });
      const lead = isPull
        ? (r.rung < cfg.chin ? 'Pulling strength comes first: build clean, slow reps on the easier version, plus rows, before pull-ups.'
          : r.rung === cfg.chin ? 'The chin-up is the doorway to the pull-up. More rows and clean slow reps get you through it.'
          : 'You are on the real pull-up now. Rows and a lower level with more clean reps usually unlock the next rep.')
        : 'A small step back with more clean reps usually gets you past a sticking point.';
      items.push({ id: 'stall:' + slot, key: slot, kind: 'stall', slot, title: `${r.name.replace(/\s*\(.*$/, '')} · stuck on level ${r.rung}`,
        text: `Same level for ${a.length} sessions (best set ${best}, average weakest set ${worst}, target ${target}). ${lead}`, actions: acts });
    } else {
      const inc = (P.ex[r.code] && P.ex[r.code].inc) || 5; const cap = (P.ex[r.code] && P.ex[r.code].cap) || 999;
      if (r.load >= cap) continue;                                                         // sitting at a deliberate cap is not a plateau
      const nl = Math.max(0, Math.round(r.load * 0.9 / inc) * inc);
      const acts = [];
      if (nl < r.load) acts.push({ label: `Drop to ${nl} lb and rebuild`, op: { type: 'sync', slot, code: r.code, load: nl, t: nx.type } });
      acts.push({ label: 'Add 1 extra set for 4 weeks', op: { type: 'extra', slots: [slot] } });
      items.push({ id: 'stall:' + slot, key: slot, kind: 'stall', slot, title: `${r.name} · stuck at ${r.load} lb`,
        text: `Same weight for ${a.length} sessions (best set ${best} reps, average weakest set ${worst}, target ${target}). A 10% step back with crisp reps usually breaks through in 2-3 weeks.`, actions: acts });
    }
  }
  // ---- 2) fatigue: many sets below target across the last 4 sessions -> bring the deload week forward
  const loggedKs = ctx.sessions.map((s, i) => i + 1).filter((k) => ctx.logs[k] && ctx.isLogged(ctx.logs[k]) && ctx.logs[k].travel !== 'Y');
  const last4 = loggedKs.slice(-4);
  if (last4.length >= 3 && last4[last4.length - 1] > coachK(ctx, 'fatigue')) {
    let n = 0, miss = 0;
    for (const k of last4) for (const r of ctx.sessions[k - 1].rows) { const x = nums(r.reps); if (!x.length || r.deload || r.travel) continue; n++; if (Math.min(...x) < r.min) miss++; }
    const lastW = ctx.sessions[last4[last4.length - 1] - 1].w;
    const tw = targetWeek(ctx);
    const nearDl = [tw - 1, tw, tw + 1].some((w) => ctx.isDeload(w));
    if (n >= 10 && miss / n >= 0.5 && lastW > (P.adapt || 0) && tw <= P.lastBuild && !nearDl)
      items.push({ id: 'fatigue', key: 'fatigue', kind: 'fatigue', title: 'Looks like accumulated fatigue',
        text: `${miss} of your last ${n} exercises had a set below target. A lighter week now (${P.id === 'C' ? 'one set fewer on every exercise' : 'about 10% less weight, one set fewer'}) usually brings the numbers back up.`,
        actions: [{ label: `Make week ${tw} a deload`, op: { type: 'force', week: tw } }] });
  }
  // ---- 3) imbalance: pulling progresses much slower than pressing (or the reverse)
  const win = loggedKs.slice(-(((ctx.P && ctx.P.spw) || 4) >= 5 ? 30 : 16)); const rate = (list) => {   // window = four weeks of sessions (16 on the 3- and 4-day plans, 30 = six weeks on the 5-day plan, which presses only twice a week)
    let pairs = 0, up = 0;
    for (const slot of list) { const h = history(ctx, slot).filter((x) => win.includes(x.k));
      for (let i = 1; i < h.length; i++) { if (h[i].row.code !== h[i - 1].row.code || h[i].type !== h[i - 1].type) continue; pairs++; if (val(h[i].row) > val(h[i - 1].row)) up++; } }
    return { pairs, up, r: pairs ? up / pairs : 0 };
  };
  if (win.length >= 8 && win[win.length - 1] > coachK(ctx, 'balance')) {
    const a = rate(cfg.push), b = rate(cfg.pull);
    const need = (((ctx.P && ctx.P.spw) || 4) >= 5) ? 4 : 6;
    if (a.pairs >= need && b.pairs >= need && Math.abs(a.r - b.r) >= 0.4) {
      const lag = b.r < a.r ? 'pull' : 'push'; const lagSlots = (lag === 'pull' ? cfg.pullLag : cfg.pushLag).filter((q) => here.has(q));
      const active = lagSlots.every((s) => ctx.extra && ctx.extra[s] && ctx.extra[s].to >= targetWeek(ctx));
      if (lagSlots.length && !active) items.push({ id: 'balance', key: 'balance', kind: 'balance', title: lag === 'pull' ? 'Pulling is lagging behind pressing' : 'Pressing is lagging behind pulling',
        text: `Over your last ${win.length} sessions ${lag === 'pull' ? 'pressing' : 'pulling'} moved up ${Math.round((lag === 'pull' ? a.r : b.r) * 100)}% of the time versus ${Math.round((lag === 'pull' ? b.r : a.r) * 100)}% for ${lag === 'pull' ? 'pulling' : 'pressing'}. One extra set on the lagging side keeps shoulders balanced and helps the bat and the pull-up.`,
        actions: [{ label: `Add 1 extra ${lag} set for 4 weeks`, op: { type: 'extra', slots: lagSlots } }] });
    }
  }
  // most useful first: fatigue, then pull-up stalls, imbalance, heavy lifts, then the rest
  const rank = (x) => (x.kind === 'fatigue' ? 0 : cfg.pullup.includes(x.slot) ? 1 : x.kind === 'balance' ? 2 : ctx.P.ladders[x.slot] ? 4 : 3);
  return items.map((x, i) => ({ x, i })).sort((a, b) => rank(a.x) - rank(b.x) || a.i - b.i).map((o) => o.x);
}

// "Road to 10 pull-ups": where the pull-up ladder is now and how close the strict pull-up is to the goal
export function pullRoad(ctx) {
  const cfg = cfgOf(ctx); const slot = cfg.road; const L = ctx.P.ladders[slot]; if (!L) return null;
  const hist = cfg.pullup.flatMap((s) => history(ctx, s));
  let rung = L.start || 1;
  const cur = (() => { const h = history(ctx, slot); const last = h.length ? h[h.length - 1] : null; const nx = planned(ctx, slot, last ? last.k : 0); return nx ? nx.row.rung : (last ? last.row.rung : rung); })();
  rung = cur;
  const strict = hist.filter((x) => x.row.rung >= cfg.strict).flatMap((x) => nums(x.row.reps));
  const chin = hist.filter((x) => x.row.rung === cfg.chin).flatMap((x) => nums(x.row.reps));
  const bestStrict = strict.length ? Math.max(...strict) : 0; const bestChin = chin.length ? Math.max(...chin) : 0;
  const stage = rung < cfg.chin ? 1 : rung === cfg.chin ? 2 : 3;
  const pct = stage === 1 ? (rung - 1) / Math.max(1, cfg.chin - 1) * 0.3 : stage === 2 ? 0.3 + Math.min(1, bestChin / 6) * 0.2 : 0.5 + Math.min(1, bestStrict / PULLUP_GOAL) * 0.5;
  const name = L.items[rung - 1].name.replace(/\s*\(.*$/, '');
  const msg = stage === 1 ? 'Stage 1 of 3 · build pulling strength with slow negatives and clean chin-ups'
    : stage === 2 ? `Stage 2 of 3 · chin-ups · best set ${bestChin} (aim for 6 clean reps to unlock the strict pull-up)`
    : `Stage 3 of 3 · strict pull-ups · best set ${bestStrict} of ${PULLUP_GOAL}`;
  return { rung, rungMax: L.items.length, name, stage, bestStrict, bestChin, pct: Math.max(0, Math.min(1, pct)), msg, goal: PULLUP_GOAL, done: bestStrict >= PULLUP_GOAL };
}
