// Boostcamp history exporter.
// Run on https://www.boostcamp.app/history while logged in (as a bookmarklet or
// pasted into the browser console). It steps back through the history calendar
// month by month, reads each workout's program week/day and the best set per
// exercise, and downloads boostcamp-history.json for the 5/3/1 Tracker to import.
// Nothing is sent anywhere: the data goes from the page to your downloads folder.
(async (opts = window.__bcExportOptions || {}) => {
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const fail = (msg) => { alert(`Boostcamp export: ${msg}`); throw new Error(msg); };

  if (!/(^|\.)boostcamp\.app$/.test(location.hostname) || !location.pathname.startsWith('/history')) {
    fail('open https://www.boostcamp.app/history (logged in) and run this there.');
  }
  const main = document.querySelector('main') || document.body;
  const monthTitle = () => {
    const m = main.innerText.match(/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4})$/m);
    return m ? m[0] : null;
  };
  const leaf = (text) => [...main.querySelectorAll('*')].find((e) => e.children.length === 0 && e.textContent.trim() === text);
  const todayEl = leaf('Today');
  if (!todayEl || !monthTitle()) fail('could not find the history calendar. Boostcamp may have changed their page.');
  const nav = todayEl.parentElement;
  const prevBtn = nav.firstElementChild;

  // Progress overlay
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;z-index:2147483647;left:50%;top:20px;transform:translateX(-50%);background:#e8590c;color:#fff;font:600 15px system-ui;padding:12px 18px;border-radius:10px;box-shadow:0 4px 20px rgba(0,0,0,.4)';
  document.body.append(box);
  const status = (t) => { box.textContent = `5/3/1 Tracker export: ${t}`; };

  // Start from the current month.
  todayEl.click();
  await sleep(800);

  const pages = [];
  let empty = 0;
  for (let i = 0; i < 240; i++) {
    const title = monthTitle();
    const text = main.innerText;
    const n = (text.match(/Week \d+ · Day \d+/g) || []).length;
    pages.push({ title, text });
    status(`${title}: ${n} workouts`);
    if (n === 0) { if (++empty >= 6) break; } else empty = 0;
    prevBtn.click();
    for (let j = 0; j < 50 && monthTitle() === title; j++) await sleep(100);
    if (monthTitle() === title) break; // didn't move; stop
    await sleep(600); // let the month's workouts render
  }

  // Parse. Calendar pages include overflow days from neighbouring months, so
  // dedupe on date + week + day.
  const byKey = new Map();
  for (const { title, text } of pages) {
    const [tm, ty] = title.split(' ');
    const tmi = MON.indexOf(tm), tyi = +ty;
    const lines = text.split('\n').map((s) => s.trim()).filter(Boolean);
    let date = null, cur = null;
    for (let i = 0; i < lines.length; i++) {
      const L = lines[i];
      let m = L.match(/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2})$/);
      if (m) {
        const mi = MON.indexOf(m[1]);
        let y = tyi;
        if (mi - tmi > 6) y--; else if (tmi - mi > 6) y++;
        date = `${y}-${String(mi + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`;
        cur = null;
        continue;
      }
      m = L.match(/^Week (\d+) · Day (\d+)$/);
      if (m && date) {
        cur = { date, program: lines[i - 1], week: +m[1], day: +m[2], exercises: [] };
        byKey.set(`${date}|${cur.week}|${cur.day}`, cur);
        continue;
      }
      m = L.match(/^([\d.]+) (lb|lbs|kg) x (\d+)$/);
      if (m && cur) {
        cur.exercises.push({ name: lines[i - 2], sets: +lines[i - 1] || null, weight: +m[1], unit: m[2] === 'kg' ? 'kg' : 'lb', reps: +m[3] });
      }
    }
  }
  const workouts = [...byKey.values()].filter((w) => w.exercises.length).sort((a, b) => (a.date < b.date ? -1 : 1));
  const data = { type: 'workout-history', source: 'Boostcamp', exportedAt: new Date().toISOString(), workouts };

  if (opts.returnOnly) { box.remove(); return data; }
  if (!workouts.length) { box.remove(); fail('no workouts found.'); }

  // Browsers (Safari especially) only allow a download right after a click,
  // and walking the calendar takes a while, so finish with a button.
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
  box.textContent = `Found ${workouts.length} workouts (${workouts[0].date} to ${workouts.at(-1).date}). `;
  const btn = Object.assign(document.createElement('a'), { href: url, download: 'boostcamp-history.json', textContent: 'Download file' });
  btn.style.cssText = 'display:inline-block;margin-left:8px;background:#fff;color:#e8590c;padding:6px 12px;border-radius:8px;text-decoration:none;cursor:pointer';
  const close = Object.assign(document.createElement('a'), { href: '#', textContent: '✕' });
  close.style.cssText = 'margin-left:12px;color:#fff;text-decoration:none';
  close.onclick = (e) => { e.preventDefault(); box.remove(); URL.revokeObjectURL(url); };
  btn.onclick = () => { setTimeout(() => { box.firstChild.textContent = 'Saved boostcamp-history.json to your Downloads folder. '; }, 100); };
  box.append(btn, close);
  return data;
})();
