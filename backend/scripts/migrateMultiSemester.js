// Idempotent migration script to add confirmed CSE 3rd and 7th semester sections and subjects.
// Strict safety guarantees:
// 1. Checks existing records by business identifier (sectionId, subjectCode)
// 2. Never modifies or deletes existing Semester 5 records
// 3. Persists all newly inserted ObjectIds for safe rollback
// 4. Supports --dry-run (default) and --apply flags

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const path = require('path');
const dns = require('dns');
try {
  dns.setServers(['8.8.8.8', '1.1.1.1']);
} catch (e) {}

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Section = require('../models/Section');
const Subject = require('../models/Subject');

const isApply = process.argv.includes('--apply');

// 1. Confirmed Sections
const SECTIONS_TO_ADD = [
  // Semester 3: 7 sections, 60 students each
  { sectionId: 'CSE-3A', department: 'CSE', academicYear: '2026-2027', semester: 3, sectionName: 'A', studentCount: 60 },
  { sectionId: 'CSE-3B', department: 'CSE', academicYear: '2026-2027', semester: 3, sectionName: 'B', studentCount: 60 },
  { sectionId: 'CSE-3C', department: 'CSE', academicYear: '2026-2027', semester: 3, sectionName: 'C', studentCount: 60 },
  { sectionId: 'CSE-3D', department: 'CSE', academicYear: '2026-2027', semester: 3, sectionName: 'D', studentCount: 60 },
  { sectionId: 'CSE-3E', department: 'CSE', academicYear: '2026-2027', semester: 3, sectionName: 'E', studentCount: 60 },
  { sectionId: 'CSE-3F', department: 'CSE', academicYear: '2026-2027', semester: 3, sectionName: 'F', studentCount: 60 },
  { sectionId: 'CSE-3G', department: 'CSE', academicYear: '2026-2027', semester: 3, sectionName: 'G', studentCount: 60 },

  // Semester 7: 3 sections, 60 students each
  { sectionId: 'CSE-7A', department: 'CSE', academicYear: '2026-2027', semester: 7, sectionName: 'A', studentCount: 60 },
  { sectionId: 'CSE-7B', department: 'CSE', academicYear: '2026-2027', semester: 7, sectionName: 'B', studentCount: 60 },
  { sectionId: 'CSE-7C', department: 'CSE', academicYear: '2026-2027', semester: 7, sectionName: 'C', studentCount: 60 },
];

