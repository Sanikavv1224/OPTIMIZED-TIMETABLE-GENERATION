const fs = require('fs');
const path = require('path');
const { EJSON } = require('bson');
const { generateTimetable, buildSessions } = require('../services/timetableGenerator');
const { idOf } = require('../services/constraintValidator');

const backupDir = path.join(__dirname, '../backups/backup-2026-10-31T07-58-27-423Z');

const sections = EJSON.parse(fs.readFileSync(path.join(backupDir, 'sections.json'), 'utf8'));
const subjects = EJSON.parse(fs.readFileSync(path.join(backupDir, 'subjects.json'), 'utf8'));
const classrooms = EJSON.parse(fs.readFileSync(path.join(backupDir, 'classrooms.json'), 'utf8'));
const timeslots = EJSON.parse(fs.readFileSync(path.join(backupDir, 'timeslots.json'), 'utf8'));
const faculties = EJSON.parse(fs.readFileSync(path.join(backupDir, 'faculties.json'), 'utf8'));
const timetables = EJSON.parse(fs.readFileSync(path.join(backupDir, 'timetables.json'), 'utf8'));

// Prepare faculty assignments as GeneratePage would
const sec5A = sections.find(s => s.sectionId === 'CSE-5A');
const sem5Sections = sections.filter(s => s.semester === 5);

// Check buildSessions for CSE-5A only
const sessions5A = buildSessions([sec5A], subjects, null, null);
console.log('CSE-5A sessions requested:', sessions5A.length);
const periods5A = sessions5A.reduce((sum, s) => sum + (s.type === 'bundle' ? s.groups.length * s.size : s.size), 0);
console.log('CSE-5A periods requested:', periods5A);

// Check buildSessions for all 4 sections
const sessionsAll = buildSessions(sem5Sections, subjects, null, null);
console.log('All 4 S5 sections sessions requested:', sessionsAll.length);
const periodsAll = sessionsAll.reduce((sum, s) => sum + (s.type === 'bundle' ? s.groups.length * s.size : s.size), 0);
console.log('All 4 S5 sections periods requested:', periodsAll);

// Now test generation with facultyAssignments for CSE-5A only:
const subClone = subjects.map(s => ({ ...s, faculty: s.faculty ? [...s.faculty] : [] }));
let fIdx = 0;
const facultyAssignments = {};
subClone.filter(s => s.semester === 5 && !['24CS562', '24CS563'].includes(s.subjectCode)).forEach(s => {
  const fId = idOf(faculties[fIdx % faculties.length]._id);
  facultyAssignments[idOf(s._id)] = [fId];
  s.faculty = [fId];
  fIdx++;
});

const electiveGroups = {};
sem5Sections.forEach(sec => {
  const sId = idOf(sec._id);
  const groups = [
    { group: 'Group 1', subjectCode: '24CS562', facultyId: idOf(faculties[fIdx++ % faculties.length]._id), studentCount: 20 },
    { group: 'Group 2', subjectCode: '24CS562', facultyId: idOf(faculties[fIdx++ % faculties.length]._id), studentCount: 20 },
    { group: 'Group 3', subjectCode: '24CS563', facultyId: idOf(faculties[fIdx++ % faculties.length]._id), studentCount: 20 },
  ];
  electiveGroups[sId] = groups;
  electiveGroups[sec.sectionId] = groups;
});

// Single section CSE-5A generation:
const otherEntries = timetables.filter(e => idOf(e.section) !== idOf(sec5A._id));
console.log('Existing entries total:', timetables.length, 'Fixed entries (excluding 5A):', otherEntries.length);

const res5A = generateTimetable({
  sections: [sec5A],
  allSections: sections,
  allFaculty: faculties,
  subjects: subClone,
  classrooms,
  timeSlots: timeslots,
  availability: [],
  fixedEntries: otherEntries,
  electiveGroups,
}, { strategy: 'greedy' });

console.log('CSE-5A greedy periods created:', res5A.entries.length);
console.log('CSE-5A greedy unscheduled:', res5A.unscheduled.length);
if (res5A.unscheduled.length > 0) {
  console.log('CSE-5A unscheduled details:', res5A.unscheduled);
}
console.log('CSE-5A validation isValid:', res5A.validation.isValid);
console.log('CSE-5A validation violations:', res5A.validation.violations);

