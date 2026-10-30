// "Recent activity" is NOT a real log: the backend has none. It is built from timestamps that
// already exist in the data:
//   - timetable entries (createdAt)  -> entries created within 15 s of each other = one generation
//   - utilization snapshots (evaluationDate) -> one saved snapshot
const BATCH_WINDOW_MS = 15000;

export function buildActivity(entries, history) {
  const items = [];

  const sorted = [...entries]
    .filter((e) => e.createdAt)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  let current = null;
  for (const entry of sorted) {
    const time = new Date(entry.createdAt).getTime();
    if (current && current.lastTime - time <= BATCH_WINDOW_MS) {
      current.count += 1;
      current.lastTime = time;
      if (entry.section) current.sections.add(entry.section.sectionId);
    } else {
      current = { time, lastTime: time, count: 1, sections: new Set(entry.section ? [entry.section.sectionId] : []) };
      items.push({ kind: 'timetable', time, data: current });
    }
  }

  const byDate = new Map();
  for (const h of history) {
    const key = h.evaluationDate;
    if (!byDate.has(key)) byDate.set(key, []);
    byDate.get(key).push(h);
  }
  byDate.forEach((rows, date) => {
    items.push({ kind: 'snapshot', time: new Date(date).getTime(), data: { rooms: rows.length, rows } });
  });

  return items.sort((a, b) => b.time - a.time);
}
