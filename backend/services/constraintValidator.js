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

// Works with ObjectId (BSON or Mongoose), string, populated documents ({_id: ...}), or custom objects.
// NEVER accesses ObjectId.prototype.id as it returns a 12-byte raw Buffer leading to UTF-8 decoding collisions.
const idOf = (x) => {
  if (x === null || x === undefined) return '';
  if (typeof x === 'object') {
    if (typeof x.toHexString === 'function') return x.toHexString();
    if (x._bsontype === 'ObjectID' || x.constructor?.name === 'ObjectId') return x.toString();
    if (x._id !== undefined && x._id !== null) return idOf(x._id);
    if (typeof x.id === 'string') return x.id;
  }
  return String(x);
};

// Canonical resource matching helpers
function isSameClassroom(a, b, classroomDoc, classroomsList) {
  if (!a || !b) return false;
  const aId = idOf(a);
  const bId = idOf(b);
  if (aId && bId && aId === bId) return true;

  const aRoom = typeof a === 'object' && a.roomId ? String(a.roomId) : null;
  const bRoom = typeof b === 'object' && b.roomId ? String(b.roomId) : null;
  if (aRoom && bRoom && aRoom === bRoom) return true;

  if (classroomDoc) {
    const docId = idOf(classroomDoc._id);
    const docRoomId = classroomDoc.roomId ? String(classroomDoc.roomId) : null;
    const aMatch = (docId && aId === docId) || (docRoomId && (aRoom === docRoomId || aId === docRoomId));
    const bMatch = (docId && bId === docId) || (docRoomId && (bRoom === docRoomId || bId === docRoomId));
    if (aMatch && bMatch) return true;
  }

  if (classroomsList && Array.isArray(classroomsList)) {
    const aDoc = classroomsList.find(
      (c) => idOf(c._id) === aId || String(c.roomId) === aId || (aRoom && String(c.roomId) === aRoom)
    );
    const bDoc = classroomsList.find(
      (c) => idOf(c._id) === bId || String(c.roomId) === bId || (bRoom && String(c.roomId) === bRoom)
    );
    if (aDoc && bDoc && idOf(aDoc._id) === idOf(bDoc._id)) return true;
  }

  if (aRoom && bId && aRoom === bId) return true;
  if (bRoom && aId && bRoom === aId) return true;

  return false;
}

function isSameFaculty(a, b, facultyList) {
  if (!a || !b) return false;
  const aId = idOf(a);
  const bId = idOf(b);
  if (aId && bId && aId === bId) return true;

  const aFac = typeof a === 'object' && a.facultyId ? String(a.facultyId) : null;
  const bFac = typeof b === 'object' && b.facultyId ? String(b.facultyId) : null;
  if (aFac && bFac && aFac === bFac) return true;

  if (facultyList && Array.isArray(facultyList)) {
    const aDoc = facultyList.find(
      (f) => idOf(f._id) === aId || String(f.facultyId) === aId || (aFac && String(f.facultyId) === aFac)
    );
    const bDoc = facultyList.find(
      (f) => idOf(f._id) === bId || String(f.facultyId) === bId || (bFac && String(f.facultyId) === bFac)
    );
    if (aDoc && bDoc && idOf(aDoc._id) === idOf(bDoc._id)) return true;
  }

  if (aFac && bId && aFac === bId) return true;
  if (bFac && aId && bFac === aId) return true;

  return false;
}

function isSameSection(a, b, sectionDoc, sectionsList) {
  if (!a || !b) return false;
  const aId = idOf(a);
  const bId = idOf(b);
  if (aId && bId && aId === bId) return true;

  const aSec = typeof a === 'object' && a.sectionId ? String(a.sectionId) : null;
  const bSec = typeof b === 'object' && b.sectionId ? String(b.sectionId) : null;
  if (aSec && bSec && aSec === bSec) return true;

  if (sectionDoc) {
    const docId = idOf(sectionDoc._id);
    const docSecId = sectionDoc.sectionId ? String(sectionDoc.sectionId) : null;
    const aMatch = (docId && aId === docId) || (docSecId && (aSec === docSecId || aId === docSecId));
    const bMatch = (docId && bId === docId) || (docSecId && (bSec === docSecId || bId === docSecId));
    if (aMatch && bMatch) return true;
  }

  if (sectionsList && Array.isArray(sectionsList)) {
    const aDoc = sectionsList.find(
      (s) => idOf(s._id) === aId || String(s.sectionId) === aId || (aSec && String(s.sectionId) === aSec)
    );
    const bDoc = sectionsList.find(
      (s) => idOf(s._id) === bId || String(s.sectionId) === bId || (bSec && String(s.sectionId) === bSec)
    );
    if (aDoc && bDoc && idOf(aDoc._id) === idOf(bDoc._id)) return true;
  }

  if (aSec && bId && aSec === bId) return true;
  if (bSec && aId && bSec === aId) return true;

  return false;
}

