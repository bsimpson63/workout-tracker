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
