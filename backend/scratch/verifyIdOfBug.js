const fs = require('fs');
const path = require('path');
const { EJSON } = require('bson');

const backupDir = 'C:/Users/H P/OneDrive/Desktop/Optimized-timetable-Project/backend/backups/backup-2026-10-31T07-58-27-423Z';

const sections = EJSON.parse(fs.readFileSync(path.join(backupDir, 'sections.json'), 'utf8'));
const subjects = EJSON.parse(fs.readFileSync(path.join(backupDir, 'subjects.json'), 'utf8'));
const classrooms = EJSON.parse(fs.readFileSync(path.join(backupDir, 'classrooms.json'), 'utf8'));
const timeslots = EJSON.parse(fs.readFileSync(path.join(backupDir, 'timeslots.json'), 'utf8'));
const faculties = EJSON.parse(fs.readFileSync(path.join(backupDir, 'faculties.json'), 'utf8'));

// Clone subjects
const subClone = subjects.map(s => ({ ...s, faculty: s.faculty ? [...s.faculty] : [] }));
let fIdx = 0;
const facultyAssignments = {};
subClone.filter(s => s.semester === 5 && !['24CS562', '24CS563'].includes(s.subjectCode)).forEach(s => {
  const fId = String(faculties[fIdx % faculties.length]._id);
  facultyAssignments[String(s._id)] = [fId];
  s.faculty = [fId];
  fIdx++;
});

const electiveGroups = {};
sections.filter(s => s.semester === 5).forEach(sec => {
  const sId = String(sec._id);
  const groups = [
    { group: 'Group 1', subjectCode: '24CS562', facultyId: String(faculties[fIdx++ % faculties.length]._id), studentCount: 20 },
    { group: 'Group 2', subjectCode: '24CS562', facultyId: String(faculties[fIdx++ % faculties.length]._id), studentCount: 20 },
    { group: 'Group 3', subjectCode: '24CS563', facultyId: String(faculties[fIdx++ % faculties.length]._id), studentCount: 20 },
  ];
  electiveGroups[sId] = groups;
  electiveGroups[sec.sectionId] = groups;
});

for (const groups of Object.values(electiveGroups)) {
  for (const g of groups) {
    const sub = subClone.find(s => s.subjectCode === g.subjectCode);
    if (sub && g.facultyId) {
      if (!sub.faculty.includes(g.facultyId)) sub.faculty.push(g.facultyId);
    }
  }
}

// Monkey-patch idOf in constraintValidator:
const validator = require('C:/Users/H P/OneDrive/Desktop/Optimized-timetable-Project/backend/services/constraintValidator');
// Inspect how idOf behaves currently vs properly:
console.log('Testing ObjectId idOf behavior:');
const testId1 = sections[0]._id;
const testId2 = sections[1]._id;
console.log('testId1 (CSE-5A):', testId1);
console.log('testId2 (CSE-5B):', testId2);
console.log('Current validator.idOf(testId1):', JSON.stringify(validator.idOf(testId1)));
console.log('Current validator.idOf(testId2):', JSON.stringify(validator.idOf(testId2)));
console.log('Are they equal in current validator?:', validator.idOf(testId1) === validator.idOf(testId2));