// 2. Confirmed Subjects
const SUBJECTS_TO_ADD = [
  // --- Semester 3 Core Subjects ---
  {
    subjectCode: '25MACS301',
    courseCode: '25MACS301',
    subjectName: 'Mathematics-III for Computer Science Engineering',
    department: 'CSE',
    semester: 3,
    subjectType: 'theory',
    periodsPerWeek: 3,
    periodsPerSession: 1,
    requiresLab: false,
    faculty: [],
  },
  {
    subjectCode: '25CS302',
    courseCode: '25CS302',
    subjectName: 'Digital Design and Computer Organization',
    department: 'CSE',
    semester: 3,
    subjectType: 'theory',
    periodsPerWeek: 5,
    periodsPerSession: 1,
    requiresLab: false,
    faculty: [],
  },
  {
    subjectCode: '25CS303',
    courseCode: '25CS303',
    subjectName: 'Data Structures and its Applications',
    department: 'CSE',
    semester: 3,
    subjectType: 'theory',
    periodsPerWeek: 3,
    periodsPerSession: 1,
    requiresLab: false,
    faculty: [],
  },
  {
    subjectCode: '25CS304',
    courseCode: '25CS304',
    subjectName: 'Object Oriented Programming with Java',
    department: 'CSE',
    semester: 3,
    subjectType: 'theory',
    periodsPerWeek: 5,
    periodsPerSession: 1,
    requiresLab: false,
    faculty: [],
  },
  {
    subjectCode: '25CS305',
    courseCode: '25CS305',
    subjectName: 'Data Structures Laboratory',
    department: 'CSE',
    semester: 3,
    subjectType: 'laboratory',
    periodsPerWeek: 2,
    periodsPerSession: 2,
    requiresLab: true,
    faculty: [],
  },
  {
    subjectCode: '25CS306',
    courseCode: '25CS306',
    subjectName: 'Unix and Shell Programming Laboratory',
    department: 'CSE',
    semester: 3,
    subjectType: 'laboratory',
    periodsPerWeek: 2,
    periodsPerSession: 2,
    requiresLab: true,
    faculty: [],
  },
  {
    subjectCode: '25PT1',
    courseCode: '25PT1',
    subjectName: 'Placement Training I',
    department: 'CSE',
    semester: 3,
    subjectType: 'theory',
    periodsPerWeek: 1,
    periodsPerSession: 1,
    requiresLab: false,
    faculty: [],
  },

  // --- Semester 7 Core Subjects ---
  {
    subjectCode: '23CS701',
    courseCode: '23CS701',
    subjectName: 'System Software and Compiler Design',
    department: 'CSE',
    semester: 7,
    subjectType: 'theory',
    periodsPerWeek: 3,
    periodsPerSession: 1,
    requiresLab: false,
    faculty: [],
  },
  {
    subjectCode: '23CS702',
    courseCode: '23CS702',
    subjectName: 'Network Security and Cyber Law',
    department: 'CSE',
    semester: 7,
    subjectType: 'theory',
    periodsPerWeek: 3,
    periodsPerSession: 1,
    requiresLab: false,
    faculty: [],
  },
  {
    subjectCode: '23CS703',
    courseCode: '23CS703',
    subjectName: 'Main Project Phase-II',
    department: 'CSE',
    semester: 7,
    subjectType: 'practical',
    periodsPerWeek: 4,
    periodsPerSession: 2,
    requiresLab: false, // Normal classroom only, no lab required
    faculty: [],
  },

  // --- Semester 7 Professional Elective IV (PE-IV, 3 periods/wk, Theory) ---
  {
    subjectCode: '23CS751',
    courseCode: '23CS751',
    subjectName: 'Pattern Recognition',
    department: 'CSE',
    semester: 7,
    subjectType: 'theory',
    periodsPerWeek: 3,
    periodsPerSession: 1,
    requiresLab: false,
    faculty: [],
  },
  {
    subjectCode: '23CS752',
    courseCode: '23CS752',
    subjectName: 'Big Data Analytics',
    department: 'CSE',
    semester: 7,
    subjectType: 'theory',
    periodsPerWeek: 3,
    periodsPerSession: 1,
    requiresLab: false,
    faculty: [],
  },
  {
    subjectCode: '23CS753',
    courseCode: '23CS753',
    subjectName: 'Cloud Computing',
    department: 'CSE',
    semester: 7,
    subjectType: 'theory',
    periodsPerWeek: 3,
    periodsPerSession: 1,
    requiresLab: false,
    faculty: [],
  },
  {
    subjectCode: '23CS754',
    courseCode: '23CS754',
    subjectName: 'Green Computing',
    department: 'CSE',
    semester: 7,
    subjectType: 'theory',
    periodsPerWeek: 3,
    periodsPerSession: 1,
    requiresLab: false,
    faculty: [],
  },
  {
    subjectCode: '23CS755',
    courseCode: '23CS755',
    subjectName: 'Natural Language Processing',
    department: 'CSE',
    semester: 7,
    subjectType: 'theory',
    periodsPerWeek: 3,
    periodsPerSession: 1,
    requiresLab: false,
    faculty: [],
  },
  {
    subjectCode: '23CS756',
    courseCode: '23CS756',
    subjectName: 'Cyber Security',
    department: 'CSE',
    semester: 7,
    subjectType: 'theory',
    periodsPerWeek: 3,
    periodsPerSession: 1,
    requiresLab: false,
    faculty: [],
  },

  // --- Semester 7 Open Elective II (OE-II, 3 periods/wk, Theory) ---
  {
    subjectCode: '23OECS71',
    courseCode: '23OECS71',
    subjectName: 'Introduction to Data Science',
    department: 'CSE',
    semester: 7,
    subjectType: 'theory',
    periodsPerWeek: 3,
    periodsPerSession: 1,
    requiresLab: false,
    faculty: [],
  },
  {
    subjectCode: '23OECS72',
    courseCode: '23OECS72',
    subjectName: 'IoT and its Applications',
    department: 'CSE',
    semester: 7,
    subjectType: 'theory',
    periodsPerWeek: 3,
    periodsPerSession: 1,
    requiresLab: false,
    faculty: [],
  },
  {
    subjectCode: '23OECS73',
    courseCode: '23OECS73',
    subjectName: 'Introduction to Big Data',
    department: 'CSE',
    semester: 7,
    subjectType: 'theory',
    periodsPerWeek: 3,
    periodsPerSession: 1,
    requiresLab: false,
    faculty: [],
  },
];

