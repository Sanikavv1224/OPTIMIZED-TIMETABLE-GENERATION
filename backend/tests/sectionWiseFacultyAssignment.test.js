const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { EJSON } = require('bson');
const { generateTimetable, buildSessions } = require('../services/timetableGenerator');
const { idOf, isSameFaculty } = require('../services/constraintValidator');
require('../services/geneticAlgorithm');

const backupDir = path.join(__dirname, '../backups/backup-2026-10-31T07-58-27-423Z');
const sections = EJSON.parse(fs.readFileSync(path.join(backupDir, 'sections.json'), 'utf8'));
const subjects = EJSON.parse(fs.readFileSync(path.join(backupDir, 'subjects.json'), 'utf8'));
const classrooms = EJSON.parse(fs.readFileSync(path.join(backupDir, 'classrooms.json'), 'utf8'));
const timeslots = EJSON.parse(fs.readFileSync(path.join(backupDir, 'timeslots.json'), 'utf8'));
const faculties = EJSON.parse(fs.readFileSync(path.join(backupDir, 'faculties.json'), 'utf8'));

const sem5Sections = sections.filter((s) => Number(s.semester) === 5);
const sec5A = sem5Sections.find((s) => s.sectionId === 'CSE-5A');
const sec5B = sem5Sections.find((s) => s.sectionId === 'CSE-5B');
const sec5C = sem5Sections.find((s) => s.sectionId === 'CSE-5C');
const sec5D = sem5Sections.find((s) => s.sectionId === 'CSE-5D');

// Helper to build electiveGroups config with distinct faculty
function buildElectiveGroups() {
  const electiveGroups = {};
  let facIdx = 0;
  sem5Sections.forEach((sec) => {
    const sId = idOf(sec._id);
    const groups = [
      { group: 'Group 1', subjectCode: '24CS562', facultyId: idOf(faculties[facIdx++ % faculties.length]._id), studentCount: 20 },
      { group: 'Group 2', subjectCode: '24CS562', facultyId: idOf(faculties[facIdx++ % faculties.length]._id), studentCount: 20 },
      { group: 'Group 3', subjectCode: '24CS563', facultyId: idOf(faculties[facIdx++ % faculties.length]._id), studentCount: 20 },
    ];
    electiveGroups[sId] = groups;
    electiveGroups[sec.sectionId] = groups;
  });
  return electiveGroups;
}

test('Section-Wise Faculty: Different faculty teach the same subject in different sections (Greedy)', () => {
  const electiveGroups = buildElectiveGroups();

  // Pick distinct faculty for 24CS501 (FAFL Lecture)
  const fac5A_501 = idOf(faculties[0]._id);
  const fac5B_501 = idOf(faculties[1]._id);
  assert.notEqual(fac5A_501, fac5B_501, 'Test requires two distinct faculty members');

  // Build sectionFacultyMap where 5A has fac0 and 5B has fac1 for 24CS501
  const sectionFacultyMap = {
    [idOf(sec5A._id)]: {},
    [idOf(sec5B._id)]: {},
  };

  // Assign distinct faculty for each subject
  let fIdx = 2;
  const regularS5Subjects = subjects.filter(
    (s) => Number(s.semester) === 5 && !['24CS562', '24CS563'].includes(s.subjectCode)
  );

  regularS5Subjects.forEach((sub) => {
    const subId = idOf(sub._id);
    if (sub.subjectCode === '24CS501') {
      sectionFacultyMap[idOf(sec5A._id)][subId] = [fac5A_501];
      sectionFacultyMap[idOf(sec5B._id)][subId] = [fac5B_501];
    } else {
      sectionFacultyMap[idOf(sec5A._id)][subId] = [idOf(faculties[fIdx++ % faculties.length]._id)];
      sectionFacultyMap[idOf(sec5B._id)][subId] = [idOf(faculties[fIdx++ % faculties.length]._id)];
    }
  });

  const result = generateTimetable(
    {
      sections: [sec5A, sec5B],
      allSections: sections,
      allFaculty: faculties,
      subjects,
      classrooms,
      timeSlots: timeslots,
      availability: [],
      fixedEntries: [],
      electiveGroups,
      sectionFacultyMap,
    },
    { strategy: 'greedy' }
  );

  assert.equal(result.validation.isValid, true, 'Timetable must be valid');

  const sub501 = subjects.find((s) => s.subjectCode === '24CS501');
  assert.ok(sub501, '24CS501 must exist');

  const entries5A_501 = result.entries.filter(
    (e) => idOf(e.section) === idOf(sec5A._id) && idOf(e.subject) === idOf(sub501._id)
  );
  const entries5B_501 = result.entries.filter(
    (e) => idOf(e.section) === idOf(sec5B._id) && idOf(e.subject) === idOf(sub501._id)
  );

  assert.ok(entries5A_501.length > 0, 'CSE-5A must have scheduled 24CS501');
  assert.ok(entries5B_501.length > 0, 'CSE-5B must have scheduled 24CS501');

  // Verify CSE-5A uses ONLY fac5A_501
  assert.ok(
    entries5A_501.every((e) => idOf(e.faculty) === fac5A_501),
    `CSE-5A 24CS501 entries must all use faculty ${fac5A_501}`
  );

  // Verify CSE-5B uses ONLY fac5B_501
  assert.ok(
    entries5B_501.every((e) => idOf(e.faculty) === fac5B_501),
    `CSE-5B 24CS501 entries must all use faculty ${fac5B_501}`
  );
});

