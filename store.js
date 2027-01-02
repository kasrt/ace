// Offline-first data store: localStorage always, Firebase (Auth + Firestore) when configured.
import cfg from './firebase-config.js';
const KEY = 'esa_all_state_v1', MODEKEY = 'esa_all_mode_v1', PROGKEY = 'esa_all_prog_v7', TYPEKEY = 'esa_all_type_v1';
const COLL = { T: 'logsT', C: 'logsCal', F: 'logsF', Q: 'logsQ' };   // separate Firestore collection per programme (the old 'logs' collection is left untouched)
const CDN = 'https://www.gstatic.com/firebasejs/10.12.2';
const listeners = new Set();
export const state = { uid: null, progs: { T: { logs: {} }, C: { logs: {} }, F: { logs: {} }, Q: { logs: {} } }, settings: { startDate: null, startLoads: {}, ladderStart: {} } };
let prog = 'T';
try { const sv = localStorage.getItem(PROGKEY); prog = (sv === 'T' || sv === 'C' || sv === 'Q' || sv === 'F') ? sv : 'T'; } catch {}   // default: Hybrid 3-day
// state.logs always means the logs of the active programme
Object.defineProperty(state, 'logs', { get: () => state.progs[prog].logs, set: (v) => { state.progs[prog].logs = v; }, enumerable: false });
export const getProg = () => prog;
export const setProg = (p) => { prog = (p === 'C' || p === 'T' || p === 'Q' || p === 'F') ? p : 'T'; try { localStorage.setItem(PROGKEY, prog); } catch {} emit(); };
export const sync = { configured: !!cfg.firebase, ready: false, user: null, text: cfg.firebase ? 'Connecting…' : 'Local only', level: cfg.firebase ? 'wait' : 'local', error: '', authed: !cfg.firebase };
let fb = null, unsubs = [];

export const getMode = () => { try { return localStorage.getItem(MODEKEY) === 'TRAVEL' ? 'TRAVEL' : 'HOME'; } catch { return 'HOME'; } };
export const setMode = (m) => { try { localStorage.setItem(MODEKEY, m); } catch {} emit(); };
export const getType = () => { try { return localStorage.getItem(TYPEKEY) === 'A' ? 'A' : 'S'; } catch { return 'S'; } };
export const setType = (t) => { try { localStorage.setItem(TYPEKEY, t); } catch {} emit(); };
const emit = () => listeners.forEach((f) => { try { f(); } catch (e) { console.error(e); } });
export const onChange = (f) => { listeners.add(f); return () => listeners.delete(f); };

function persist() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn('persist failed', e); } }
function loadLocal() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s) { state.uid = s.uid || null; state.progs = { T: { logs: (s.progs && s.progs.T && s.progs.T.logs) || {} }, C: { logs: (s.progs && s.progs.C && s.progs.C.logs) || {} }, F: { logs: (s.progs && s.progs.F && s.progs.F.logs) || {} }, Q: { logs: (s.progs && s.progs.Q && s.progs.Q.logs) || {} } }; state.settings = { ...state.settings, ...(s.settings || {}) }; }
  } catch {}
}
const newer = (a, b) => !b || (a.savedAt || 0) > (b.savedAt || 0);

export function saveLog(k, log) {
  log.k = k; log.savedAt = Date.now();
  state.logs[k] = log; persist(); emit();
  if (fb && fb.user) fb.fs.setDoc(fb.fs.doc(fb.db, 'users', fb.user.uid, COLL[prog], String(k)), log).catch((e) => setErr(e));
}
export function deleteLog(k) {
  delete state.logs[k]; persist(); emit();
  if (fb && fb.user) fb.fs.deleteDoc(fb.fs.doc(fb.db, 'users', fb.user.uid, COLL[prog], String(k))).catch(setErr);
}
export function saveSettings(patch) {
  state.settings = { ...state.settings, ...patch, savedAt: Date.now() }; persist(); emit();
  if (fb && fb.user) fb.fs.setDoc(fb.fs.doc(fb.db, 'users', fb.user.uid, 'meta', 'settings'), state.settings).catch(setErr);
}
export function replaceAll(logs, settings) {   // used by backup import
  for (const k of Object.keys(logs)) { const l = logs[k]; l.savedAt = l.savedAt || Date.now(); }
  state.logs = { ...state.logs }; Object.entries(logs).forEach(([k, l]) => { if (newer(l, state.logs[k])) { state.logs[k] = l; pushLog(k, l); } });
  if (settings) saveSettings(settings);
  persist(); emit();
}
function pushLog(k, l, p = prog) { if (fb && fb.user) fb.fs.setDoc(fb.fs.doc(fb.db, 'users', fb.user.uid, COLL[p], String(k)), l).catch(setErr); }
function setErr(e) { sync.error = (e && e.code) ? e.code : String(e); sync.level = 'err'; sync.text = 'Sync problem: ' + sync.error; emit(); }
export function resetLocal() { state.progs = { T: { logs: {} }, C: { logs: {} }, F: { logs: {} }, Q: { logs: {} } }; state.settings = { startDate: null, startLoads: {}, ladderStart: {} }; persist(); emit(); }