async function runMigration() {
  await connectDB();

  console.log('\n======================================================');
  console.log(` Multi-Semester Migration [Mode: ${isApply ? 'APPLY (LIVE)' : 'DRY RUN'}]`);
  console.log('======================================================\n');

  // Check Sections
  const existingSections = await Section.find().lean();
  const existingSectionIds = new Set(existingSections.map((s) => s.sectionId));
  console.log(`Existing sections in MongoDB (${existingSections.length}):`, [...existingSectionIds].sort());

  const newSections = SECTIONS_TO_ADD.filter((s) => !existingSectionIds.has(s.sectionId));
  console.log(`\nNew sections to add: ${newSections.length}`);
  newSections.forEach((s) => console.log(`  + ${s.sectionId} (Sem ${s.semester}, ${s.studentCount} students)`));

  // Check Subjects
  const existingSubjects = await Subject.find().lean();
  const existingSubjectCodes = new Set(existingSubjects.map((s) => s.subjectCode));
  console.log(`\nExisting subjects in MongoDB (${existingSubjects.length}):`, [...existingSubjectCodes].sort());

  const newSubjects = SUBJECTS_TO_ADD.filter((s) => !existingSubjectCodes.has(s.subjectCode));
  console.log(`\nNew subjects to add: ${newSubjects.length}`);
  newSubjects.forEach((s) => console.log(`  + ${s.subjectCode}: ${s.subjectName} (Sem ${s.semester}, ${s.periodsPerWeek} p/wk)`));

  if (!isApply) {
    console.log('\n[DRY RUN] No records were modified. Pass --apply to execute.');
    return;
  }

  // Pre-assign ObjectIds for crash-resilient rollback tracking
  const insertedLog = {
    timestamp: new Date().toISOString(),
    sections: [],
    subjects: [],
  };

  const sectionsToInsert = newSections.map((s) => {
    const _id = new mongoose.Types.ObjectId();
    insertedLog.sections.push({ _id: String(_id), sectionId: s.sectionId });
    return { ...s, _id };
  });

  const subjectsToInsert = newSubjects.map((s) => {
    const _id = new mongoose.Types.ObjectId();
    insertedLog.subjects.push({ _id: String(_id), subjectCode: s.subjectCode });
    return { ...s, _id };
  });

  const trackingPath = path.join(__dirname, '..', 'backups', 'inserted-multi-semester-ids.json');
  fs.writeFileSync(trackingPath, JSON.stringify(insertedLog, null, 2), 'utf8');
  console.log(`\nPre-persisted insertion tracking to: ${trackingPath}`);

  if (sectionsToInsert.length > 0) {
    await Section.insertMany(sectionsToInsert);
    console.log(`✔ Successfully inserted ${sectionsToInsert.length} sections.`);
  }

  if (subjectsToInsert.length > 0) {
    await Subject.insertMany(subjectsToInsert);
    console.log(`✔ Successfully inserted ${subjectsToInsert.length} subjects.`);
  }

  const finalSections = await Section.countDocuments();
  const finalSubjects = await Subject.countDocuments();
  console.log('\n======================================================');
  console.log(` Migration applied successfully!`);
  console.log(` Total Sections in DB: ${finalSections} (was ${existingSections.length})`);
  console.log(` Total Subjects in DB: ${finalSubjects} (was ${existingSubjects.length})`);
  console.log('======================================================\n');
}

if (require.main === module) {
  runMigration()
    .catch((err) => {
      console.error('Migration error:', err);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}

module.exports = { runMigration, SECTIONS_TO_ADD, SUBJECTS_TO_ADD };