test('Section-Wise Faculty: Assignments for CSE-5A do not affect CSE-5B', () => {
  const electiveGroups = buildElectiveGroups();

  const facFor5A = idOf(faculties[3]._id);
  const facFor5B = idOf(faculties[4]._id);

  // Configure only 5A and 5B
  const sectionFacultyMap = {
    [idOf(sec5A._id)]: {},
    [idOf(sec5B._id)]: {},
  };

  let fIdx = 5;
  subjects
    .filter((s) => Number(s.semester) === 5 && !['24CS562', '24CS563'].includes(s.subjectCode))
    .forEach((sub) => {
      const subId = idOf(sub._id);
      if (sub.subjectCode === '24CS502') {
        sectionFacultyMap[idOf(sec5A._id)][subId] = [facFor5A];
        sectionFacultyMap[idOf(sec5B._id)][subId] = [facFor5B];
      } else {
        sectionFacultyMap[idOf(sec5A._id)][subId] = [idOf(faculties[fIdx++ % faculties.length]._id)];
        sectionFacultyMap[idOf(sec5B._id)][subId] = [idOf(faculties[fIdx++ % faculties.length]._id)];
      }
    });

  const sessions5A = buildSessions([sec5A], subjects, null, electiveGroups, sectionFacultyMap);
  const sessions5B = buildSessions([sec5B], subjects, null, electiveGroups, sectionFacultyMap);

  const session5A_502 = sessions5A.find((s) => s.type === 'regular' && s.subject.subjectCode === '24CS502');
  const session5B_502 = sessions5B.find((s) => s.type === 'regular' && s.subject.subjectCode === '24CS502');

  assert.deepEqual(session5A_502.facultyIds, [facFor5A], '5A session must have facFor5A');
  assert.deepEqual(session5B_502.facultyIds, [facFor5B], '5B session must have facFor5B');
});

test('Section-Wise Faculty: Selecting all four sections preserves independent assignments across all 4 sections', () => {
  const electiveGroups = buildElectiveGroups();

  // Assign distinct faculty across all 4 sections for 24CS503 (Computer Networks)
  const facA = idOf(faculties[0]._id);
  const facB = idOf(faculties[1]._id);
  const facC = idOf(faculties[2]._id);
  const facD = idOf(faculties[3]._id);

  const sectionFacultyMap = {
    [idOf(sec5A._id)]: {},
    [idOf(sec5B._id)]: {},
    [idOf(sec5C._id)]: {},
    [idOf(sec5D._id)]: {},
  };

  let fIdx = 4;
  subjects
    .filter((s) => Number(s.semester) === 5 && !['24CS562', '24CS563'].includes(s.subjectCode))
    .forEach((sub) => {
      const subId = idOf(sub._id);
      if (sub.subjectCode === '24CS503') {
        sectionFacultyMap[idOf(sec5A._id)][subId] = [facA];
        sectionFacultyMap[idOf(sec5B._id)][subId] = [facB];
        sectionFacultyMap[idOf(sec5C._id)][subId] = [facC];
        sectionFacultyMap[idOf(sec5D._id)][subId] = [facD];
      } else {
        sectionFacultyMap[idOf(sec5A._id)][subId] = [idOf(faculties[fIdx++ % faculties.length]._id)];
        sectionFacultyMap[idOf(sec5B._id)][subId] = [idOf(faculties[fIdx++ % faculties.length]._id)];
        sectionFacultyMap[idOf(sec5C._id)][subId] = [idOf(faculties[fIdx++ % faculties.length]._id)];
        sectionFacultyMap[idOf(sec5D._id)][subId] = [idOf(faculties[fIdx++ % faculties.length]._id)];
      }
    });

  const result = generateTimetable(
    {
      sections: sem5Sections,
      allSections: sections,
      allFaculty: faculties,
      subjects,
      classrooms,
      timeSlots: timeslots,
      availability: [],
      fixedEntries: [],
      electiveGroups,
      sectionFacultyMap,
    },
    { strategy: 'greedy' }
  );

  assert.equal(result.validation.isValid, true, 'Timetable must be valid');

  const sub503 = subjects.find((s) => s.subjectCode === '24CS503');
  assert.ok(sub503, '24CS503 must exist');

  const checkSectionFaculty = (sec, expectedFacId) => {
    const entries = result.entries.filter(
      (e) => idOf(e.section) === idOf(sec._id) && idOf(e.subject) === idOf(sub503._id)
    );
    assert.ok(entries.length > 0, `${sec.sectionId} must have scheduled 24CS503`);
    assert.ok(
      entries.every((e) => idOf(e.faculty) === expectedFacId),
      `${sec.sectionId} 24CS503 must strictly use faculty ${expectedFacId}`
    );
  };

  checkSectionFaculty(sec5A, facA);
  checkSectionFaculty(sec5B, facB);
  checkSectionFaculty(sec5C, facC);
  checkSectionFaculty(sec5D, facD);
});

