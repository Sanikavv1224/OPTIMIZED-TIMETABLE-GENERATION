// CONSTRAINT VALIDATOR
// ----------------------------------------------------------------------------
// This file contains the HARD CONSTRAINTS of the timetable. A hard constraint is a rule
// that can never be broken: a timetable that breaks one is INVALID.
//
//   1. A faculty member cannot teach two classes at the same time        (FACULTY_CLASH)
//   2. A classroom cannot host two classes at the same time              (CLASSROOM_CLASH)
//   3. A section cannot attend two classes at the same time              (SECTION_CLASH)
//   4. Classroom capacity >= section student count                       (CAPACITY)
//   5. Practical/lab subjects use laboratories, theory uses normal rooms (ROOM_TYPE)
//   6. Faculty must be available in the slot                             (FACULTY_AVAILABILITY)
//   7. Only real teaching time slots may be used                         (NOT_WORKING_SLOT)
//   8. A subject must not exceed its periodsPerWeek                      (WEEKLY_LIMIT)
//   9. Faculty must be one of the subject's assigned faculty             (FACULTY_NOT_ASSIGNED)
//  10. Subject must belong to the section's department + semester        (SUBJECT_SECTION_MISMATCH)
//
// "Subjects should meet their required weekly periods" is checked as a SHORTFALL report
// (see auditTimetable) because a partial timetable is still a valid one while it is built.
//
// Optimization objectives (soft goals such as "fewer gaps") are NOT in this file.
// They live in timetableGenerator.js (scoreTimetable). Hard = must hold. Soft = nice to have.
//
// Everything here is a PURE FUNCTION (no database access), so it is easy to test and is
// reused by the manual-entry API, the generator, and any future optimizer.

const CLASH_TYPES = ['SECTION_CLASH', 'FACULTY_CLASH', 'CLASSROOM_CLASH'];

// ---- small helpers ----------------------------------------------------------

// "09:30" -> 570 minutes
const timeToMinutes = (t) => {
  const [h, m] = String(t).split(':').map(Number);
  return h * 60 + m;
};

// True if [aStart,aEnd) and [bStart,bEnd) share any time.
const timesOverlap = (aStart, aEnd, bStart, bEnd) =>
  timeToMinutes(aStart) < timeToMinutes(bEnd) && timeToMinutes(bStart) < timeToMinutes(aEnd);

// Works with ObjectId, string, or a populated document ({_id: ...}).
const idOf = (x) => (x && x._id !== undefined ? String(x._id) : String(x));

const sameText = (a, b) =>
  String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

const isLabSubject = (subject) =>
  subject.requiresLab === true || ['practical', 'laboratory'].includes(subject.subjectType);

// Subjects that a section must study: same department and semester.
const subjectsForSection = (section, subjects) =>
  subjects.filter(
    (s) => sameText(s.department, section.department) && Number(s.semester) === Number(section.semester)
  );

const isTeachingSlot = (slot) => (slot.slotType || 'teaching') === 'teaching';

// ---- individual rules -------------------------------------------------------

// Rules 4 and 5: is this room suitable for this subject + section?
// Returns a list of violations (empty list = suitable).
function checkRoomSuitability(subject, classroom, section) {
  const violations = [];
  if (Number(classroom.capacity) < Number(section.studentCount)) {
    violations.push({
      type: 'CAPACITY',
      message: `Classroom capacity (${classroom.capacity}) is smaller than the section's student count (${section.studentCount})`,
    });
  }
  const needsLab = isLabSubject(subject);
  if (needsLab && classroom.roomType !== 'laboratory') {
    violations.push({
      type: 'ROOM_TYPE',
      message: 'This subject needs a laboratory, but the classroom is not a laboratory',
    });
  }
  if (!needsLab && classroom.roomType === 'laboratory') {
    violations.push({
      type: 'ROOM_TYPE',
      message: 'This is a theory subject and cannot be scheduled in a laboratory',
    });
  }
  return violations;
}

