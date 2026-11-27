// Convert a Boostcamp history export (tools/boostcamp-export.js) into tracker
// workouts. Boostcamp's calendar only shows each exercise's best set, which for
// 5/3/1 main lifts is the AMRAP set, so that's what gets imported.

const TARGET_REPS = { 1: 5, 2: 3, 3: 1, 4: 5 };

export function liftFromName(name) {
  const n = String(name).toLowerCase().trim();
  if (n.startsWith('bench press')) return 'bench';
  if (n.startsWith('squat') || n.startsWith('back squat')) return 'squat';
  if (n.startsWith('deadlift')) return 'deadlift';
  if (n.startsWith('overhead press') || n.startsWith('ohp') || n.startsWith('military press')) return 'press';
  return null;
}

export function isBoostcampExport(data) {
  return data && data.type === 'workout-history' && data.source === 'Boostcamp' && Array.isArray(data.workouts);
}

const toLb = (w, unit) => (unit === 'kg' ? Math.round((w * 2.20462) * 2) / 2 : w);

const TOP_PCT = { 1: 85, 2: 90, 3: 95 };

// Smallest 1RM (multiple of `increment`) whose rounded-down TM equals `tm`.
export function oneRMForTM(tm, tmPercent = 90, increment = 5) {
  let rm = Math.ceil((tm * 100) / tmPercent / increment - 1e-9) * increment;
  while (Math.floor((rm * tmPercent) / 100 / increment + 1e-9) * increment < tm) rm += increment;
  return rm;
}

// Estimate each lift's 1RM from its most recent imported top set: the top set
// is a known % of the training max (85/90/95 by week), so TM ≈ weight / pct.
// Returns { maxes: {lift: 1RM}, basis: {lift: {date, week, weight}} } or null.
export function estimateMaxes(workouts, tmPercent = 90, increment = 5) {
  const maxes = {}, basis = {};
  const sorted = workouts.filter((w) => w.source === 'Boostcamp' && TOP_PCT[w.week])
    .sort((a, b) => (a.finishedAt < b.finishedAt ? 1 : -1));
  for (const w of sorted) {
    for (const l of w.lifts) {
      if (maxes[l.lift]) continue;
      const s = l.sets.find((x) => x.amrap && x.weight > 0);
      if (!s) continue;
      const tm = Math.round((s.weight * 100) / TOP_PCT[w.week] / increment) * increment;
      maxes[l.lift] = oneRMForTM(tm, tmPercent, increment);
      basis[l.lift] = { date: w.finishedAt, week: w.week, weight: s.weight };
    }
  }
  return Object.keys(maxes).length ? { maxes, basis } : null;
}

export function convertBoostcamp(data) {
  const out = [];
  for (const w of data.workouts) {
    if (!/5\/3\/1/.test(w.program || '') || !(w.week >= 1 && w.week <= 4) || !(w.day >= 1 && w.day <= 3)) continue;
    const lifts = [];
    for (const ex of w.exercises || []) {
      const lift = liftFromName(ex.name);
      if (!lift || lifts.some((l) => l.lift === lift)) continue;
      lifts.push({
        lift,
        tm: null,
        sets: [{
          kind: 'main',
          pct: null,
          weight: toLb(ex.weight, ex.unit),
          reps: TARGET_REPS[w.week],
          amrap: w.week !== 4,
          done: true,
          actual: ex.reps,
        }],
      });
    }
    if (!lifts.length) continue;
    const ts = `${w.date}T12:00:00`;
    out.push({
      id: `bc-${w.date}-w${w.week}d${w.day}`,
      cycleId: 'boostcamp',
      cycleNumber: null,
      source: 'Boostcamp',
      week: w.week,
      day: w.day,
      status: 'done',
      startedAt: new Date(ts).toISOString(),
      finishedAt: new Date(ts).toISOString(),
      notes: '',
      bodyweight: null,
      lifts,
    });
  }
  return out;
}