test('Section-Wise Faculty: Global faculty clash prevention when same faculty is shared between sections', () => {
  const electiveGroups = buildElectiveGroups();

  // Assign the SAME faculty member to both 5A and 5B for 24CS501
  const sharedFaculty = idOf(faculties[5]._id);

  const sectionFacultyMap = {
    [idOf(sec5A._id)]: {},
    [idOf(sec5B._id)]: {},
  };

  let fIdx = 6;
  subjects
    .filter((s) => Number(s.semester) === 5 && !['24CS562', '24CS563'].includes(s.subjectCode))
    .forEach((sub) => {
      const subId = idOf(sub._id);
      if (sub.subjectCode === '24CS501') {
        sectionFacultyMap[idOf(sec5A._id)][subId] = [sharedFaculty];
        sectionFacultyMap[idOf(sec5B._id)][subId] = [sharedFaculty];
      } else {
        sectionFacultyMap[idOf(sec5A._id)][subId] = [idOf(faculties[fIdx++ % faculties.length]._id)];
        sectionFacultyMap[idOf(sec5B._id)][subId] = [idOf(faculties[fIdx++ % faculties.length]._id)];
      }
    });

  const result = generateTimetable(
    {
      sections: [sec5A, sec5B],
      allSections: sections,
      allFaculty: faculties,
      subjects,
      classrooms,
      timeSlots: timeslots,
      availability: [],
      fixedEntries: [],
      electiveGroups,
      sectionFacultyMap,
    },
    { strategy: 'greedy' }
  );

  assert.equal(result.validation.isValid, true, 'No violations permitted');

  // Verify that sharedFaculty is NEVER scheduled simultaneously in 5A and 5B
  const entriesShared = result.entries.filter((e) => idOf(e.faculty) === sharedFaculty);
  for (let i = 0; i < entriesShared.length; i++) {
    for (let j = i + 1; j < entriesShared.length; j++) {
      const e1 = entriesShared[i];
      const e2 = entriesShared[j];
      if (e1.dayOfWeek === e2.dayOfWeek) {
        assert.notEqual(
          e1.startTime,
          e2.startTime,
          `Shared faculty ${sharedFaculty} must never have simultaneous periods on ${e1.dayOfWeek} at ${e1.startTime}`
        );
      }
    }
  }
});

test('Section-Wise Faculty: Genetic Algorithm strictly respects section-specific faculty', () => {
  const electiveGroups = buildElectiveGroups();

  const fac5A = idOf(faculties[6]._id);
  const fac5B = idOf(faculties[7]._id);

  const sectionFacultyMap = {
    [idOf(sec5A._id)]: {},
    [idOf(sec5B._id)]: {},
  };

  let fIdx = 8;
  subjects
    .filter((s) => Number(s.semester) === 5 && !['24CS562', '24CS563'].includes(s.subjectCode))
    .forEach((sub) => {
      const subId = idOf(sub._id);
      if (sub.subjectCode === '24CS501') {
        sectionFacultyMap[idOf(sec5A._id)][subId] = [fac5A];
        sectionFacultyMap[idOf(sec5B._id)][subId] = [fac5B];
      } else {
        sectionFacultyMap[idOf(sec5A._id)][subId] = [idOf(faculties[fIdx++ % faculties.length]._id)];
        sectionFacultyMap[idOf(sec5B._id)][subId] = [idOf(faculties[fIdx++ % faculties.length]._id)];
      }
    });

  const gaResult = generateTimetable(
    {
      sections: [sec5A, sec5B],
      allSections: sections,
      allFaculty: faculties,
      subjects,
      classrooms,
      timeSlots: timeslots,
      availability: [],
      fixedEntries: [],
      electiveGroups,
      sectionFacultyMap,
    },
    { strategy: 'genetic' }
  );

  assert.equal(gaResult.validation.isValid, true, 'GA result must be valid');

  const sub501 = subjects.find((s) => s.subjectCode === '24CS501');
  assert.ok(sub501, '24CS501 must exist');

  const entries5A = gaResult.entries.filter(
    (e) => idOf(e.section) === idOf(sec5A._id) && idOf(e.subject) === idOf(sub501._id)
  );
  const entries5B = gaResult.entries.filter(
    (e) => idOf(e.section) === idOf(sec5B._id) && idOf(e.subject) === idOf(sub501._id)
  );

  if (entries5A.length > 0) {
    assert.ok(
      entries5A.every((e) => idOf(e.faculty) === fac5A),
      `GA CSE-5A 24CS501 entries must all use faculty ${fac5A}`
    );
  }

  if (entries5B.length > 0) {
    assert.ok(
      entries5B.every((e) => idOf(e.faculty) === fac5B),
      `GA CSE-5B 24CS501 entries must all use faculty ${fac5B}`
    );
  }
});
