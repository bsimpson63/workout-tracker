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

// Estimate each lift's training max from its most recent imported top set: the
// top set is a known % of TM (85/90/95 by week), so TM ≈ weight / pct.
// Returns { tms: {lift: TM}, basis: {lift: {date, week, weight}} } or null.
export function estimateTMs(workouts, increment = 5) {
  const tms = {}, basis = {};
  const sorted = workouts.filter((w) => w.source === 'Boostcamp' && TOP_PCT[w.week])
    .sort((a, b) => (a.finishedAt < b.finishedAt ? 1 : -1));
  for (const w of sorted) {
    for (const l of w.lifts) {
      if (tms[l.lift]) continue;
      const s = l.sets.find((x) => x.amrap && x.weight > 0);
      if (!s) continue;
      tms[l.lift] = Math.round((s.weight * 100) / TOP_PCT[w.week] / increment) * increment;
      basis[l.lift] = { date: w.finishedAt, week: w.week, weight: s.weight };
    }
  }
  return Object.keys(tms).length ? { tms, basis } : null;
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
