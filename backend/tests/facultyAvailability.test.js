const test = require('node:test');
const assert = require('node:assert/strict');
const { isFacultyAvailable, validateEntry } = require('../services/constraintValidator');
const { generateTimetable } = require('../services/timetableGenerator');
require('../services/geneticAlgorithm');
const { buildDataset } = require('./helpers');

test('faculty availability: faculty with 0 records is available across all slots by default', () => {
  const data = buildDataset();
  const teachingSlots = data.timeSlots.filter((s) => (s.slotType || 'teaching') === 'teaching');
  assert.ok(teachingSlots.length > 0, 'Must have teaching slots');

  // Any faculty member with an empty array of availability records must be available in every slot
  for (const slot of teachingSlots) {
    const available = isFacultyAvailable(
      { dayOfWeek: slot.dayOfWeek, startTime: slot.startTime, endTime: slot.endTime },
      []
    );
    assert.equal(
      available,
      true,
      `Faculty with 0 records must be available on ${slot.dayOfWeek} ${slot.startTime}-${slot.endTime}`
    );
  }
});

test('faculty availability: "unavailable" restriction blocks only overlapping slots', () => {
  const restriction = {
    faculty: 'F001',
    dayOfWeek: 'Monday',
    startTime: '08:30',
    endTime: '09:30',
    status: 'unavailable',
  };

  // Exact match -> blocked
  assert.equal(
    isFacultyAvailable(
      { dayOfWeek: 'Monday', startTime: '08:30', endTime: '09:30' },
      [restriction]
    ),
    false
  );

  // Partial overlap -> blocked
  assert.equal(
    isFacultyAvailable(
      { dayOfWeek: 'Monday', startTime: '08:45', endTime: '09:45' },
      [restriction]
    ),
    false
  );

  // Different slot on the same day -> available
  assert.equal(
    isFacultyAvailable(
      { dayOfWeek: 'Monday', startTime: '09:30', endTime: '10:30' },
      [restriction]
    ),
    true
  );

  // Different day -> available
  assert.equal(
    isFacultyAvailable(
      { dayOfWeek: 'Tuesday', startTime: '08:30', endTime: '09:30' },
      [restriction]
    ),
    true
  );
});

test('timetable generator (Greedy) respects "unavailable" restriction and schedules without clashes', () => {
  const data = buildDataset({ availability: [] }); // Start with clean empty availability
  const targetFaculty = data.faculty[0]._id;
  const targetSubject = data.subjects.find((s) => (s.faculty || []).includes(targetFaculty));
  assert.ok(targetSubject, 'Must have subject for target faculty');

  // Restrict faculty from Monday first period
  const blockedSlot = data.timeSlots.find(
    (s) => s.dayOfWeek === 'Monday' && (s.slotType || 'teaching') === 'teaching'
  );
  assert.ok(blockedSlot, 'Must find Monday teaching slot');

  const availability = [
    {
      faculty: targetFaculty,
      dayOfWeek: blockedSlot.dayOfWeek,
      startTime: blockedSlot.startTime,
      endTime: blockedSlot.endTime,
      status: 'unavailable',
    },
  ];

  const result = generateTimetable({
    strategy: 'greedy',
    sections: data.sections.slice(0, 1),
    subjects: [targetSubject],
    classrooms: data.classrooms,
    timeSlots: data.timeSlots,
    availability,
  });

  assert.ok(result.entries.length > 0, 'Should schedule entries');

  // Verify that target faculty was NEVER placed in the blocked slot
  const clash = result.entries.find(
    (e) =>
      e.faculty === targetFaculty &&
      e.dayOfWeek === blockedSlot.dayOfWeek &&
      e.startTime === blockedSlot.startTime
  );
  assert.equal(clash, undefined, 'Greedy must not place faculty in blocked unavailable slot');
});

test('timetable generator (Genetic) respects "unavailable" restriction', () => {
  const data = buildDataset({ availability: [] });
  const targetFaculty = data.faculty[0]._id;
  const targetSubject = data.subjects.find((s) => (s.faculty || []).includes(targetFaculty));

  const blockedSlot = data.timeSlots.find(
    (s) => s.dayOfWeek === 'Monday' && (s.slotType || 'teaching') === 'teaching'
  );

  const availability = [
    {
      faculty: targetFaculty,
      dayOfWeek: blockedSlot.dayOfWeek,
      startTime: blockedSlot.startTime,
      endTime: blockedSlot.endTime,
      status: 'unavailable',
    },
  ];

  const result = generateTimetable({
    strategy: 'genetic',
    sections: data.sections.slice(0, 1),
    subjects: [targetSubject],
    classrooms: data.classrooms,
    timeSlots: data.timeSlots,
    availability,
  });

  assert.ok(result.entries.length > 0, 'Should schedule entries');

  const clash = result.entries.find(
    (e) =>
      e.faculty === targetFaculty &&
      e.dayOfWeek === blockedSlot.dayOfWeek &&
      e.startTime === blockedSlot.startTime
  );
  assert.equal(clash, undefined, 'Genetic algorithm must not place faculty in blocked unavailable slot');
});

test('empty availability array produces 100% full availability for both algorithms', () => {
  const data = buildDataset({ availability: [] });

  const greedyResult = generateTimetable({
    strategy: 'greedy',
    sections: data.sections.slice(0, 1),
    subjects: data.subjects.slice(0, 2),
    classrooms: data.classrooms,
    timeSlots: data.timeSlots,
    availability: [],
  });
  assert.ok(greedyResult.entries.length > 0);

  const geneticResult = generateTimetable({
    strategy: 'genetic',
    sections: data.sections.slice(0, 1),
    subjects: data.subjects.slice(0, 2),
    classrooms: data.classrooms,
    timeSlots: data.timeSlots,
    availability: [],
  });
  assert.ok(geneticResult.entries.length > 0);
});

