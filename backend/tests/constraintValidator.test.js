// Tests for CONFLICT DETECTION and the other hard constraints (no database needed).
// Run with:  npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildDataset } = require('./helpers');
const { validateEntry, isFacultyAvailable } = require('../services/constraintValidator');

const data = buildDataset();
const byId = (list, id) => list.find((x) => x._id === id);

// Builds a valid baseline entry: CSE-3A, CS301 (Data Structures), F001, CR101, Mon 09:00-09:50.
const baseEntry = (extra = {}) => ({
  section: 'CSE-3A',
  subject: 'CS301',
  faculty: 'F001',
  classroom: 'CR101',
  dayOfWeek: 'Monday',
  startTime: '09:00',
  endTime: '09:50',
  ...extra,
});

function check(entry, existingEntries = []) {
  return validateEntry({
    entry,
    section: byId(data.sections, entry.section),
    subject: byId(data.subjects, entry.subject),
    classroom: byId(data.classrooms, entry.classroom),
    timeSlots: data.timeSlots,
    availabilityRecords: data.availability.filter((a) => a.faculty === entry.faculty),
    existingEntries,
  });
}
const types = (violations) => violations.map((v) => v.type);

test('a correct entry has no violations', () => {
  assert.deepEqual(check(baseEntry()), []);
});

test('detects a SECTION clash (same section, overlapping time)', () => {
  const existing = [{ _id: 'e1', ...baseEntry({ subject: 'CS302', faculty: 'F002', classroom: 'CR102' }) }];
  const v = check(baseEntry(), existing);
  assert.deepEqual(types(v), ['SECTION_CLASH']);
  assert.equal(v[0].conflictingEntryId, 'e1');
});

test('detects a FACULTY clash (same teacher, different section)', () => {
  const existing = [{ _id: 'e1', ...baseEntry({ section: 'CSE-3B', classroom: 'CR102' }) }];
  assert.deepEqual(types(check(baseEntry(), existing)), ['FACULTY_CLASH']);
});

test('detects a CLASSROOM clash (same room, different section and teacher)', () => {
  const existing = [
    { _id: 'e1', ...baseEntry({ section: 'CSE-3B', subject: 'CS304', faculty: 'F004' }) },
  ];
  assert.deepEqual(types(check(baseEntry(), existing)), ['CLASSROOM_CLASH']);
});

test('no clash when the same resources are used at a different time', () => {
  const existing = [{ _id: 'e1', ...baseEntry({ startTime: '09:50', endTime: '10:40' }) }];
  assert.deepEqual(check(baseEntry(), existing), []);
});

test('an entry does not clash with itself when it is being edited', () => {
  const existing = [{ _id: 'e1', ...baseEntry() }];
  assert.deepEqual(check({ _id: 'e1', ...baseEntry() }, existing), []);
});

test('rejects a room that is too small', () => {
  // 3A has 58 students; a 40-seat room is not enough.
  const small = { _id: 'SMALL', roomId: 'SMALL', capacity: 40, roomType: 'classroom' };
  const v = validateEntry({
    entry: baseEntry({ classroom: 'SMALL' }),
    section: byId(data.sections, 'CSE-3A'),
    subject: byId(data.subjects, 'CS301'),
    classroom: small,
    timeSlots: data.timeSlots,
    availabilityRecords: [],
    existingEntries: [],
  });
  assert.deepEqual(types(v), ['CAPACITY']);
});

test('lab subject must use a laboratory, theory subject must not', () => {
  const labInClassroom = check(
    baseEntry({ subject: 'CS351', classroom: 'CR101' })
  );
  assert.ok(types(labInClassroom).includes('ROOM_TYPE'));

  const theoryInLab = check(baseEntry({ classroom: 'LAB1' }));
  assert.ok(types(theoryInLab).includes('ROOM_TYPE'));

  const labInLab = check(baseEntry({ subject: 'CS351', classroom: 'LAB1' }));
  assert.deepEqual(labInLab, []);
});

test('rejects a time that is not a teaching slot (break, or no slot at all)', () => {
  assert.ok(types(check(baseEntry({ startTime: '10:40', endTime: '10:55' }))).includes('NOT_WORKING_SLOT')); // break
  assert.ok(types(check(baseEntry({ dayOfWeek: 'Saturday' }))).includes('NOT_WORKING_SLOT')); // no Saturday slots
  assert.ok(types(check(baseEntry({ startTime: '09:10', endTime: '10:00' }))).includes('NOT_WORKING_SLOT')); // not aligned
});

test('faculty availability: "unavailable" record blocks the slot', () => {
  // F002 is unavailable Monday 09:00-10:40
  const v = check(baseEntry({ subject: 'CS302', faculty: 'F002' }));
  assert.deepEqual(types(v), ['FACULTY_AVAILABILITY']);
  // ...but Tuesday is fine
  assert.deepEqual(check(baseEntry({ subject: 'CS302', faculty: 'F002', dayOfWeek: 'Tuesday' })), []);
});

test('faculty availability: "available" records form a whitelist', () => {
  const records = data.availability.filter((a) => a.faculty === 'F005'); // Mon-Wed only
  const slot = (dayOfWeek) => ({ dayOfWeek, startTime: '09:00', endTime: '09:50' });
  assert.equal(isFacultyAvailable(slot('Monday'), records), true);
  assert.equal(isFacultyAvailable(slot('Thursday'), records), false);
  // A teacher with no records at all is always available.
  assert.equal(isFacultyAvailable(slot('Thursday'), []), true);
});

test('rejects a faculty member who is not assigned to the subject', () => {
  assert.deepEqual(types(check(baseEntry({ faculty: 'F004' }))), ['FACULTY_NOT_ASSIGNED']);
});

test('rejects a subject that belongs to another semester', () => {
  // CS501 is a semester-5 subject; CSE-3A is semester 3.
  const v = check(baseEntry({ subject: 'CS501', faculty: 'F002', dayOfWeek: 'Tuesday' }));
  assert.ok(types(v).includes('SUBJECT_SECTION_MISMATCH'));
});

test('rejects more periods than periodsPerWeek', () => {
  // CS301 needs 4 periods a week; 4 already exist (Tue-Fri), so a 5th is rejected.
  const days = ['Tuesday', 'Wednesday', 'Thursday', 'Friday'];
  const existing = days.map((d, i) => ({ _id: `e${i}`, ...baseEntry({ dayOfWeek: d }) }));
  assert.ok(types(check(baseEntry(), existing)).includes('WEEKLY_LIMIT'));
});
