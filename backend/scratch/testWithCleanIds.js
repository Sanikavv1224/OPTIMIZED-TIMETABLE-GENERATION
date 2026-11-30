const fs = require('fs');
const path = require('path');
const { EJSON } = require('bson');

const backupDir = 'C:/Users/H P/OneDrive/Desktop/Optimized-timetable-Project/backend/backups/backup-2026-10-31T07-58-27-423Z';

const sections = EJSON.parse(fs.readFileSync(path.join(backupDir, 'sections.json'), 'utf8'));
const subjects = EJSON.parse(fs.readFileSync(path.join(backupDir, 'subjects.json'), 'utf8'));
const classrooms = EJSON.parse(fs.readFileSync(path.join(backupDir, 'classrooms.json'), 'utf8'));
const timeslots = EJSON.parse(fs.readFileSync(path.join(backupDir, 'timeslots.json'), 'utf8'));
const faculties = EJSON.parse(fs.readFileSync(path.join(backupDir, 'faculties.json'), 'utf8'));

// Convert all ObjectIds to hex strings in the dataset so there is no buffer ambiguity:
function stringifyIds(obj) {
  if (!obj) return obj;
  if (Array.isArray(obj)) return obj.map(stringifyIds);
  if (typeof obj === 'object') {
    if (obj._bsontype === 'ObjectID' || obj.constructor?.name === 'ObjectId') {
      return obj.toHexString ? obj.toHexString() : String(obj);
    }
    const res = {};
    for (const [k, v] of Object.entries(obj)) {
      res[k] = stringifyIds(v);
    }
    return res;
  }
  return obj;
}

const cleanSections = stringifyIds(sections);
const cleanSubjects = stringifyIds(subjects);
const cleanClassrooms = stringifyIds(classrooms);
const cleanTimeslots = stringifyIds(timeslots);
const cleanFaculties = stringifyIds(faculties);

// Assign faculty to 5th semester subjects
let facIdx = 0;
cleanSubjects.filter(s => s.semester === 5).forEach(sub => {
  const fac = cleanFaculties[facIdx % cleanFaculties.length];
  sub.faculty = [fac._id];
  facIdx++;
});

// S5 Electives
const electiveGroups = {};
cleanSections.filter(s => s.semester === 5).forEach(sec => {
  const groups = [
    { group: 'Group 1', subjectCode: '24CS562', facultyId: cleanFaculties[facIdx++ % cleanFaculties.length]._id, studentCount: 20 },
    { group: 'Group 2', subjectCode: '24CS562', facultyId: cleanFaculties[facIdx++ % cleanFaculties.length]._id, studentCount: 20 },
    { group: 'Group 3', subjectCode: '24CS563', facultyId: cleanFaculties[facIdx++ % cleanFaculties.length]._id, studentCount: 20 },
  ];
  electiveGroups[sec._id] = groups;
  electiveGroups[sec.sectionId] = groups;
});

// Let's test with monkey-patched idOf in constraintValidator
const validator = require('C:/Users/H P/OneDrive/Desktop/Optimized-timetable-Project/backend/services/constraintValidator');
const originalIdOf = validator.idOf;

// Temporary fix to see what generator outputs
const fixedIdOf = (x) => {
  if (x === null || x === undefined) return '';
  if (typeof x === 'object') {
    if (x._bsontype === 'ObjectID' || x.constructor?.name === 'ObjectId') {
      return x.toHexString ? x.toHexString() : String(x);
    }
    if (x._id !== undefined) return fixedIdOf(x._id);
  }
  return String(x);
};

// Check if generator works
const { generateTimetable } = require('C:/Users/H P/OneDrive/Desktop/Optimized-timetable-Project/backend/services/timetableGenerator');

const result = generateTimetable({
  sections: cleanSections.filter(s => s.semester === 5),
  allSections: cleanSections,
  allFaculty: cleanFaculties,
  subjects: cleanSubjects,
  classrooms: cleanClassrooms,
  timeSlots: cleanTimeslots,
  availability: [],
  fixedEntries: [],
  electiveGroups,
}, { strategy: 'greedy' });

console.log('--- Results with clean string IDs ---');
console.log('Scheduled periods:', result.entries.length);
console.log('Unscheduled sessions:', result.unscheduled.length);
if (result.unscheduled.length > 0) {
  console.log('Sample unscheduled:', result.unscheduled.slice(0, 5));
}

