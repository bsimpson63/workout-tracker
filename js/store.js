// App state, persisted to localStorage as one JSON blob.
import { LIFTS, buildWorkout, cycleSchedule, e1rm, trainingMax } from './program.js';

const KEY = 'wt531.state';
const VERSION = 1;

export const DEFAULT_SETTINGS = {
  barWeight: 45,
  plates: [45, 35, 25, 10, 5, 2.5],
  warmups: true,
  rest: { squat: 180, bench: 150, deadlift: 180, press: 120 },
  warmupRest: 60,
  sound: true,
  vibrate: true,
  notify: false,
};

function emptyState() {
  return {
    version: VERSION,
    settings: structuredClone(DEFAULT_SETTINGS),
    cycles: [],
    workouts: [],
    activeWorkoutId: null,
    timer: null,
  };
}

export let state = load();
const listeners = new Set();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return migrate(JSON.parse(raw));
  } catch (e) {
    console.error('Failed to load state', e);
  }
  return emptyState();
}

function migrate(s) {
  const base = emptyState();
  // Cycles saved before TMs were entered directly stored 1RMs; convert them.
  const plates = s.settings?.plates || base.settings.plates;
  const inc = Math.min(...plates) * 2;
  for (const c of s.cycles || []) {
    if (!c.tm && c.oneRM) {
      c.tm = Object.fromEntries(LIFTS.map((l) => [l, trainingMax(c.oneRM[l], c.tmPercent ?? 90, inc)]));
      delete c.oneRM;
      delete c.tmPercent;
    }
  }
  if (s.settings) delete s.settings.tmPercent;
  return {
    ...base,
    ...s,
    settings: { ...base.settings, ...s.settings, rest: { ...base.settings.rest, ...(s.settings?.rest || {}) } },
  };
}

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    console.error('Failed to save state', e);
    alert('Could not save data to this device. Export a backup from Settings.');
  }
  listeners.forEach((fn) => fn());
}

export function subscribe(fn) {
  listeners.add(fn);
}

export function replaceState(next) {
  state = migrate(next);
  save();
}

// Add imported workouts, skipping any already present (by id). Returns count added.
export function mergeWorkouts(list) {
  const have = new Set(state.workouts.map((w) => w.id));
  const fresh = list.filter((w) => !have.has(w.id));
  state.workouts.push(...fresh);
  save();
  return fresh.length;
}

