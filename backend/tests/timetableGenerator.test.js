// Tests for the timetable generator and the whole-timetable audit (no database needed).
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildDataset } = require('./helpers');
const { generateTimetable, registerStrategy } = require('../services/timetableGenerator');
const { auditTimetable } = require('../services/constraintValidator');

const generateFor = (data, options) =>
  generateTimetable({ ...data, allSections: data.sections, fixedEntries: [] }, options);

test('generator builds a complete timetable for the sample data that passes the audit', () => {
  const data = buildDataset();
  const result = generateFor(data);

  assert.equal(result.unscheduled.length, 0, JSON.stringify(result.unscheduled));
  assert.equal(result.optimized, false); // we never claim optimization
  assert.equal(result.validation.isValid, true);

  // Required periods: 3A=15, 3B=15, 5A=12  -> 42 periods
  assert.equal(result.entries.length, 42);

  const audit = auditTimetable({ ...data, entries: result.entries });
  assert.deepEqual(audit.violations, []);
  assert.deepEqual(audit.shortfalls, []);
  assert.equal(audit.isComplete, true);
});

test('generator is deterministic (same input, same timetable)', () => {
  const strip = (r) => r.entries.map(({ _id, ...rest }) => rest);
  assert.deepEqual(strip(generateFor(buildDataset())), strip(generateFor(buildDataset())));
});

test('lab sessions are scheduled as consecutive periods in one room with one teacher', () => {
  const result = generateFor(buildDataset());
  const labEntries = result.entries.filter((e) => e.subject === 'CS351' && e.section === 'CSE-3A');
  assert.equal(labEntries.length, 2);
  assert.equal(labEntries[0].dayOfWeek, labEntries[1].dayOfWeek);
  assert.equal(labEntries[0].classroom, labEntries[1].classroom);
  assert.equal(labEntries[0].faculty, labEntries[1].faculty);
  assert.equal(labEntries[0].endTime, labEntries[1].startTime); // back to back, no break between
});

test('a section too big for every room is reported as unscheduled, never silently placed', () => {
  const data = buildDataset();
  data.sections = data.sections.map((s) => (s._id === 'CSE-3A' ? { ...s, studentCount: 500 } : s));
  const result = generateFor(data);

  const failedForBigSection = result.unscheduled.filter((u) => u.sectionId === 'CSE-3A');
  assert.equal(failedForBigSection.length, 14); // all 14 weekly sessions of CSE-3A (13 theory + 1 lab)
  assert.ok(failedForBigSection[0].reason.includes('No classroom is suitable'));
  assert.equal(result.entries.filter((e) => e.section === 'CSE-3A').length, 0);
  assert.equal(result.validation.isValid, true);
});

test('impossible demand is reported with the blocking reasons', () => {
  // Only ONE teaching period in the whole week, but CSE-3A alone needs 15.
  const data = buildDataset();
  data.timeSlots = data.timeSlots.filter(
    (t) => t.slotType !== 'teaching' || (t.dayOfWeek === 'Monday' && t.startTime === '13:25')
  );
  const result = generateFor(data);
  assert.ok(result.unscheduled.length > 0);
  assert.equal(result.validation.isValid, true); // what WAS placed is still valid
  assert.ok(result.unscheduled.every((u) => typeof u.reason === 'string' && u.reason.length > 0));
});

test('existing entries of other sections are respected (fixedEntries)', () => {
  const data = buildDataset();
  // First schedule only 3A, then schedule 3B around it.
  const first = generateTimetable(
    { ...data, sections: data.sections.filter((s) => s._id === 'CSE-3A'), allSections: data.sections, fixedEntries: [] }
  );
  const second = generateTimetable({
    ...data,
    sections: data.sections.filter((s) => s._id === 'CSE-3B'),
    allSections: data.sections,
    fixedEntries: first.entries,
  });
  assert.equal(second.unscheduled.length, 0);
  const audit = auditTimetable({ ...data, entries: [...first.entries, ...second.entries] });
  assert.deepEqual(audit.violations, []);
});

test('audit catches a hand-made timetable with clashes and reports shortfalls', () => {
  const data = buildDataset();
  const entry = {
    section: 'CSE-3A', subject: 'CS301', faculty: 'F001', classroom: 'CR101',
    dayOfWeek: 'Monday', startTime: '09:00', endTime: '09:50',
  };
  const entries = [
    { _id: 'a', ...entry },
    { _id: 'b', ...entry, section: 'CSE-3B', classroom: 'CR102' }, // same teacher at the same time
  ];
  const audit = auditTimetable({ ...data, entries });
  assert.equal(audit.isValid, false);
  assert.ok(audit.violations.some((v) => v.type === 'FACULTY_CLASH'));
  assert.ok(audit.shortfalls.length > 0);
});

test('unknown strategy name is rejected; new strategies can be plugged in', () => {
  const data = buildDataset();
  assert.throws(() => generateFor(data, { strategy: 'no-such-strategy' }), /Unknown strategy/);

  // A do-nothing "strategy" proves the extension point works.
  registerStrategy('empty', () => ({ entries: [], unscheduled: [] }));
  const result = generateFor(data, { strategy: 'empty' });
  assert.equal(result.strategy, 'empty');
  assert.equal(result.entries.length, 0);
  assert.equal(result.optimized, false);
});