function isSameSubject(a, b, subjectDoc, subjectsList) {
  if (!a || !b) return false;
  const aId = idOf(a);
  const bId = idOf(b);
  if (aId && bId && aId === bId) return true;

  const aSub = typeof a === 'object' && a.subjectCode ? String(a.subjectCode) : null;
  const bSub = typeof b === 'object' && b.subjectCode ? String(b.subjectCode) : null;
  if (aSub && bSub && aSub === bSub) return true;

  if (subjectDoc) {
    const docId = idOf(subjectDoc._id);
    const docCode = subjectDoc.subjectCode ? String(subjectDoc.subjectCode) : null;
    const aMatch = (docId && aId === docId) || (docCode && (aSub === docCode || aId === docCode));
    const bMatch = (docId && bId === docId) || (docCode && (bSub === docCode || bId === docCode));
    if (aMatch && bMatch) return true;
  }

  if (subjectsList && Array.isArray(subjectsList)) {
    const aDoc = subjectsList.find(
      (s) => idOf(s._id) === aId || String(s.subjectCode) === aId || (aSub && String(s.subjectCode) === aSub)
    );
    const bDoc = subjectsList.find(
      (s) => idOf(s._id) === bId || String(s.subjectCode) === bId || (bSub && String(s.subjectCode) === bSub)
    );
    if (aDoc && bDoc && idOf(aDoc._id) === idOf(bDoc._id)) return true;
  }

  if (aSub && bId && aSub === bId) return true;
  if (bSub && aId && bSub === aId) return true;

  return false;
}

const sameText = (a, b) =>
  String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

const isLabSubject = (subject) =>
  subject.requiresLab !== undefined
    ? Boolean(subject.requiresLab)
    : subject.subjectType === 'laboratory' || subject.subjectType === 'practical';

// Subjects that a section must study: same department and semester.
const subjectsForSection = (section, subjects) =>
  subjects.filter(
    (s) => sameText(s.department, section.department) && Number(s.semester) === Number(section.semester)
  );

const isTeachingSlot = (slot) => (slot.slotType || 'teaching') === 'teaching';

// ---- individual rules -------------------------------------------------------