export function exportJSON() {
  return JSON.stringify(state, null, 2);
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// ---- Cycles ----

export function currentCycle() {
  return state.cycles[state.cycles.length - 1] || null;
}

export function startCycle(tm, includeDeload) {
  const prev = currentCycle();
  if (prev && !prev.completedAt) prev.completedAt = new Date().toISOString();
  const cycle = {
    id: uid(),
    number: (prev?.number || 0) + 1,
    startedAt: new Date().toISOString(),
    completedAt: null,
    tm: { ...tm },
    deload: !!includeDeload,
  };
  state.cycles.push(cycle);
  save();
  return cycle;
}

export function workoutsForCycle(cycleId) {
  return state.workouts.filter((w) => w.cycleId === cycleId);
}

export function findWorkout(cycleId, week, day) {
  return state.workouts.find((w) => w.cycleId === cycleId && w.week === week && w.day === day);
}

// Schedule entries with their logged workout (if any), for the current cycle.
export function cycleProgress(cycle = currentCycle()) {
  if (!cycle) return [];
  return cycleSchedule(cycle.deload).map((slot) => ({ ...slot, workout: findWorkout(cycle.id, slot.week, slot.day) }));
}

export function nextSlot(cycle = currentCycle()) {
  return cycleProgress(cycle).find((s) => !s.workout || s.workout.status === 'active') || null;
}

export function isCycleComplete(cycle = currentCycle()) {
  return !!cycle && cycleProgress(cycle).every((s) => s.workout && s.workout.status !== 'active');
}

function buildOpts(cycle) {
  const smallest = Math.min(...state.settings.plates);
  return {
    increment: smallest * 2,
    bar: state.settings.barWeight,
    warmups: state.settings.warmups,
  };
}

export function previewWorkout(cycle, week, day) {
  return buildWorkout(week, day, cycle.tm, buildOpts(cycle));
}

export function startWorkout(cycle, week, day) {
  let w = findWorkout(cycle.id, week, day);
  if (w && w.status === 'active') {
    state.activeWorkoutId = w.id;
    save();
    return w;
  }
  if (w) state.workouts = state.workouts.filter((x) => x !== w); // restarting a skipped one
  w = {
    id: uid(),
    cycleId: cycle.id,
    cycleNumber: cycle.number,
    week,
    day,
    status: 'active',
    startedAt: new Date().toISOString(),
    finishedAt: null,
    notes: '',
    bodyweight: null,
    lifts: buildWorkout(week, day, cycle.tm, buildOpts(cycle)),
  };
  state.workouts.push(w);
  state.activeWorkoutId = w.id;
  save();
  return w;
}

export function skipWorkout(cycle, week, day) {
  const existing = findWorkout(cycle.id, week, day);
  if (existing) state.workouts = state.workouts.filter((x) => x !== existing);
  state.workouts.push({
    id: uid(), cycleId: cycle.id, cycleNumber: cycle.number, week, day,
    status: 'skipped', startedAt: null, finishedAt: new Date().toISOString(), lifts: [],
  });
  save();
}

export function unskipWorkout(cycle, week, day) {
  state.workouts = state.workouts.filter((w) => !(w.cycleId === cycle.id && w.week === week && w.day === day && w.status === 'skipped'));
  save();
}

export function getWorkout(id) {
  return state.workouts.find((w) => w.id === id) || null;
}

export function activeWorkout() {
  const w = getWorkout(state.activeWorkoutId);
  return w && w.status === 'active' ? w : null;
}

export function finishWorkout(w) {
  w.status = 'done';
  w.finishedAt = new Date().toISOString();
  if (state.activeWorkoutId === w.id) state.activeWorkoutId = null;
  state.timer = null;
  save();
}

export function deleteWorkout(w) {
  state.workouts = state.workouts.filter((x) => x !== w);
  if (state.activeWorkoutId === w.id) state.activeWorkoutId = null;
  save();
}

// ---- Records ----

// All completed AMRAP sets for a lift, oldest first, excluding one workout if given.
export function amrapHistory(lift, excludeWorkoutId = null) {
  const out = [];
  for (const w of state.workouts) {
    if (w.id === excludeWorkoutId || w.status === 'skipped') continue;
    for (const l of w.lifts) {
      if (l.lift !== lift) continue;
      for (const s of l.sets) {
        if (s.amrap && s.done && s.actual > 0) {
          out.push({ date: w.finishedAt || w.startedAt, weight: s.weight, reps: s.actual, e1rm: e1rm(s.weight, s.actual), workoutId: w.id });
        }
      }
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}

export function bestE1rm(lift, excludeWorkoutId) {
  return amrapHistory(lift, excludeWorkoutId).reduce((m, h) => Math.max(m, h.e1rm), 0);
}

// Best reps ever done (any working set) at exactly this weight.
export function bestRepsAt(lift, weight, excludeWorkoutId) {
  let best = 0;
  for (const w of state.workouts) {
    if (w.id === excludeWorkoutId) continue;
    for (const l of w.lifts) {
      if (l.lift !== lift) continue;
      for (const s of l.sets) {
        if (s.done && s.kind !== 'warmup' && s.weight === weight) best = Math.max(best, s.actual || 0);
      }
    }
  }
  return best;
}

// PRs earned by a given AMRAP set.
export function prsFor(workout, lift, set) {
  if (!set.amrap || !set.done || !set.actual) return [];
  const prs = [];
  const prevBest = bestE1rm(lift, workout.id);
  const mine = e1rm(set.weight, set.actual);
  if (mine > prevBest && prevBest > 0) prs.push('e1RM');
  const prevReps = bestRepsAt(lift, set.weight, workout.id);
  if (prevReps > 0 && set.actual > prevReps) prs.push('rep');
  return prs;
}

export { LIFTS };