export async function init() {
  loadLocal();
  if (!cfg.firebase) { sync.ready = true; emit(); return; }
  try {
    const [app, fsm, au] = await Promise.all([import(`${CDN}/firebase-app.js`), import(`${CDN}/firebase-firestore.js`), import(`${CDN}/firebase-auth.js`)]);
    const fapp = app.initializeApp(cfg.firebase);
    let db;
    try { db = fsm.initializeFirestore(fapp, { localCache: fsm.persistentLocalCache({ tabManager: fsm.persistentMultipleTabManager() }) }); }
    catch { db = fsm.getFirestore(fapp); }
    const auth = au.getAuth(fapp);
    fb = { app: fapp, db, auth, fs: fsm, au, user: null };
    sync.ready = true; sync.text = 'Signed out'; sync.level = 'local';
    au.onAuthStateChanged(auth, (u) => { onUser(u); });
    emit();
  } catch (e) {
    sync.ready = true; sync.authed = true; sync.level = 'local'; sync.text = 'Offline – cloud not reachable yet (local only)'; sync.error = String(e); emit();
  }
}

function onUser(u) {
  unsubs.forEach((f) => f()); unsubs = [];
  sync.authed = true; try { if (u) localStorage.setItem('esa_known_user', '1'); else localStorage.removeItem('esa_known_user'); } catch {}
  fb.user = u; sync.user = u ? { uid: u.uid, email: u.email || u.displayName || 'Signed in' } : null;
  if (!u) { sync.text = 'Signed out'; sync.level = 'local'; emit(); return; }
  if (state.uid && state.uid !== u.uid) { state.progs = { T: { logs: {} }, C: { logs: {} }, F: { logs: {} }, Q: { logs: {} } }; state.settings = { startDate: null, startLoads: {}, ladderStart: {} }; }
  state.uid = u.uid; persist();
  const { fs, db } = fb;
  for (const pk of ['T', 'C', 'F', 'Q']) {
  let first = true;
  const logsOf = () => state.progs[pk].logs;
  unsubs.push(fs.onSnapshot(fs.collection(db, 'users', u.uid, COLL[pk]), { includeMetadataChanges: true }, (snap) => {
    snap.docChanges().forEach((ch) => {
      const k = ch.doc.id;
      if (ch.type === 'removed') { if (!snap.metadata.fromCache) delete logsOf()[k]; return; }
      const d = ch.doc.data();
      if (newer(d, logsOf()[k])) logsOf()[k] = d;
    });
    if (first && !snap.metadata.fromCache) {          // first server snapshot: upload anything only we have
      first = false;
      const cloud = new Set(snap.docs.map((d) => d.id));
      Object.entries(logsOf()).forEach(([k, l]) => { if (!cloud.has(k)) pushLog(k, l, pk); });
    }
    const pend = snap.metadata.hasPendingWrites;
    sync.level = snap.metadata.fromCache ? 'wait' : pend ? 'wait' : 'ok';
    sync.text = snap.metadata.fromCache ? 'Offline · changes saved on device, will sync' : pend ? 'Syncing…' : 'Synced ✓';
    persist(); emit();
  }, setErr));
  }
  unsubs.push(fs.onSnapshot(fs.doc(db, 'users', u.uid, 'meta', 'settings'), (d) => {
    if (d.exists()) { const s = d.data(); if ((s.savedAt || 0) >= (state.settings.savedAt || 0)) { state.settings = { ...state.settings, ...s }; persist(); emit(); } }
    else if (Object.keys(state.settings.startLoads || {}).length) saveSettings({});
  }, setErr));
  emit();
}

// One-time code that lets the Excel tracker read YOUR logs from Firestore (same per-user rules as this app).
export function linkCode() {
  if (!fb || !fb.user || !cfg.firebase) return '';
  return ['ELITE1', cfg.firebase.apiKey, cfg.firebase.projectId, fb.user.uid, fb.user.refreshToken, location.origin + '/'].join('|');
}

export const auth = {
  async signIn(email, pw) { await fb.au.signInWithEmailAndPassword(fb.auth, email, pw); },
  async signUp(email, pw) { await fb.au.createUserWithEmailAndPassword(fb.auth, email, pw); },
  async google() { await fb.au.signInWithPopup(fb.auth, new fb.au.GoogleAuthProvider()); },
  async reset(email) { await fb.au.sendPasswordResetEmail(fb.auth, email); },
  async out() { await fb.au.signOut(fb.auth); },
};
