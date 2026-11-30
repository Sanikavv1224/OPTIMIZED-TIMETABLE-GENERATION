const fs = require('fs');
const path = require('path');
const { EJSON } = require('bson');
const { idOf } = require('../services/constraintValidator');
const AppError = require('../utils/AppError');
const { generateTimetable } = require('../services/timetableGenerator');
require('../services/geneticAlgorithm');

const backupDir = path.join(__dirname, '../backups/backup-2026-11-02T10-50-41-217Z');
const allSections = EJSON.parse(fs.readFileSync(path.join(backupDir, 'sections.json'), 'utf8'));
const subjects = EJSON.parse(fs.readFileSync(path.join(backupDir, 'subjects.json'), 'utf8'));
const allFaculty = EJSON.parse(fs.readFileSync(path.join(backupDir, 'faculties.json'), 'utf8'));
const classrooms = EJSON.parse(fs.readFileSync(path.join(backupDir, 'classrooms.json'), 'utf8'));
const timeSlots = EJSON.parse(fs.readFileSync(path.join(backupDir, 'timeslots.json'), 'utf8'));
const availability = EJSON.parse(fs.readFileSync(path.join(backupDir, 'facultyavailabilities.json'), 'utf8'));
const existing = EJSON.parse(fs.readFileSync(path.join(backupDir, 'timetables.json'), 'utf8'));

console.log('Testing Genetic Algorithm with actual database data:');

const sec5A = allSections.find((s) => s.sectionId === 'CSE-5A');
const sId = idOf(sec5A._id);
const secKey = sec5A.sectionId;

const secSubs = subjects.filter((s) => Number(s.semester) === 5 && !['24CS562', '24CS563', '24NYP3', '24CS561', '24CS564', '24CS565'].includes(s.subjectCode));

const secPayload = {};
let fIdx = 0;
secSubs.forEach((sub) => {
  const subId = idOf(sub._id);
  const fac = allFaculty[fIdx++ % allFaculty.length];
  secPayload[subId] = [idOf(fac._id)];
});

const sectionFacultyPayload = {
  [sId]: secPayload,
  [secKey]: secPayload,
};

const electiveGroupsPayload = {
  [sId]: [
    { group: 'Group 1', subjectCode: '24CS562', facultyId: idOf(allFaculty[12]._id), studentCount: 20 },
    { group: 'Group 2', subjectCode: '24CS562', facultyId: idOf(allFaculty[13]._id), studentCount: 20 },
    { group: 'Group 3', subjectCode: '24CS563', facultyId: idOf(allFaculty[14]._id), studentCount: 20 },
  ],
  [secKey]: [
    { group: 'Group 1', subjectCode: '24CS562', facultyId: idOf(allFaculty[12]._id), studentCount: 20 },
    { group: 'Group 2', subjectCode: '24CS562', facultyId: idOf(allFaculty[13]._id), studentCount: 20 },
    { group: 'Group 3', subjectCode: '24CS563', facultyId: idOf(allFaculty[14]._id), studentCount: 20 },
  ],
};

const reqBody = {
  strategy: 'genetic',
  semester: 5,
  sectionIds: [sId],
  replaceExisting: true,
  dryRun: true,
  facultyAssignments: sectionFacultyPayload,
  electiveGroups: electiveGroupsPayload,
};

// CONTROLLER LOGIC:
const facultyAssignments = reqBody.facultyAssignments;

const resolveFacultyList = (providedIds, subCode, secCode = '') => {
  const resolved = [];
  for (const fRef of providedIds) {
    const facDoc = allFaculty.find(
      (f) => idOf(f._id) === fRef || String(f._id) === fRef || f.facultyId === fRef
    );
    if (facDoc) resolved.push(idOf(facDoc._id));
  }
  return resolved;
};

let sectionFacultyMap = {};
for (const [sectionKey, secAssignments] of Object.entries(facultyAssignments)) {
  const section = allSections.find(
    (s) => idOf(s._id) === sectionKey || String(s._id) === sectionKey || s.sectionId === sectionKey
  );
  const s_id = section ? idOf(section._id) : sectionKey;
  const secCode = section ? section.sectionId : sectionKey;

  const secMap = {};
  for (const [subjectKey, fIds] of Object.entries(secAssignments)) {
    const subject = subjects.find(
      (s) => idOf(s._id) === subjectKey || String(s._id) === subjectKey || s.subjectCode === subjectKey
    );
    const resolved = resolveFacultyList(fIds, subject.subjectCode, secCode);
    secMap[idOf(subject._id)] = resolved;
    secMap[subject.subjectCode] = resolved;
  }
  sectionFacultyMap[s_id] = secMap;
  if (secCode) sectionFacultyMap[secCode] = secMap;
}

const sections = [sec5A];
const targetIds = new Set(sections.map((s) => idOf(s._id)));
const fixedEntries = existing.filter((e) => !targetIds.has(idOf(e.section)));

const result = generateTimetable({
  sections,
  allSections,
  allFaculty,
  subjects,
  classrooms,
  timeSlots,
  availability,
  fixedEntries,
  electiveGroups: reqBody.electiveGroups,
  sectionFacultyMap,
}, { strategy: 'genetic' });

console.log('Result stats:', result.stats);
console.log('Periods created:', result.entries.length);
console.log('Validation isValid:', result.validation.isValid);
