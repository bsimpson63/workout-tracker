// Rest timer: counts against a stored end time so it stays accurate when the
// page is throttled, and pre-schedules the beep on the Web Audio clock.
import { state, save } from './store.js';

let audioCtx = null;
let scheduled = []; // oscillators queued for the current timer
let tickHandle = null;
let firedFor = null; // endAt we've already alerted for
let onTick = () => {};

export function setTickHandler(fn) {
  onTick = fn;
}

// Must be called from a user gesture (tap) so mobile browsers allow audio.
export function unlockAudio() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch (e) {
    console.warn('Audio unavailable', e);
  }
}

// Call on any tap: unlocks audio and, if a timer survived a reload, queues its beep.
export function onUserGesture() {
  unlockAudio();
  const t = state.timer;
  if (t && !scheduled.length) {
    const rem = (t.endAt - Date.now()) / 1000;
    if (rem > 0) scheduleBeeps(rem);
  }
}

function clearScheduled() {
  for (const o of scheduled) {
    try { o.stop(); } catch {}
  }
  scheduled = [];
}

// Three short beeps starting `delaySec` from now.
function scheduleBeeps(delaySec) {
  if (!audioCtx || !state.settings.sound) return;
  const t0 = audioCtx.currentTime + Math.max(0, delaySec);
  for (let i = 0; i < 3; i++) {
    const start = t0 + i * 0.35;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'square';
    osc.frequency.value = i === 2 ? 1320 : 880;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.35, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.25);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(start);
    osc.stop(start + 0.27);
    scheduled.push(osc);
  }
}

export function testBeep() {
  unlockAudio();
  const prev = scheduled;
  scheduled = [];
  scheduleBeeps(0.05);
  scheduled = prev;
  if (state.settings.vibrate && navigator.vibrate) navigator.vibrate([200, 100, 200, 100, 400]);
}

export function startTimer(seconds, label) {
  unlockAudio();
  clearScheduled();
  const now = Date.now();
  state.timer = { endAt: now + seconds * 1000, duration: seconds, label };
  firedFor = null;
  scheduleBeeps(seconds);
  save();
  ensureTicking();
}

export function adjustTimer(deltaSec) {
  const t = state.timer;
  if (!t) return;
  t.endAt += deltaSec * 1000;
  t.duration = Math.max(1, t.duration + deltaSec);
  clearScheduled();
  const remaining = (t.endAt - Date.now()) / 1000;
  if (remaining > 0) {
    firedFor = null;
    scheduleBeeps(remaining);
  }
  save();
}

export function stopTimer() {
  clearScheduled();
  state.timer = null;
  save();
}

export function remainingMs() {
  return state.timer ? state.timer.endAt - Date.now() : 0;
}

async function alertDone() {
  if (state.settings.vibrate && navigator.vibrate) navigator.vibrate([300, 150, 300, 150, 600]);
  // If the beeps weren't pre-scheduled (e.g. page reloaded mid-rest), play them now.
  if (!scheduled.length) scheduleBeeps(0);
  if (state.settings.notify && document.hidden && 'serviceWorker' in navigator && Notification.permission === 'granted') {
    try {
      const reg = await navigator.serviceWorker.ready;
      reg.showNotification('Rest over', { body: `Time for your next set${state.timer?.label ? ` — ${state.timer.label}` : ''}`, tag: 'rest', renotify: true, vibrate: [300, 150, 300] });
    } catch {}
  }
}

function tick() {
  const t = state.timer;
  if (!t) {
    stopTicking();
    onTick();
    return;
  }
  const rem = t.endAt - Date.now();
  if (rem <= 0 && firedFor !== t.endAt) {
    firedFor = t.endAt;
    alertDone();
  }
  // Auto-dismiss 30s after expiry.
  if (rem < -30000) {
    stopTimer();
    return;
  }
  onTick();
}

export function ensureTicking() {
  if (tickHandle) return;
  tickHandle = setInterval(tick, 250);
  tick();
}

function stopTicking() {
  clearInterval(tickHandle);
  tickHandle = null;
}

// Resume after reload: if a timer was running, keep counting (and alert if
// it expired while we were away, unless that was long ago).
export function restoreTimer() {
  const t = state.timer;
  if (!t) return;
  const rem = t.endAt - Date.now();
  if (rem < -30000) {
    state.timer = null;
    save();
    return;
  }
  if (rem <= 0) firedFor = t.endAt; // don't blare on reload
  ensureTicking();
}
