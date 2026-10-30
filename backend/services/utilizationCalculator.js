// CLASSROOM UTILIZATION CALCULATOR
// ----------------------------------------------------------------------------
// Formula (as required):
//   utilization % = (occupied available teaching periods / total available teaching periods) * 100
//
// ASSUMPTIONS (please state these in your report):
//   1. Calculation period = ONE TEACHING WEEK (the weekly timetable repeats every week).
//   2. "Total available teaching periods" of a room = the number of TimeSlots with
//      slotType "teaching" in the week. Every classroom is assumed to be available in
//      every teaching slot (there is no room-availability model yet).
//      Breaks and lunch slots are NOT counted.
//   3. "Occupied periods" = the number of distinct teaching slots in which the room has a
//      Timetable entry. A 2-period lab session counts as 2 occupied periods.
//   4. Timetable entries whose day/start/end do not match a teaching slot are ignored.
//   5. If the total is 0 (no teaching slots defined) the percentage is reported as 0
//      instead of dividing by zero.
// Pure functions: no database access.

const slotKey = (day, start, end) => `${day}|${start}|${end}`;
const idOf = (x) => (x && x._id !== undefined ? String(x._id) : String(x));

const round2 = (n) => Math.round(n * 100) / 100;

// Safe percentage: returns 0 when total is 0 (or not a positive number).
function percentage(occupied, total) {
  if (!total || total <= 0) return 0;
  return round2((occupied / total) * 100);
}

function calculateUtilization({ classrooms, timeSlots, timetableEntries }) {
  const teachingKeys = new Set(
    timeSlots
      .filter((s) => (s.slotType || 'teaching') === 'teaching')
      .map((s) => slotKey(s.dayOfWeek, s.startTime, s.endTime))
  );
  const totalAvailablePeriods = teachingKeys.size;

  // roomId -> set of occupied slot keys
  const occupiedByRoom = new Map();
  for (const entry of timetableEntries) {
    const key = slotKey(entry.dayOfWeek, entry.startTime, entry.endTime);
    if (!teachingKeys.has(key)) continue; // assumption 4
    const room = idOf(entry.classroom);
    if (!occupiedByRoom.has(room)) occupiedByRoom.set(room, new Set());
    occupiedByRoom.get(room).add(key);
  }

  const results = classrooms.map((room) => {
    const occupiedPeriods = (occupiedByRoom.get(idOf(room._id)) || new Set()).size;
    return {
      classroom: room._id,
      roomId: room.roomId,
      roomName: room.roomName,
      totalAvailablePeriods,
      occupiedPeriods,
      utilizationPercentage: percentage(occupiedPeriods, totalAvailablePeriods),
    };
  });

  // Overall figure for all rooms together.
  const totalAll = totalAvailablePeriods * classrooms.length;
  const occupiedAll = results.reduce((sum, r) => sum + r.occupiedPeriods, 0);

  return {
    results,
    overall: {
      totalAvailablePeriods: totalAll,
      occupiedPeriods: occupiedAll,
      utilizationPercentage: percentage(occupiedAll, totalAll),
    },
    assumptions: [
      'Calculation period is one teaching week.',
      'Every classroom is assumed available in every teaching time slot (breaks/lunch excluded).',
      'Occupied periods = distinct teaching slots in which the room has a timetable entry.',
      'If there are no teaching slots, utilization is reported as 0%.',
    ],
  };
}

module.exports = { calculateUtilization, percentage };
