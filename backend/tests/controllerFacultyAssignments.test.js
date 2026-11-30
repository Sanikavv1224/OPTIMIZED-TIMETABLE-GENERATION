const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { EJSON } = require('bson');
const { idOf } = require('../services/constraintValidator');
const { generateTimetable } = require('../services/timetableGenerator');
require('../services/geneticAlgorithm');

const backupDir = path.join(__dirname, '../backups/backup-2026-11-02T10-50-41-217Z');
const sections = EJSON.parse(fs.readFileSync(path.join(backupDir, 'sections.json'), 'utf8'));
const subjects = EJSON.parse(fs.readFileSync(path.join(backupDir, 'subjects.json'), 'utf8'));
const classrooms = EJSON.parse(fs.readFileSync(path.join(backupDir, 'classrooms.json'), 'utf8'));
const timeSlots = EJSON.parse(fs.readFileSync(path.join(backupDir, 'timeslots.json'), 'utf8'));
const allFaculty = EJSON.parse(fs.readFileSync(path.join(backupDir, 'faculties.json'), 'utf8'));
const availability = EJSON.parse(fs.readFileSync(path.join(backupDir, 'facultyavailabilities.json'), 'utf8'));
const existing = EJSON.parse(fs.readFileSync(path.join(backupDir, 'timetables.json'), 'utf8'));

const sec5A = sections.find((s) => s.sectionId === 'CSE-5A');
const sId = idOf(sec5A._id);

test('Section-Wise Faculty: Payload keyed by section MongoDB _id normalizes correctly', () => {
  const s5RegularSubs = subjects.filter(
    (s) => Number(s.semester) === 5 && !['24CS562', '24CS563', '24NYP3', '24CS561', '24CS564', '24CS565'].includes(s.subjectCode)
  );

  const secPayload = {};
  let facIdx = 0;
  s5RegularSubs.forEach((sub) => {
    secPayload[idOf(sub._id)] = [idOf(allFaculty[facIdx++ % allFaculty.length]._id)];
  });

  const facultyAssignments = {
    [sId]: secPayload,
    [sec5A.sectionId]: secPayload,
  };

  const electiveGroups = {
    [sId]: [
      { group: 'Group 1', subjectCode: '24CS562', facultyId: idOf(allFaculty[12]._id), studentCount: 20 },
      { group: 'Group 2', subjectCode: '24CS562', facultyId: idOf(allFaculty[13]._id), studentCount: 20 },
      { group: 'Group 3', subjectCode: '24CS563', facultyId: idOf(allFaculty[14]._id), studentCount: 20 },
    ],
  };

  // Build sectionFacultyMap exactly as timetableController does
  const sectionFacultyMap = {};
  const isSectionWise = Object.keys(facultyAssignments).some((k) =>
    sections.some((s) => idOf(s._id) === k || String(s._id) === k || s.sectionId === k)
  );
  assert.equal(isSectionWise, true);

  for (const [sectionKey, secAssignments] of Object.entries(facultyAssignments)) {
    const section = sections.find((s) => idOf(s._id) === sectionKey || s.sectionId === sectionKey);
    assert.ok(section, `Section should be found for key ${sectionKey}`);
    const secId = idOf(section._id);
    const secCode = section.sectionId;

    const secMap = {};
    for (const [subjectKey, fIds] of Object.entries(secAssignments)) {
      const subject = subjects.find((s) => idOf(s._id) === subjectKey || s.subjectCode === subjectKey);
      assert.ok(subject, `Subject should be found for key ${subjectKey}`);
      secMap[idOf(subject._id)] = fIds;
      secMap[subject.subjectCode] = fIds;
    }
    sectionFacultyMap[secId] = secMap;
    if (secCode) sectionFacultyMap[secCode] = secMap;
  }

  // Generate with Greedy for CSE-5A
  const targetSections = [sec5A];
  const targetIds = new Set(targetSections.map((s) => idOf(s._id)));
  const fixedEntries = existing.filter((e) => !targetIds.has(idOf(e.section)));

  const result = generateTimetable(
    {
      sections: targetSections,
      allSections: sections,
      allFaculty,
      subjects,
      classrooms,
      timeSlots,
      availability,
      fixedEntries,
      electiveGroups,
      sectionFacultyMap,
    },
    { strategy: 'greedy' }
  );

  assert.equal(result.stats.sessionsRequested, 23);
  assert.equal(result.stats.sessionsScheduled, 23);
  assert.equal(result.stats.sessionsUnscheduled, 0);
  assert.equal(result.entries.length, 34);
  assert.equal(result.validation.isValid, true);
});

test('Section-Wise Faculty: Keying by sectionId code string ("CSE-5A") works identically', () => {
  const s5RegularSubs = subjects.filter(
    (s) => Number(s.semester) === 5 && !['24CS562', '24CS563', '24NYP3', '24CS561', '24CS564', '24CS565'].includes(s.subjectCode)
  );

  const secPayload = {};
  let facIdx = 3;
  s5RegularSubs.forEach((sub) => {
    secPayload[sub.subjectCode] = [idOf(allFaculty[facIdx++ % allFaculty.length]._id)];
  });

  const sectionFacultyMap = {
    'CSE-5A': secPayload,
    [sId]: secPayload,
  };

  const electiveGroups = {
    'CSE-5A': [
      { group: 'Group 1', subjectCode: '24CS562', facultyId: idOf(allFaculty[10]._id), studentCount: 20 },
      { group: 'Group 2', subjectCode: '24CS562', facultyId: idOf(allFaculty[11]._id), studentCount: 20 },
      { group: 'Group 3', subjectCode: '24CS563', facultyId: idOf(allFaculty[12]._id), studentCount: 20 },
    ],
  };

  const targetSections = [sec5A];
  const targetIds = new Set(targetSections.map((s) => idOf(s._id)));
  const fixedEntries = existing.filter((e) => !targetIds.has(idOf(e.section)));

  const result = generateTimetable(
    {
      sections: targetSections,
      allSections: sections,
      allFaculty,
      subjects,
      classrooms,
      timeSlots,
      availability,
      fixedEntries,
      electiveGroups,
      sectionFacultyMap,
    },
    { strategy: 'greedy' }
  );

  assert.equal(result.stats.sessionsScheduled, 23);
  assert.equal(result.entries.length, 34);
  assert.equal(result.validation.isValid, true);
});

