import { DAY_ORDER } from './format.js';

const isTeaching = (slot) => (slot.slotType || 'teaching') === 'teaching';

// Number of distinct teaching periods in a week (the denominator used by the backend's
// utilization formula: every room is assumed available in every teaching slot).
export function countTeachingSlots(timeSlots) {
  return new Set(timeSlots.filter(isTeaching).map((s) => `${s.dayOfWeek}|${s.startTime}|${s.endTime}`)).size;
}

// Builds the weekly grid from the saved time slots and a list of timetable entries.
//   days  -> column names (only days that have at least one time slot)
//   rows  -> one row per time range, with cells[day] = entry or null
//   hiddenEntries -> entries that do not match any time slot (should not happen)
export function buildGrid(timeSlots, entries) {
  const days = DAY_ORDER.filter((d) => timeSlots.some((s) => s.dayOfWeek === d));

  const rowMap = new Map();
  timeSlots.forEach((slot) => {
    const key = `${slot.startTime}|${slot.endTime}`;
    const existing = rowMap.get(key);
    if (!existing) {
      rowMap.set(key, { key, start: slot.startTime, end: slot.endTime, type: slot.slotType || 'teaching' });
    } else if (isTeaching(slot)) {
      existing.type = 'teaching';
    }
  });

  // Inject official break periods:
  // Tea Break: 10:30 AM – 11:00 AM
  // Lunch Break: 1:00 PM – 2:00 PM (13:00 – 14:00)
  const BREAK_PERIODS = [
    { start: '10:30', end: '11:00', type: 'tea', label: 'Tea Break', timing: '10:30 AM – 11:00 AM' },
    { start: '13:00', end: '14:00', type: 'lunch', label: 'Lunch Break', timing: '1:00 PM – 2:00 PM' },
  ];

  BREAK_PERIODS.forEach((b) => {
    const key = `${b.start}|${b.end}`;
    if (!rowMap.has(key)) {
      rowMap.set(key, { key, start: b.start, end: b.end, type: b.type, label: b.label, timing: b.timing });
    }
  });

  const rows = [...rowMap.values()].sort((a, b) => a.start.localeCompare(b.start));

  const byCell = new Map();
  entries.forEach((entry) => {
    const key = `${entry.dayOfWeek}|${entry.startTime}|${entry.endTime}`;
    if (!byCell.has(key)) byCell.set(key, []);
    byCell.get(key).push(entry);
  });

  let placed = 0;
  const filledRows = rows.map((row) => {
    if (row.type !== 'teaching') {
      return row;
    }
    const cells = {};
    days.forEach((day) => {
      const cellEntries = byCell.get(`${day}|${row.start}|${row.end}`) || [];
      const slotExists = timeSlots.some(
        (s) => s.dayOfWeek === day && s.startTime === row.start && s.endTime === row.end
      );
      cells[day] = {
        entry: cellEntries[0] || null,
        entries: cellEntries,
        slotExists,
      };
      placed += cellEntries.length;
    });
    return { ...row, cells };
  });

  return { days, rows: filledRows, hiddenEntries: entries.length - placed };
}

// Turns one dry-run generation result into the numbers shown on the comparison page.
// Everything comes from the backend response; the only things computed here are
// "rooms used" and "mean utilization of used rooms", which are derived from the preview
// (list of generated periods) with the SAME formula as the backend's compare script:
//   mean utilization of used rooms = periods / (rooms used * teaching periods per week) * 100
export function summarizeRun(result, teachingSlots, requestMs) {
  const preview = result.preview || [];
  const roomsUsed = new Set(preview.map((p) => p.roomId)).size;
  const meanUsedRoomUtil =
    roomsUsed > 0 && teachingSlots > 0 ? (preview.length / (roomsUsed * teachingSlots)) * 100 : 0;

  return {
    strategy: result.strategy,
    optimizedFlag: result.optimizedFlag !== undefined ? result.optimizedFlag : (result.optimized ?? false),
    sessionsRequested: result.stats.sessionsRequested,
    sessionsScheduled: result.stats.sessionsScheduled,
    sessionsUnscheduled: result.stats.sessionsUnscheduled,
    periodsScheduled: result.stats.periodsCreated,
    hardViolations: result.validation.violations.length, // the backend lists at most 20
    valid: result.validation.isValid,
    roomsUsed,
    meanUsedRoomUtil,
    unusedSeatPct: result.objectiveMetrics.averageUnusedSeatPercent,
    idlePeriods: result.objectiveMetrics.idlePeriodsBetweenClasses,
    repeatedSubjectDays: result.objectiveMetrics.sameSubjectRepeatedOnDay,
    requestMs,
    unscheduled: result.unscheduled,
  };
}
