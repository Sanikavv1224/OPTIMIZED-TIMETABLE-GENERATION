const fs = require('fs');
const path = require('path');
const { EJSON } = require('bson');

const backupDir = 'C:/Users/H P/OneDrive/Desktop/Optimized-timetable-Project/backend/backups/backup-2026-10-31T07-58-27-423Z';

const sections = EJSON.parse(fs.readFileSync(path.join(backupDir, 'sections.json'), 'utf8'));
const subjects = EJSON.parse(fs.readFileSync(path.join(backupDir, 'subjects.json'), 'utf8'));
const classrooms = EJSON.parse(fs.readFileSync(path.join(backupDir, 'classrooms.json'), 'utf8'));
const timeslots = EJSON.parse(fs.readFileSync(path.join(backupDir, 'timeslots.json'), 'utf8'));
const faculties = EJSON.parse(fs.readFileSync(path.join(backupDir, 'faculties.json'), 'utf8'));
const timetables = EJSON.parse(fs.readFileSync(path.join(backupDir, 'timetables.json'), 'utf8'));

// Mock Mongoose models so timetableController can run without database connection
const Section = { find: () => ({ lean: () => Promise.resolve(sections) }) };
const Subject = { find: () => ({ lean: () => Promise.resolve(subjects) }) };
const Classroom = { find: () => ({ lean: () => Promise.resolve(classrooms) }) };
const TimeSlot = { find: () => ({ lean: () => Promise.resolve(timeslots) }) };
const FacultyAvailability = { find: () => ({ lean: () => Promise.resolve([]) }) };
const Timetable = { find: () => ({ lean: () => Promise.resolve(timetables) }) };
const Faculty = { find: () => ({ lean: () => Promise.resolve(faculties) }) };

// Test what happens when generate is called with different payloads:
// Scenario A: User clicks Generate on GeneratePage.jsx WITHOUT auto-assigning or selecting faculty for all subjects
// Scenario B: User clicks Generate WITH facultyAssignments from auto-assign
// Scenario C: User clicks Generate for only CSE-5A

const { generateTimetable } = require('C:/Users/H P/OneDrive/Desktop/Optimized-timetable-Project/backend/services/timetableGenerator');

console.log('--- SCENARIO 1: Generate called without facultyAssignments (subject.faculty is empty in DB) ---');
try {
  const res1 = generateTimetable({
    sections: sections.filter(s => s.semester === 5),
    allSections: sections,
    allFaculty: faculties,
    subjects, // in DB, faculty is []
    classrooms,
    timeSlots: timeslots,
    availability: [],
    fixedEntries: [],
  }, { strategy: 'greedy' });

  console.log('Scenario 1 periods created:', res1.entries.length);
  console.log('Scenario 1 unscheduled count:', res1.unscheduled.length);
  console.log('Scenario 1 unscheduled reasons:', [...new Set(res1.unscheduled.map(u => `${u.subjectCode}: ${u.reason}`))]);
} catch (e) {
  console.error('Scenario 1 error:', e.message);
}

console.log('\n--- SCENARIO 2: Generate called WITH facultyAssignments and electiveGroups from GeneratePage ---');
try {
  // Clone subjects
  const subClone = subjects.map(s => ({ ...s, faculty: s.faculty ? [...s.faculty] : [] }));
  // Auto-assign faculty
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

  // Apply electiveGroups to subClone as timetableController does
  for (const groups of Object.values(electiveGroups)) {
    for (const g of groups) {
      const sub = subClone.find(s => s.subjectCode === g.subjectCode);
      if (sub && g.facultyId) {
        if (!sub.faculty.includes(g.facultyId)) sub.faculty.push(g.facultyId);
      }
    }
  }

  const res2 = generateTimetable({
    sections: sections.filter(s => s.semester === 5),
    allSections: sections,
    allFaculty: faculties,
    subjects: subClone,
    classrooms,
    timeSlots: timeslots,
    availability: [],
    fixedEntries: [],
    electiveGroups,
  }, { strategy: 'greedy' });

  console.log('Scenario 2 periods created:', res2.entries.length);
  console.log('Scenario 2 unscheduled count:', res2.unscheduled.length);
  console.log('Scenario 2 unscheduled breakdown by subject:');
  const unBySub = {};
  res2.unscheduled.forEach(u => {
    unBySub[u.subjectCode] = (unBySub[u.subjectCode] || 0) + u.periodsInSession;
  });
  console.log(unBySub);
  console.log('Scenario 2 unscheduled reasons:');
  console.log([...new Set(res2.unscheduled.map(u => `${u.subjectCode}: ${u.reason}`))]);
} catch (e) {
  console.error('Scenario 2 error:', e);
}

