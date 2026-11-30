const fs = require('fs');
const path = require('path');
const { EJSON } = require('bson');
const { buildSessions } = require('C:/Users/H P/OneDrive/Desktop/Optimized-timetable-Project/backend/services/timetableGenerator');

const backupDir = 'C:/Users/H P/OneDrive/Desktop/Optimized-timetable-Project/backend/backups/backup-2026-10-31T07-58-27-423Z';

const sections = EJSON.parse(fs.readFileSync(path.join(backupDir, 'sections.json'), 'utf8'));
const subjects = EJSON.parse(fs.readFileSync(path.join(backupDir, 'subjects.json'), 'utf8'));

// Test buildSessions with and without electiveGroups:
const sem5Sections = sections.filter(s => s.semester === 5);
const sem5Subjects = subjects.filter(s => s.semester === 5);

console.log('--- Checking buildSessions for Semester 5 ---');
const sessions = buildSessions(sem5Sections, subjects, null, null);
console.log('Total sessions built:', sessions.length);

const sessionCounts = {};
sessions.forEach(s => {
  const code = s.type === 'bundle' ? 'ELECTIVE_BUNDLE' : s.subject.subjectCode;
  sessionCounts[code] = (sessionCounts[code] || 0) + 1;
});
console.log('Session counts by subject code:', sessionCounts);

const totalPeriods = sessions.reduce((sum, s) => sum + (s.type === 'bundle' ? s.groups.length * s.size : s.size), 0);
console.log('Total periods represented in sessions:', totalPeriods);

