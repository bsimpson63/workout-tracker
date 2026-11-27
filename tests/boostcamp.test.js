import { liftFromName, convertBoostcamp, isBoostcampExport, estimateTMs } from '../js/boostcamp.js';
import { buildLiftSets } from '../js/program.js';

const sample = {
  type: 'workout-history',
  source: 'Boostcamp',
  workouts: [
    { date: '2025-05-16', program: '5/3/1 for Beginners', week: 1, day: 1, exercises: [
      { name: 'Squat (Barbell)', sets: 8, weight: 242.5, unit: 'lb', reps: 9 },
      { name: 'Bench Press (Barbell)', sets: 8, weight: 165, unit: 'lb', reps: 8 },
      { name: 'Tricep Pushdown (Cable)', sets: 3, weight: 40, unit: 'lb', reps: 10 },
    ] },
    { date: '2025-06-02', program: '5/3/1 for Beginners', week: 3, day: 2, exercises: [
      { name: 'Deadlift (Barbell)', sets: 8, weight: 100, unit: 'kg', reps: 6 },
      { name: 'Overhead Press (Barbell)', sets: 8, weight: 90, unit: 'lb', reps: 7 },
    ] },
    { date: '2025-06-03', program: 'GZCLP', week: 1, day: 1, exercises: [{ name: 'Squat (Barbell)', sets: 5, weight: 200, unit: 'lb', reps: 3 }] },
    { date: '2025-06-04', program: '5/3/1 for Beginners', week: 2, day: 3, exercises: [{ name: 'Barbell Row', sets: 5, weight: 135, unit: 'lb', reps: 10 }] },
  ],
};

export const tests = {
  'maps Boostcamp exercise names to lifts'(eq) {
    eq(liftFromName('Squat (Barbell)'), 'squat');
    eq(liftFromName('Bench Press (Barbell)'), 'bench');
    eq(liftFromName('Deadlift (Barbell)'), 'deadlift');
    eq(liftFromName('Overhead Press (Barbell)'), 'press');
    eq(liftFromName('Barbell Row'), null);
    eq(liftFromName('Tricep Pushdown (Cable)'), null);
  },
  'recognizes an export file'(eq) {
    eq(isBoostcampExport(sample), true);
    eq(isBoostcampExport({ cycles: [], workouts: [] }), false);
  },
  'converts only 5/3/1 workouts with main lifts'(eq) {
    const out = convertBoostcamp(sample);
    eq(out.map((w) => w.id), ['bc-2025-05-16-w1d1', 'bc-2025-06-02-w3d2']);
    eq(out[0].lifts.map((l) => l.lift), ['squat', 'bench']);
  },
  'best set becomes a completed AMRAP set with week target'(eq) {
    const [w1, w3] = convertBoostcamp(sample);
    eq(w1.lifts[0].sets[0], { kind: 'main', pct: null, weight: 242.5, reps: 5, amrap: true, done: true, actual: 9 });
    eq(w3.lifts[1].sets[0].reps, 1);
    eq(w1.status, 'done');
    eq(w1.source, 'Boostcamp');
  },
  'estimates TMs from the latest Boostcamp top sets'(eq) {
    const mk = (date, week, day, sets) => convertBoostcamp({ ...sample, workouts: [{ date, program: '5/3/1 for Beginners', week, day,
      exercises: sets.map(([name, weight, reps]) => ({ name, sets: 8, weight, unit: 'lb', reps })) }] })[0];
    const ws = [
      mk('2026-11-13', 3, 3, [['Bench Press (Barbell)', 230, 2], ['Squat (Barbell)', 335, 1]]),
      mk('2026-11-23', 2, 1, [['Squat (Barbell)', 315, 4], ['Bench Press (Barbell)', 220, 4]]),
      mk('2026-11-25', 2, 2, [['Deadlift (Barbell)', 265, 5], ['Overhead Press (Barbell)', 115, 4]]),
    ];
    const est = estimateTMs(ws);
    eq(est.tms, { deadlift: 295, press: 130, squat: 350, bench: 245 });
    eq(est.basis.squat.weight, 315);
    eq(estimateTMs([]), null);
    // The estimated TMs reproduce the week 2 top sets they came from.
    const top = (lift) => buildLiftSets(lift, 2, est.tms[lift]).find((s) => s.amrap).weight;
    eq(['squat', 'bench', 'deadlift', 'press'].map(top), [315, 220, 265, 115]);
  },
  'converts kg to lb'(eq) {
    eq(convertBoostcamp(sample)[1].lifts[0].sets[0].weight, 220.5);
  },
};
