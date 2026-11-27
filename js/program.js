// Pure 5/3/1 for Beginners program logic. No DOM, no storage.

export const LIFTS = ['squat', 'bench', 'deadlift', 'press'];

export const LIFT_NAMES = {
  squat: 'Squat',
  bench: 'Bench Press',
  deadlift: 'Deadlift',
  press: 'Overhead Press',
};

// Three sessions per week, two main lifts each.
export const DAYS = [
  ['squat', 'bench'],
  ['deadlift', 'press'],
  ['bench', 'squat'],
];

// Main-set scheme per week. `amrap` marks the "+" set.
export const WEEKS = {
  1: [
    { pct: 65, reps: 5 },
    { pct: 75, reps: 5 },
    { pct: 85, reps: 5, amrap: true },
  ],
  2: [
    { pct: 70, reps: 3 },
    { pct: 80, reps: 3 },
    { pct: 90, reps: 3, amrap: true },
  ],
  3: [
    { pct: 75, reps: 5 },
    { pct: 85, reps: 3 },
    { pct: 95, reps: 1, amrap: true },
  ],
  4: [
    // Deload
    { pct: 40, reps: 5 },
    { pct: 50, reps: 5 },
    { pct: 60, reps: 5 },
  ],
};

export const WARMUPS = [
  { pct: 40, reps: 5 },
  { pct: 50, reps: 5 },
  { pct: 60, reps: 3 },
];

export const FSL_SETS = 5;
export const FSL_REPS = 5;

export function weekLabel(week) {
  return week === 4 ? 'Deload' : `Week ${week}`;
}

// TM is rounded DOWN to the loadable increment; all set weights derive from it.
export function trainingMax(oneRM, tmPercent = 90, increment = 5) {
  return Math.floor((oneRM * tmPercent) / 100 / increment + 1e-9) * increment;
}

// Round to the nearest loadable increment (2 x smallest plate), never below the bar.
export function roundWeight(weight, increment = 5, bar = 45) {
  const r = Math.round(weight / increment) * increment;
  return Math.max(bar, +r.toFixed(2));
}

// Plates per side, greedy, assuming pairs of each listed plate are available.
// Returns { plates: [45, 25, ...], remainder } where remainder is unloadable weight per side.
export function platesPerSide(weight, bar = 45, available = [45, 35, 25, 10, 5, 2.5]) {
  let perSide = (weight - bar) / 2;
  const plates = [];
  if (perSide <= 0) return { plates, remainder: 0 };
  const sorted = [...available].sort((a, b) => b - a);
  for (const p of sorted) {
    while (perSide >= p - 1e-9) {
      plates.push(p);
      perSide = +(perSide - p).toFixed(4);
    }
  }
  return { plates, remainder: perSide };
}

// Epley estimated 1RM.
export function e1rm(weight, reps) {
  if (!reps || reps < 1) return 0;
  if (reps === 1) return weight;
  return weight * (1 + reps / 30);
}

// Fewest reps at `weight` whose e1RM strictly beats `best`.
export function repsToBeat(weight, best) {
  if (!best || weight <= 0) return 1;
  if (weight > best) return 1;
  // e1rm(w, 1) === w <= best, so at least 2 reps are needed.
  let r = Math.max(2, Math.floor(30 * (best / weight - 1)));
  // Step up to avoid floating-point edge cases (e.g. 250 x 6 == 300 exactly).
  while (e1rm(weight, r) <= best + 1e-9) r++;
  return r;
}

// Ordered list of workouts in a cycle: [{week, day}], 9 or 12 entries.
export function cycleSchedule(includeDeload) {
  const weeks = includeDeload ? [1, 2, 3, 4] : [1, 2, 3];
  const out = [];
  for (const week of weeks) {
    for (let day = 1; day <= DAYS.length; day++) out.push({ week, day });
  }
  return out;
}

// Build the set list for one lift on a given week.
export function buildLiftSets(lift, week, oneRM, opts = {}) {
  const { tmPercent = 90, increment = 5, bar = 45, warmups = true } = opts;
  const tm = trainingMax(oneRM, tmPercent, increment);
  const w = (pct) => roundWeight((tm * pct) / 100, increment, bar);
  const sets = [];
  const deload = week === 4;
  if (warmups && !deload) {
    for (const s of WARMUPS) sets.push({ kind: 'warmup', pct: s.pct, weight: w(s.pct), reps: s.reps });
  }
  for (const s of WEEKS[week]) {
    sets.push({ kind: 'main', pct: s.pct, weight: w(s.pct), reps: s.reps, amrap: !!s.amrap });
  }
  if (!deload) {
    const first = WEEKS[week][0];
    for (let i = 0; i < FSL_SETS; i++) {
      sets.push({ kind: 'fsl', pct: first.pct, weight: w(first.pct), reps: FSL_REPS });
    }
  }
  return sets.map((s) => ({ ...s, done: false, actual: null }));
}

export function buildWorkout(week, day, oneRMs, opts = {}) {
  return DAYS[day - 1].map((lift) => ({
    lift,
    tm: trainingMax(oneRMs[lift], opts.tmPercent ?? 90, opts.increment ?? 5),
    sets: buildLiftSets(lift, week, oneRMs[lift], opts),
  }));
}