// Rule 6: availability. See models/FacultyAvailability.js for how records are interpreted.
function isFacultyAvailable(entry, availabilityRecords) {
  const sameDay = availabilityRecords.filter((r) => r.dayOfWeek === entry.dayOfWeek);

  const blocked = sameDay.some(
    (r) =>
      r.status === 'unavailable' &&
      timesOverlap(r.startTime, r.endTime, entry.startTime, entry.endTime)
  );
  if (blocked) return false;

  const hasWhitelist = availabilityRecords.some((r) => r.status === 'available');
  if (!hasWhitelist) return true; // no restrictions recorded

  return sameDay.some(
    (r) =>
      r.status === 'available' &&
      timeToMinutes(r.startTime) <= timeToMinutes(entry.startTime) &&
      timeToMinutes(r.endTime) >= timeToMinutes(entry.endTime)
  );
}

// ---- the main check ---------------------------------------------------------

// Checks ONE proposed timetable entry against every hard constraint.
//
// Parameters (all plain objects; ids may be ObjectIds or strings):
//   entry             { _id?, section, subject, faculty, classroom, dayOfWeek, startTime, endTime }
//   section, subject, classroom   the documents the entry refers to
//   timeSlots         all TimeSlot documents
//   availabilityRecords           FacultyAvailability records of THIS entry's faculty
//   existingEntries   already-scheduled entries to compare against
//                     (should include every entry of the same section, and every entry of the
//                      same faculty / classroom on the same day)
//
// Returns an array of violations: [{ type, message, conflictingEntryId? }]. Empty = valid.
function validateEntry({
  entry,
  section,
  subject,
  classroom,
  timeSlots,
  availabilityRecords = [],
  existingEntries = [],
}) {
  const violations = [];
  const entryId = entry._id ? idOf(entry._id) : null;

  // Rule 7: must be an exact teaching slot.
  const isWorkingSlot = timeSlots.some(
    (s) =>
      isTeachingSlot(s) &&
      s.dayOfWeek === entry.dayOfWeek &&
      s.startTime === entry.startTime &&
      s.endTime === entry.endTime
  );
  if (!isWorkingSlot) {
    violations.push({
      type: 'NOT_WORKING_SLOT',
      message: `${entry.dayOfWeek} ${entry.startTime}-${entry.endTime} is not a defined teaching time slot`,
    });
  }

  // Rule 10: subject must be for this section.
  if (
    !sameText(subject.department, section.department) ||
    Number(subject.semester) !== Number(section.semester)
  ) {
    violations.push({
      type: 'SUBJECT_SECTION_MISMATCH',
      message: 'The subject does not belong to the section\'s department and semester',
    });
  }

  // Rule 9: faculty must be assigned to the subject.
  const assigned = (subject.faculty || []).map(idOf);
  if (!assigned.includes(idOf(entry.faculty))) {
    violations.push({
      type: 'FACULTY_NOT_ASSIGNED',
      message: 'This faculty member is not assigned to the subject',
    });
  }

  // Rules 4 + 5.
  violations.push(...checkRoomSuitability(subject, classroom, section));

  // Rule 6.
  if (!isFacultyAvailable(entry, availabilityRecords)) {
    violations.push({
      type: 'FACULTY_AVAILABILITY',
      message: 'The faculty member is not available at this time',
    });
  }

  // Rules 1, 2, 3 and 8: compare with the existing entries.
  let sameSubjectCount = 0;
  for (const other of existingEntries) {
    if (entryId && other._id && idOf(other._id) === entryId) continue; // ignore itself

    const sameSection = idOf(other.section) === idOf(entry.section);

    if (sameSection && idOf(other.subject) === idOf(entry.subject)) sameSubjectCount += 1;

    if (other.dayOfWeek !== entry.dayOfWeek) continue;
    if (!timesOverlap(other.startTime, other.endTime, entry.startTime, entry.endTime)) continue;

    const conflictingEntryId = other._id ? idOf(other._id) : undefined;
    if (sameSection) {
      violations.push({
        type: 'SECTION_CLASH',
        message: 'The section already has a class at this time',
        conflictingEntryId,
      });
    }
    if (idOf(other.faculty) === idOf(entry.faculty)) {
      violations.push({
        type: 'FACULTY_CLASH',
        message: 'The faculty member is already teaching another class at this time',
        conflictingEntryId,
      });
    }
    if (idOf(other.classroom) === idOf(entry.classroom)) {
      violations.push({
        type: 'CLASSROOM_CLASH',
        message: 'The classroom is already in use at this time',
        conflictingEntryId,
      });
    }
  }

  // Rule 8: do not schedule more periods than the subject needs.
  if (sameSubjectCount >= Number(subject.periodsPerWeek)) {
    violations.push({
      type: 'WEEKLY_LIMIT',
      message: `This section already has all ${subject.periodsPerWeek} weekly periods of this subject`,
    });
  }

  return violations;
}

