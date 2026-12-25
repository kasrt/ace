// CSV bridge to the Excel tracker's Log tab (columns match: Session, Code, Date, Travel, Set1-5, Notes).
import { compute, sessionInfo, NSESS } from './engine.js';
const H = ['Session', 'Code', 'Date', 'Travel', 'Set1', 'Set2', 'Set3', 'Set4', 'Set5', 'Notes', 'Manual'];
const q = (s) => { s = String(s ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

export function toCSV(logs) {
  const out = [H.join(',')];
  Object.keys(logs).map(Number).sort((a, b) => a - b).forEach((k) => {
    const l = logs[k]; if (!l || !l.entries) return;
    const si = sessionInfo(k); let firstNote = true;
    for (const [cs] of si.groups) for (const slot of cs) {
      const e = l.entries[slot]; if (!e) continue;
      const r = (e.reps || []).slice(0, 5);
      if (!r.some((x) => x !== '' && x !== null && x !== undefined)) continue;
      const row = [k, e.code || slot, l.date || '', l.travel === 'Y' ? 'Y' : 'N', ...[0, 1, 2, 3, 4].map((i) => (r[i] ?? '')), firstNote ? (l.notes || '') : '', e.man === undefined || e.man === null ? '' : e.man];
      firstNote = false; out.push(row.map(q).join(','));
    }
  });
  return out.join('\r\n') + '\r\n';
}

function parseLine(s) {
  const o = []; let cur = '', inq = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inq) { if (c === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else inq = false; } else cur += c; }
    else if (c === '"') inq = true; else if (c === ',') { o.push(cur); cur = ''; } else cur += c;
  }
  o.push(cur); return o;
}
// Returns {logs, rows, skipped}. Matches each CSV row to the program slot by session + code.
export function fromCSV(text, existing = {}) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((x) => x.trim());
  if (!lines.length) return { logs: {}, rows: 0, skipped: 0 };
  const head = parseLine(lines[0]).map((x) => x.trim().toLowerCase());
  const ix = (n) => head.indexOf(n);
  const iS = ix('session'), iC = ix('code'), iD = ix('date'), iT = ix('travel'), iN = ix('notes'), iM = ix('manual');
  const iSet = [1, 2, 3, 4, 5].map((n) => ix('set' + n));
  if (iS < 0 || iC < 0 || iSet.some((x) => x < 0)) throw new Error('Not a valid log file (needs Session, Code, Set1-Set5 columns).');
  const logs = {}; let rows = 0, skipped = 0;
  for (const ln of lines.slice(1)) {
    const c = parseLine(ln); const k = parseInt(c[iS], 10);
    if (!(k >= 1 && k <= NSESS)) { skipped++; continue; }
    const code = (c[iC] || '').trim();
    const si = sessionInfo(k); let slot = null;
    for (const [cs] of si.groups) for (const s of cs) { if (s === code || (s === 'B1' && /^B1/.test(code) && code.startsWith('B1')) || (s === 'C1' && /^C1/.test(code))) slot = s; }
    if (!slot) { skipped++; continue; }
    const reps = iSet.map((i) => { const v = (c[i] ?? '').trim(); return v === '' || isNaN(Number(v)) ? '' : Number(v); });
    const L = logs[k] || (logs[k] = { k, date: '', travel: 'N', entries: {}, notes: '', savedAt: Date.now() });
    if (iD >= 0 && c[iD]) L.date = normDate(c[iD]) || L.date;
    if (iT >= 0 && (c[iT] || '').trim().toUpperCase().startsWith('Y')) L.travel = 'Y';
    if (iN >= 0 && c[iN]) L.notes = c[iN];
    const man = iM >= 0 && (c[iM] ?? '').trim() !== '' && !isNaN(Number(c[iM])) ? Number(c[iM]) : undefined;
    L.entries[slot] = man === undefined ? { code, reps: trimEnd(reps) } : { code, reps: trimEnd(reps), man }; rows++;
  }
  return { logs, rows, skipped };
}
const trimEnd = (a) => { a = a.slice(); while (a.length && a[a.length - 1] === '') a.pop(); return a; };
function normDate(s) {
  s = s.trim(); if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s); if (isNaN(d)) return ''; const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export { compute };
