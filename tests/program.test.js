import {
  roundWeight, platesPerSide, e1rm, repsToBeat, cycleSchedule,
  buildLiftSets, buildWorkout, trainingMax,
} from '../js/program.js';

export const tests = {
  'training max is 90% by default'(eq) {
    eq(trainingMax(300), 270);
    eq(trainingMax(300, 85), 255);
  },
  'training max rounds down to the increment'(eq) {
    eq(trainingMax(315), 280); // 283.5
    eq(trainingMax(230), 205); // 207
    eq(trainingMax(145), 130); // 130.5
    eq(trainingMax(145, 90, 2.5), 130);
    eq(trainingMax(150, 90, 2.5), 135);
  },
  'rounds to nearest 5 and never below the bar'(eq) {
    eq(roundWeight(172.4), 170);
    eq(roundWeight(172.5), 175);
    eq(roundWeight(20), 45);
    eq(roundWeight(101.3, 2.5), 102.5);
    eq(roundWeight(101.2, 2.5), 100);
  },
  'plates per side, greedy'(eq) {
    eq(platesPerSide(225).plates, [45, 45]);
    eq(platesPerSide(185).plates, [45, 25]);
    eq(platesPerSide(140).plates, [45, 2.5]);
    eq(platesPerSide(45).plates, []);
    eq(platesPerSide(47).remainder, 1);
  },
  'epley e1RM'(eq) {
    eq(e1rm(200, 1), 200);
    eq(e1rm(200, 10), 200 * (1 + 10 / 30));
    eq(e1rm(200, 0), 0);
  },
  'reps to beat an e1RM'(eq) {
    // best 300: at 250 need e1rm > 300 → 250*(1+r/30) > 300 → r > 6 → 7
    eq(repsToBeat(250, 300), 7);
    eq(e1rm(250, 7) > 300, true);
    eq(e1rm(250, 6) > 300, false);
    eq(repsToBeat(310, 300), 1);
    eq(repsToBeat(300, 300), 2);
    eq(repsToBeat(299, 300), 2);
    eq(repsToBeat(200, 0), 1);
  },
  'cycle schedule has 9 workouts, 12 with deload'(eq) {
    eq(cycleSchedule(false).length, 9);
    eq(cycleSchedule(true).length, 12);
    eq(cycleSchedule(false)[3], { week: 2, day: 1 });
  },
  'week 1 squat sets with warmups and FSL'(eq) {
    // 1RM 300 → TM 270
    const sets = buildLiftSets('squat', 1, 300);
    eq(sets.map((s) => s.kind), ['warmup', 'warmup', 'warmup', 'main', 'main', 'main', 'fsl', 'fsl', 'fsl', 'fsl', 'fsl']);
    eq(sets.filter((s) => s.kind === 'warmup').map((s) => s.weight), [110, 135, 160]);
    eq(sets.filter((s) => s.kind === 'main').map((s) => s.weight), [175, 205, 230]);
    eq(sets.filter((s) => s.kind === 'main').map((s) => s.reps), [5, 5, 5]);
    eq(sets.filter((s) => s.amrap).length, 1);
    eq(sets[5].amrap, true);
    eq(sets.filter((s) => s.kind === 'fsl').every((s) => s.weight === 175 && s.reps === 5), true);
  },
  'week 3 is 5/3/1+ at 75/85/95'(eq) {
    const main = buildLiftSets('bench', 3, 200).filter((s) => s.kind === 'main');
    // TM 180 → 135, 153→155, 171→170
    eq(main.map((s) => s.weight), [135, 155, 170]);
    eq(main.map((s) => s.reps), [5, 3, 1]);
  },
  'deload has no warmups, AMRAP, or FSL'(eq) {
    const sets = buildLiftSets('press', 4, 150);
    eq(sets.length, 3);
    eq(sets.some((s) => s.amrap || s.kind !== 'main'), false);
  },
  'warmups can be turned off'(eq) {
    eq(buildLiftSets('squat', 2, 300, { warmups: false }).length, 8);
  },
  'day layout'(eq) {
    const rms = { squat: 300, bench: 200, deadlift: 400, press: 130 };
    eq(buildWorkout(1, 1, rms).map((l) => l.lift), ['squat', 'bench']);
    eq(buildWorkout(1, 2, rms).map((l) => l.lift), ['deadlift', 'press']);
    eq(buildWorkout(1, 3, rms).map((l) => l.lift), ['bench', 'squat']);
  },
};
