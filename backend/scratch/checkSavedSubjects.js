const fs = require('fs');
const path = require('path');
const { EJSON } = require('bson');

const backupDir = 'C:/Users/H P/OneDrive/Desktop/Optimized-timetable-Project/backend/backups/backup-2026-10-31T07-58-27-423Z';

const subjects = EJSON.parse(fs.readFileSync(path.join(backupDir, 'subjects.json'), 'utf8'));
const sections = EJSON.parse(fs.readFileSync(path.join(backupDir, 'sections.json'), 'utf8'));
const timetables = EJSON.parse(fs.readFileSync(path.join(backupDir, 'timetables.json'), 'utf8'));

const subMap = new Map(subjects.map(s => [String(s._id), s]));
const secMap = new Map(sections.map(s => [String(s._id), s]));

console.log('--- Subjects scheduled per section in saved timetables ---');
sections.forEach(sec => {
  const secEntries = timetables.filter(t => String(t.section) === String(sec._id));
  const counts = {};
  secEntries.forEach(e => {
    const sub = subMap.get(String(e.subject));
    const code = sub ? sub.subjectCode : String(e.subject);
    counts[code] = (counts[code] || 0) + 1;
  });
  console.log(`${sec.sectionId} (total: ${secEntries.length}):`, counts);
});

