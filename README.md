# Elite Performance - web app (PWA)

Plans: **Hybrid 3-day (default: three full-body lifts Mon / Wed / Fri plus one 30-minute power day on Thursday)**, Hybrid 4-day (Monday, Tuesday, Thursday, Friday - lower, upper, lower, upper), Hybrid 5-day (short daily sessions) and Bodyweight (with a Home / Travel switch). Weeks run Monday to Sunday.

**Hybrid 3-day is full body three times a week.** **Hybrid 4-day is the same exercises as an upper / lower split.** Both include volleyball work: a spike-arm ladder (band and shadow swings), a block-jump and slide ladder, and a reactive-jump and landing ladder, next to the approach jumps already in the jump ladder. Four optional muscle-building lifts (hammer curl, overhead triceps extension, lateral raise and one-leg calf raise) sit at the end of the workouts; skip any day you like and nothing else changes. Nothing is carried over between plans unless you choose to copy your numbers when you switch.
Logs are stored per plan in Firestore (logsT, logsQ, logsCal); older collections are left untouched as an archive.
UPDATING: upload every file in this folder EXCEPT firebase-config.js (never overwrite your configured copy);
delete program_w.js if it is still there. Then reopen the app (close it fully, open it again; if it still looks old, remove and re-add the Home Screen icon once).

Offline-first strength tracker. Works in local-only mode out of the box; add Firebase for sync across phone / iPad / laptop.

## 1. Try it locally (no setup)
Serve the folder, e.g. `python3 -m http.server 8000`, then open http://localhost:8000
Without Firebase, data stays on that device only.

## 2. Create the Firebase project (free Spark plan, ~10 min)
1. https://console.firebase.google.com -> Add project (Analytics not needed).
2. Build -> Authentication -> Get started -> enable Email/Password (and Google if you like).
3. Build -> Firestore Database -> Create database -> production mode -> region near you.
4. Firestore -> Rules tab -> paste the contents of `firestore.rules` -> Publish.
   (Each signed-in user can read/write only users/{their uid}/...)
5. Project settings -> Your apps -> Web (</>) -> register -> copy the firebaseConfig object into
   `firebase-config.js` (replace `firebase: null`). These values are not secrets; the rules protect your data.

## 3. Host free on GitHub Pages
1. Create a GitHub repo (public is fine: it holds app code only, never your logs).
2. Upload every file in this folder (Add file -> Upload files). Do not upload backups or CSVs.
3. Settings -> Pages -> Deploy from branch main / root. URL: https://USER.github.io/REPO/
4. Firebase console -> Authentication -> Settings -> Authorized domains -> add USER.github.io
5. Open the URL on each device, More -> create account / sign in. iPhone/iPad: Share -> Add to Home Screen.
   Open it once online so it caches for offline use.

## 4. Excel <-> web (your Excel stays the master copy)
In the Excel VBA editor remove the old modStrengthApp module (right-click -> Remove, no export), then
File -> Import File -> modStrengthApp.bas. It adds two macros (Alt+F8):
- ImportWebLog: choose the CSV from the web app (More -> Export CSV for Excel). Sets, date, travel flag and notes
  are written into the Log tab, matched by Session + Code.
- ExportWebLog: writes the Log tab to CSV; in the web app use More -> Import CSV from Excel.

### Automatic refresh (Windows desktop Excel)
1. Web app: More -> Excel link -> Show link code -> Copy code (only shown when signed in).
2. Excel: paste it into the EXCEL LINK CODE box at the bottom of Home. Run SetupApp once so the REFRESH FROM WEB button appears.
3. Click REFRESH FROM WEB (or just open the file: it refreshes automatically). Sets, dates, travel flag and notes from the web are written into the Log tab; sessions present in the web overwrite the same rows in Excel.
The code opens only your own logs (per-user Firestore rules). It is a credential: keep the Excel file private and make a new code if you share the file. If your Firebase API key is HTTP-referrer restricted, add your github.io address to the allowed referrers.
The CSV route below still works on Mac or as a backup. This is a pull (Excel updates when opened or clicked), not live push. Macros need desktop Excel (not iPhone/iPad Excel).

## 5. Good to know
- Safari can clear site data when storage is very low: signed in, the cloud copy re-downloads; otherwise use
  More -> Download backup regularly.
- Data is encrypted in transit and at rest by Google, not end-to-end encrypted.
- After updating files, bump V in sw.js (e.g. esa-v2) so devices refresh their cache.


**Hybrid 5-day** has its own empty log (nothing is copied from the other plans). Week 1 has one workout (the upper-body Workout 2, Saturday 2 Jan); from Monday 4 Jan it is five a week, Workout 1 to 5. Pull-ups start at the chin-up (Tuesday) and strict pull-up (Thursday) levels. Saturday is your own untracked day and Sunday is match/rest. Your old 3-day and 4-day logs stay where they are in the cloud.


**Hybrid 4-day**: Week 1 has one workout (the upper-body Workout 2, Saturday 2 Jan); from Monday 4 Jan it is four a week: Workout 1 lower, 2 upper, 3 lower, 4 upper (Mon, Tue, Thu, Fri). Wednesday and Saturday are your own untracked days, Sunday is match/rest. Pull-ups start at the chin-up (Tuesday) and strict pull-up (Friday) levels; there is no chair-assisted step.

**Hybrid 3-day (default) = three full-body lifts plus one short power day.** Workout 1 (Mon), Workout 2 (Wed), Workout 3 (Thu, about 30 minutes: jump shrugs, block jumps, sprints and agility, lateral bounds) and Workout 4 (Fri). Week 1 has one workout, Workout 4 on Saturday 2 Jan; from Monday 4 Jan it is Workouts 1 to 4 every week. Wrist work (curls, reverse curls, hammer tilts, pronation/supination) is not in the programme; do it on your own days. Workout 1 has single-leg RDLs, Workout 2 has band face pulls, Workout 4 has chin-up holds, hip thrusts and Hindu push-ups. The chin-up appears in Workouts 1 and 4 and the strict pull-up in Workout 2; there is no chair-assisted step. Every fourth week is a deload week and the two jump benchmarks open the power day (Workout 3). Tuesday and Saturday stay free for your own training, Sunday is match/rest. Your other plans keep their own logs.