// Rules 4 and 5: is this room suitable for this subject + section?
// Returns a list of violations (empty list = suitable).
function checkRoomSuitability(subject, classroom, section, effectiveStudentCount) {
  const violations = [];
  const studentCount =
    effectiveStudentCount !== undefined && effectiveStudentCount !== null
      ? Number(effectiveStudentCount)
      : Number(section.studentCount);

  if (Number(classroom.capacity) < studentCount) {
    violations.push({
      type: 'CAPACITY',
      message: `Classroom capacity (${classroom.capacity}) is smaller than the student count (${studentCount})`,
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
  requireSubjectFaculty = true,
  classrooms = null,
  allFaculty = null,
  allSections = null,
  subjects = null,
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

  // Rule 9: faculty must be assigned to the subject (when subject-level faculty restriction is enforced).
  if (requireSubjectFaculty) {
    const assigned = (subject.faculty || []).map(idOf);
    const entryFacId = idOf(entry.faculty);
    const entryFacObj = typeof entry.faculty === 'object' && entry.faculty ? entry.faculty : null;
    const isAssigned =
      assigned.length === 0 ||
      assigned.includes(entryFacId) ||
      (entryFacObj?.facultyId && assigned.includes(String(entryFacObj.facultyId))) ||
      (allFaculty &&
        assigned.some((afId) => {
          const afDoc = allFaculty.find((f) => idOf(f._id) === afId || String(f.facultyId) === afId);
          return (
            afDoc &&
            (idOf(afDoc._id) === entryFacId ||
              String(afDoc.facultyId) === entryFacId ||
              (entryFacObj && idOf(afDoc._id) === idOf(entryFacObj._id)))
          );
        }));

    if (!isAssigned) {
      violations.push({
        type: 'FACULTY_NOT_ASSIGNED',
        message: 'This faculty member is not assigned to the subject',
      });
    }
  }

  // Rules 4 + 5.
  const effectiveCount =
    entry.studentCount !== undefined && entry.studentCount !== null
      ? entry.studentCount
      : entry.electiveGroup
      ? Math.ceil(Number(section.studentCount) / 3)
      : Number(section.studentCount);
  violations.push(...checkRoomSuitability(subject, classroom, section, effectiveCount));

  // Rule 6.
  if (!isFacultyAvailable(entry, availabilityRecords)) {
    violations.push({
      type: 'FACULTY_AVAILABILITY',
      message: 'The faculty member is not available at this time',
    });
  }

  // Rules 1, 2, 3 and 8: compare with the existing entries.
  let sameSubjectCount = 0;
  const entryGroup = entry.electiveGroup || null;

  for (const other of existingEntries) {
    if (entryId && other._id && idOf(other._id) === entryId) continue; // ignore itself

    const sameSection = isSameSection(other.section, entry.section, section, allSections);
    const otherGroup = other.electiveGroup || null;

    // Rule 8 weekly limit: counts periods for the same section + same subject + same elective group
    if (
      sameSection &&
      isSameSubject(other.subject, entry.subject, subject, subjects) &&
      entryGroup === otherGroup
    ) {
      sameSubjectCount += 1;
    }

    if (other.dayOfWeek !== entry.dayOfWeek) continue;
    if (!timesOverlap(other.startTime, other.endTime, entry.startTime, entry.endTime)) continue;

    const conflictingEntryId = other._id ? idOf(other._id) : undefined;

    // Rule 3: Section clash
    // - Regular whole-section classes (electiveGroup == null) conflict with ALL classes for this section at the same time.
    // - Elective group classes conflict with regular whole-section classes, and with any class of the SAME elective group.
    // - Distinct elective groups (e.g. Group 1 vs Group 2 or Group 3) of the same section run simultaneously.
    if (sameSection) {
      const hasClash = !entryGroup || !otherGroup || entryGroup === otherGroup;
      if (hasClash) {
        violations.push({
          type: 'SECTION_CLASH',
          message:
            entryGroup && otherGroup && entryGroup === otherGroup
              ? `The section already has a class for ${entryGroup} at this time`
              : 'The section already has a class at this time',
          conflictingEntryId,
        });
      }
    }

    // Rule 1: Faculty clash (global across all sections, semesters and elective groups)
    if (isSameFaculty(other.faculty, entry.faculty, allFaculty)) {
      violations.push({
        type: 'FACULTY_CLASH',
        message: 'The faculty member is already teaching another class at this time',
        conflictingEntryId,
      });
    }

    // Rule 2: Classroom clash (global across all sections, semesters and elective groups)
    if (isSameClassroom(other.classroom, entry.classroom, classroom, classrooms)) {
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
      message: entryGroup
        ? `This section already has all ${subject.periodsPerWeek} weekly periods of this subject for ${entryGroup}`
        : `This section already has all ${subject.periodsPerWeek} weekly periods of this subject`,
    });
  }

  return violations;
}

// ---- whole-timetable audit --------------------------------------------------

// Checks an entire saved timetable. Used by GET /api/timetable/validate, generate, and tests.
// Returns:
//   violations - every hard-constraint problem found (each clash is reported once)
//   shortfalls - section/subject pairs that have fewer periods than periodsPerWeek
//   isValid    - true when there are no violations (shortfalls do not make it invalid)
//   isComplete - true when there are also no shortfalls
function auditTimetable({
  entries,
  sections,
  targetSections = null,
  subjects,
  classrooms,
  timeSlots,
  availability,
  allFaculty = null,
  requireSubjectFaculty = true,
}) {
  const sectionMap = new Map();
  for (const s of sections) {
    if (s._id) sectionMap.set(idOf(s._id), s);
    if (s.sectionId) sectionMap.set(String(s.sectionId), s);
  }

  const subjectMap = new Map();
  for (const sub of subjects) {
    if (sub._id) subjectMap.set(idOf(sub._id), sub);
    if (sub.subjectCode) subjectMap.set(String(sub.subjectCode), sub);
  }

  const classroomMap = new Map();
  for (const r of classrooms) {
    if (r._id) classroomMap.set(idOf(r._id), r);
    if (r.roomId) classroomMap.set(String(r.roomId), r);
  }

  const availabilityByFaculty = new Map();
  for (const rec of availability) {
    const key = idOf(rec.faculty);
    if (!availabilityByFaculty.has(key)) availabilityByFaculty.set(key, []);
    availabilityByFaculty.get(key).push(rec);
  }

  const violations = [];
  entries.forEach((entry, i) => {
    const section =
      sectionMap.get(idOf(entry.section)) ||
      (entry.section && entry.section.sectionId && sectionMap.get(entry.section.sectionId));
    const subject =
      subjectMap.get(idOf(entry.subject)) ||
      (entry.subject && entry.subject.subjectCode && subjectMap.get(entry.subject.subjectCode));
    const classroom =
      classroomMap.get(idOf(entry.classroom)) ||
      (entry.classroom && entry.classroom.roomId && classroomMap.get(entry.classroom.roomId));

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
      requireSubjectFaculty,
      classrooms,
      allFaculty,
      allSections: sections,
      subjects,
    });
    found.forEach((v) => violations.push({ entryId: idOf(entry._id), ...v }));
  });

  const shortfalls = [];
  const sectionsToCheck = targetSections || sections;
  for (const section of sectionsToCheck) {
    for (const subject of subjectsForSection(section, subjects)) {
      const secEntries = entries.filter(
        (e) =>
          isSameSection(e.section, section._id, section, sections) &&
          isSameSubject(e.subject, subject._id, subject, subjects)
      );
      const groups = [...new Set(secEntries.map((e) => e.electiveGroup).filter(Boolean))];
      if (groups.length > 0) {
        for (const g of groups) {
          const scheduled = secEntries.filter((e) => e.electiveGroup === g).length;
          if (scheduled < subject.periodsPerWeek) {
            shortfalls.push({
              sectionId: section.sectionId,
              subjectCode: `${subject.subjectCode} (${g})`,
              required: subject.periodsPerWeek,
              scheduled,
            });
          }
        }
      } else {
        const scheduled = secEntries.length;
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
  isSameClassroom,
  isSameFaculty,
  isSameSection,
  isSameSubject,
};