// ---- whole-timetable audit --------------------------------------------------

// Checks an entire saved timetable. Used by GET /api/timetable/validate and by the tests.
// Returns:
//   violations - every hard-constraint problem found (each clash is reported once)
//   shortfalls - section/subject pairs that have fewer periods than periodsPerWeek
//   isValid    - true when there are no violations (shortfalls do not make it invalid)
//   isComplete - true when there are also no shortfalls
function auditTimetable({ entries, sections, subjects, classrooms, timeSlots, availability }) {
  const byId = (list) => new Map(list.map((x) => [idOf(x._id), x]));
  const sectionMap = byId(sections);
  const subjectMap = byId(subjects);
  const classroomMap = byId(classrooms);

  const availabilityByFaculty = new Map();
  for (const rec of availability) {
    const key = idOf(rec.faculty);
    if (!availabilityByFaculty.has(key)) availabilityByFaculty.set(key, []);
    availabilityByFaculty.get(key).push(rec);
  }

  const violations = [];
  entries.forEach((entry, i) => {
    const section = sectionMap.get(idOf(entry.section));
    const subject = subjectMap.get(idOf(entry.subject));
    const classroom = classroomMap.get(idOf(entry.classroom));
    if (!section || !subject || !classroom) {
      violations.push({
        entryId: idOf(entry._id),
        type: 'MISSING_REFERENCE',
        message: 'The entry points to a section, subject or classroom that no longer exists',
      });
      return;
    }
    // Compare only with EARLIER entries so that each clash is reported once.
    const found = validateEntry({
      entry,
      section,
      subject,
      classroom,
      timeSlots,
      availabilityRecords: availabilityByFaculty.get(idOf(entry.faculty)) || [],
      existingEntries: entries.slice(0, i),
    });
    found.forEach((v) => violations.push({ entryId: idOf(entry._id), ...v }));
  });

  const shortfalls = [];
  for (const section of sections) {
    for (const subject of subjectsForSection(section, subjects)) {
      const scheduled = entries.filter(
        (e) => idOf(e.section) === idOf(section._id) && idOf(e.subject) === idOf(subject._id)
      ).length;
      if (scheduled < subject.periodsPerWeek) {
        shortfalls.push({
          sectionId: section.sectionId,
          subjectCode: subject.subjectCode,
          required: subject.periodsPerWeek,
          scheduled,
        });
      }
    }
  }

  return {
    isValid: violations.length === 0,
    isComplete: violations.length === 0 && shortfalls.length === 0,
    violations,
    shortfalls,
  };
}

module.exports = {
  CLASH_TYPES,
  timeToMinutes,
  timesOverlap,
  idOf,
  sameText,
  isLabSubject,
  subjectsForSection,
  isTeachingSlot,
  checkRoomSuitability,
  isFacultyAvailable,
  validateEntry,
  auditTimetable,
};
