// Original flat-style muscle map (front + back) highlighting what today's session trains.
const poly = (pts, off = 0) => pts.map(([x, y]) => `${x + off},${y}`).join(' ');
const ell = (cx, cy, rx, ry, off = 0) => `<ellipse cx="${cx + off}" cy="${cy}" rx="${rx}" ry="${ry}"/>`;
const mirror = (pts) => pts.map(([x, y]) => [100 - x, y]);
const P = {
  delt: (o) => ell(22, 56, 9, 10, o) + ell(78, 56, 9, 10, o),
  chest: [[30, 56], [70, 56], [68, 78], [32, 78]],
  abs: [[40, 80], [60, 80], [59, 122], [41, 122]],
  arm: [[13, 62], [25, 62], [24, 100], [12, 100]],
  fore: [[11, 102], [23, 102], [19, 145], [8, 142]],
  thigh: [[33, 140], [49, 140], [47, 196], [34, 196]],
  calf: [[34, 200], [47, 200], [45, 250], [37, 250]],
  traps: [[38, 46], [62, 46], [72, 62], [50, 76], [28, 62]],
  lat: [[29, 66], [41, 72], [40, 106], [34, 108]],
  low: [[41, 104], [59, 104], [59, 124], [41, 124]],
  glute: [[34, 126], [50, 126], [50, 150], [34, 148]],
};
const both = (pts, o, fill) => `<polygon points="${poly(pts, o)}" fill="${fill}"/><polygon points="${poly(mirror(pts), o)}" fill="${fill}"/>`;
const FOCUS_ALL = { W: {
  A: { front: ['thigh', 'calf', 'abs'], back: ['glute', 'calf'] },
  B: { front: ['delt', 'chest', 'arm', 'fore'], back: ['delt', 'arm', 'fore'] },
  D: { front: ['thigh', 'calf', 'abs'], back: ['glute', 'thigh', 'calf'] },
  C: { front: ['fore', 'thigh'], back: ['traps', 'low', 'glute', 'thigh', 'fore'] },
  E: { front: ['arm', 'fore', 'abs'], back: ['lat', 'traps', 'delt', 'arm', 'fore'] },
}, C: {
  A: { front: ['delt', 'chest', 'arm', 'fore', 'abs'], back: ['delt', 'arm', 'fore'] },
  B: { front: ['arm', 'fore'], back: ['traps', 'lat', 'delt', 'arm', 'fore'] },
  C: { front: ['thigh', 'calf', 'abs'], back: ['glute', 'low', 'thigh', 'calf'] },
  D: { front: ['chest', 'thigh', 'calf', 'abs'], back: ['glute', 'thigh', 'calf'] },
  E: { front: ['delt', 'fore', 'arm', 'abs'], back: ['low', 'delt', 'arm', 'fore'] },
  F: { front: ['chest', 'abs', 'arm', 'thigh'], back: ['lat', 'traps', 'glute', 'thigh'] },
}, F: {
  A: { front: ['thigh', 'calf', 'abs', 'fore'], back: ['glute', 'thigh', 'calf', 'low', 'fore'] },
  B: { front: ['delt', 'arm', 'fore', 'abs'], back: ['lat', 'traps', 'delt', 'arm', 'fore'] },
  C: { front: ['abs', 'thigh', 'calf', 'arm', 'fore'], back: ['low', 'glute', 'thigh', 'calf', 'fore'] },
  D: { front: ['thigh', 'calf', 'abs', 'arm', 'fore'], back: ['lat', 'glute', 'thigh', 'calf', 'low', 'fore'] },
  E: { front: ['delt', 'chest', 'arm', 'abs', 'fore'], back: ['delt', 'traps', 'arm', 'fore'] },
} };
FOCUS_ALL.T = { A: { front: ['delt', 'arm', 'thigh', 'abs', 'fore'], back: ['lat', 'traps', 'glute', 'thigh', 'low'] }, B: { front: ['delt', 'arm', 'abs', 'fore', 'thigh'], back: ['lat', 'traps', 'glute', 'thigh', 'low', 'fore'] }, C: { front: ['thigh', 'calf', 'abs'], back: ['glute', 'thigh', 'calf', 'low'] }, D: { front: ['delt', 'arm', 'thigh', 'calf', 'abs', 'fore'], back: ['lat', 'traps', 'delt', 'glute', 'thigh', 'calf'] } };
FOCUS_ALL.Q = { A: { front: ['thigh', 'calf', 'abs', 'fore'], back: ['glute', 'thigh', 'calf', 'low', 'fore'] }, B: { front: ['delt', 'arm', 'abs', 'fore'], back: ['lat', 'traps', 'delt', 'low', 'fore'] }, C: { front: ['thigh', 'calf', 'abs', 'fore'], back: ['glute', 'thigh', 'calf', 'low', 'fore'] }, D: { front: ['delt', 'arm', 'abs', 'fore'], back: ['lat', 'traps', 'delt', 'low', 'fore'] } };
function body(o, hl, back) {
  const base = '#3B4B64', on = '#5BC0A8', has = (k) => hl.includes(k);
  const c = (k) => (has(k) ? on : base);
  let s = '';
  s += `<circle cx="${50 + o}" cy="22" r="14" fill="${base}"/><rect x="${44 + o}" y="34" width="12" height="12" fill="${base}"/>`;
  s += `<polygon points="${poly([[26, 48], [74, 48], [68, 112], [60, 126], [40, 126], [32, 112]], o)}" fill="${base}"/>`;
  s += `<polygon points="${poly([[36, 122], [64, 122], [66, 142], [34, 142]], o)}" fill="${base}"/>`;
  s += both(P.arm, o, c('arm')) + both(P.fore, o, c('fore'));
  s += `<ellipse cx="${12 + o}" cy="148" rx="5" ry="6" fill="${base}"/><ellipse cx="${88 + o}" cy="148" rx="5" ry="6" fill="${base}"/>`;
  s += both(P.thigh, o, c('thigh')) + both(P.calf, o, c('calf'));
  s += `<ellipse cx="${41 + o}" cy="254" rx="8" ry="4" fill="${base}"/><ellipse cx="${59 + o}" cy="254" rx="8" ry="4" fill="${base}"/>`;
  s += `<g fill="${c('delt')}">${P.delt(o)}</g>`;
  if (!back) {
    s += `<polygon points="${poly(P.chest, o)}" fill="${c('chest')}"/><polygon points="${poly(P.abs, o)}" fill="${c('abs')}"/>`;
  } else {
    s += `<polygon points="${poly(P.traps, o)}" fill="${c('traps')}"/>` + both(P.lat, o, c('lat'));
    s += `<polygon points="${poly(P.low, o)}" fill="${c('low')}"/>` + both(P.glute, o, c('glute'));
  }
  return s;
}
export function bodyMap(sd, prog = 'T') {
  const f = (FOCUS_ALL[prog] || FOCUS_ALL.T)[sd] || { front: [], back: [] };
  return `<svg viewBox="0 0 212 262" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Muscles trained today">${body(0, f.front, false)}${body(112, f.back, true)}</svg>`;
}
const TEXT_ALL = { W: {
  A: 'Quads · Glutes · Calves · Speed-strength',
  B: 'Shoulders · Chest · Triceps · Wrist snap',
  D: 'Legs · Agility · Core · Power',
  C: 'Hamstrings · Glutes · Back · Forearms',
  E: 'Lats · Upper back · Rotation · Bat whip',
}, C: {
  A: 'Shoulders · Chest · Triceps · Wrists',
  B: 'Lats · Upper back · Grip · Shoulder armour',
  C: 'Quads · Hamstrings · Glutes · Calves',
  D: 'Legs · Agility · Chest power · Elastic power',
  E: 'Wrists · Forearms · Rotation · Bat whip',
  F: 'Chest · Back · Arms · Legs · Stamina',
}, F: {
  A: 'Quads · Glutes · Power clean · Carry · Side core',
  B: 'Lats · Shoulders · Upper back · Biceps · Forearms',
  C: 'Speed · Agility · Core rotation · Wrists · Bat whip',
  D: 'Hamstrings · Glutes · Lats · Jumps · Single-leg',
  E: 'Shoulders · Upper back · Spike arm · Rotation · Wrists',
} };
TEXT_ALL.Q = { A: 'Quads · Glutes · Power clean · Jumps · Carry · Calves', B: 'Shoulders · Lats · Upper back · Forearms · Rotation', C: 'Speed · Hamstrings · Glutes · Single-leg · Core', D: 'Shoulders · Spike arm · Lats · Wrists · Bat snap' };
TEXT_ALL.T = { A: 'Full body · Power clean · Chin-ups · Press · Squat · Forearms', B: 'Full body · Push press · Pull-ups · Hinge · Split squat · Zottman · Forearms', C: 'Power day (about 30 min) · Sprints · Block jumps · Pogo hops · Hip turn', D: 'Full body · Explosive push · Chin-ups · Rows · Rotation · Carry' };
export const focusText = (sd, prog = 'T') => (TEXT_ALL[prog] || TEXT_ALL.T)[sd];
