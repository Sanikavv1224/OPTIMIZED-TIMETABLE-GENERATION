const test = require('node:test');
const assert = require('node:assert/strict');
const { generateTimetable } = require('../services/timetableGenerator');
const { auditTimetable } = require('../services/constraintValidator');

test('Multi-Semester: 3rd semester section schedules all confirmed subjects without clashes', () => {
  const sections = [
    { _id: 'sec-3a', sectionId: 'CSE-3A', department: 'CSE', semester: 3, studentCount: 60 },
  ];
  const faculty = [
    { _id: 'f1', facultyId: 'MCE01', name: 'Dr. Faculty A' },
    { _id: 'f2', facultyId: 'MCE02', name: 'Dr. Faculty B' },
    { _id: 'f3', facultyId: 'MCE03', name: 'Dr. Faculty C' },
  ];
  const subjects = [
    { _id: 'sub-301', subjectCode: '25MACS301', subjectName: 'Math-III', department: 'CSE', semester: 3, periodsPerWeek: 3, periodsPerSession: 1, requiresLab: false, faculty: ['f1'] },
    { _id: 'sub-302', subjectCode: '25CS302', subjectName: 'DDCO', department: 'CSE', semester: 3, periodsPerWeek: 5, periodsPerSession: 1, requiresLab: false, faculty: ['f2'] },
    { _id: 'sub-303', subjectCode: '25CS303', subjectName: 'DSA', department: 'CSE', semester: 3, periodsPerWeek: 3, periodsPerSession: 1, requiresLab: false, faculty: ['f3'] },
    { _id: 'sub-304', subjectCode: '25CS304', subjectName: 'OOP Java', department: 'CSE', semester: 3, periodsPerWeek: 5, periodsPerSession: 1, requiresLab: false, faculty: ['f1'] },
    { _id: 'sub-305', subjectCode: '25CS305', subjectName: 'DS Lab', department: 'CSE', semester: 3, periodsPerWeek: 2, periodsPerSession: 2, requiresLab: true, faculty: ['f2'] },
    { _id: 'sub-306', subjectCode: '25CS306', subjectName: 'Unix Lab', department: 'CSE', semester: 3, periodsPerWeek: 2, periodsPerSession: 2, requiresLab: true, faculty: ['f3'] },
    { _id: 'sub-pt1', subjectCode: '25PT1', subjectName: 'Placement Training I', department: 'CSE', semester: 3, periodsPerWeek: 1, periodsPerSession: 1, requiresLab: false, faculty: ['f1'] },
  ];
  const classrooms = [
    { _id: 'r1', roomId: 'CRB1', roomType: 'classroom', capacity: 70 },
    { _id: 'l1', roomId: 'CSLAB2', roomType: 'laboratory', capacity: 70 },
  ];
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
  const timeSlots = [];
  days.forEach((day) => {
    ['08:30-09:30', '09:30-10:30', '11:00-12:00', '12:00-13:00', '14:00-15:00', '15:00-16:00', '16:00-17:00'].forEach((range, i) => {
      const [startTime, endTime] = range.split('-');
      timeSlots.push({ _id: `slot-${day}-${i}`, dayOfWeek: day, startTime, endTime, slotType: 'teaching' });
    });
  });

  const result = generateTimetable({
    sections,
    allSections: sections,
    subjects,
    classrooms,
    timeSlots,
    availability: [],
    fixedEntries: [],
  }, { strategy: 'greedy' });

  // 3 + 5 + 3 + 5 + 2 + 2 + 1 = 21 periods
  assert.equal(result.stats.periodsCreated, 21);
  assert.equal(result.unscheduled.length, 0);

  const audit = auditTimetable({
    entries: result.entries,
    sections,
    subjects,
    classrooms,
    timeSlots,
    availability: [],
  });
  assert.equal(audit.isValid, true);
  assert.equal(audit.violations.length, 0);
  assert.equal(audit.shortfalls.length, 0);
});

test('Multi-Semester: 7th semester independent section electives with sectionSubjectsMap', () => {
  const sections = [
    { _id: 'sec-7a', sectionId: 'CSE-7A', department: 'CSE', semester: 7, studentCount: 60 },
    { _id: 'sec-7b', sectionId: 'CSE-7B', department: 'CSE', semester: 7, studentCount: 60 },
    { _id: 'sec-7c', sectionId: 'CSE-7C', department: 'CSE', semester: 7, studentCount: 60 },
  ];
  const faculty = [
    { _id: 'f1', facultyId: 'MCE01', name: 'Dr. Faculty A' },
    { _id: 'f2', facultyId: 'MCE02', name: 'Dr. Faculty B' },
    { _id: 'f3', facultyId: 'MCE03', name: 'Dr. Faculty C' },
    { _id: 'f4', facultyId: 'MCE04', name: 'Dr. Faculty D' },
  ];
  const core701 = { _id: 'sub-701', subjectCode: '23CS701', subjectName: 'SSCD', department: 'CSE', semester: 7, periodsPerWeek: 3, periodsPerSession: 1, requiresLab: false, faculty: ['f1'] };
  const core702 = { _id: 'sub-702', subjectCode: '23CS702', subjectName: 'NSCL', department: 'CSE', semester: 7, periodsPerWeek: 3, periodsPerSession: 1, requiresLab: false, faculty: ['f2'] };
  const core703 = { _id: 'sub-703', subjectCode: '23CS703', subjectName: 'Project-II', department: 'CSE', semester: 7, periodsPerWeek: 4, periodsPerSession: 2, requiresLab: false, faculty: ['f3'] };
  
  // PE-IV options
  const pe751 = { _id: 'sub-751', subjectCode: '23CS751', subjectName: 'Pattern Rec', department: 'CSE', semester: 7, periodsPerWeek: 3, periodsPerSession: 1, requiresLab: false, faculty: ['f4'] };
  const pe752 = { _id: 'sub-752', subjectCode: '23CS752', subjectName: 'Big Data', department: 'CSE', semester: 7, periodsPerWeek: 3, periodsPerSession: 1, requiresLab: false, faculty: ['f1'] };
  const pe753 = { _id: 'sub-753', subjectCode: '23CS753', subjectName: 'Cloud Comp', department: 'CSE', semester: 7, periodsPerWeek: 3, periodsPerSession: 1, requiresLab: false, faculty: ['f2'] };

  // OE-II options
  const oe71 = { _id: 'sub-oe71', subjectCode: '23OECS71', subjectName: 'Data Science', department: 'CSE', semester: 7, periodsPerWeek: 3, periodsPerSession: 1, requiresLab: false, faculty: ['f3'] };
  const oe72 = { _id: 'sub-oe72', subjectCode: '23OECS72', subjectName: 'IoT', department: 'CSE', semester: 7, periodsPerWeek: 3, periodsPerSession: 1, requiresLab: false, faculty: ['f4'] };
  const oe73 = { _id: 'sub-oe73', subjectCode: '23OECS73', subjectName: 'Big Data Intro', department: 'CSE', semester: 7, periodsPerWeek: 3, periodsPerSession: 1, requiresLab: false, faculty: ['f1'] };

  const allSubjects = [core701, core702, core703, pe751, pe752, pe753, oe71, oe72, oe73];

  const sectionSubjectsMap = {
    'sec-7a': [core701, core702, core703, pe751, oe71], // 10 core + 3 + 3 = 16 periods
    'sec-7b': [core701, core702, core703, pe752, oe72], // 10 core + 3 + 3 = 16 periods
    'sec-7c': [core701, core702, core703, pe753, oe73], // 10 core + 3 + 3 = 16 periods
  };

  const classrooms = [
    { _id: 'r1', roomId: 'CRB1', roomType: 'classroom', capacity: 70 },
    { _id: 'r2', roomId: 'CRB2', roomType: 'classroom', capacity: 70 },
    { _id: 'r3', roomId: 'CS305', roomType: 'classroom', capacity: 70 },
  ];

  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
  const timeSlots = [];
  days.forEach((day) => {
    ['08:30-09:30', '09:30-10:30', '11:00-12:00', '12:00-13:00', '14:00-15:00', '15:00-16:00', '16:00-17:00'].forEach((range, i) => {
      const [startTime, endTime] = range.split('-');
      timeSlots.push({ _id: `slot-${day}-${i}`, dayOfWeek: day, startTime, endTime, slotType: 'teaching' });
    });
  });

  const result = generateTimetable({
    sections,
    allSections: sections,
    subjects: allSubjects,
    classrooms,
    timeSlots,
    availability: [],
    fixedEntries: [],
    sectionSubjectsMap,
  }, { strategy: 'greedy' });

  // 16 + 16 + 16 = 48 periods
  assert.equal(result.stats.periodsCreated, 48);
  assert.equal(result.unscheduled.length, 0);

  // Verify that CSE-7A got 23CS751 and 23OECS71 ONLY, and NOT 23CS752, 23CS753, etc.
  const entries7A = result.entries.filter((e) => e.section === 'sec-7a');
  assert.equal(entries7A.length, 16);
  const subs7A = new Set(entries7A.map((e) => e.subject));
  assert.ok(subs7A.has('sub-751'), 'CSE-7A must have 23CS751');
  assert.ok(subs7A.has('sub-oe71'), 'CSE-7A must have 23OECS71');
  assert.ok(!subs7A.has('sub-752'), 'CSE-7A must NOT have 23CS752');
  assert.ok(!subs7A.has('sub-753'), 'CSE-7A must NOT have 23CS753');

  // Verify that CSE-7B got 23CS752 and 23OECS72 ONLY
  const entries7B = result.entries.filter((e) => e.section === 'sec-7b');
  assert.equal(entries7B.length, 16);
  const subs7B = new Set(entries7B.map((e) => e.subject));
  assert.ok(subs7B.has('sub-752'), 'CSE-7B must have 23CS752');
  assert.ok(subs7B.has('sub-oe72'), 'CSE-7B must have 23OECS72');
  assert.ok(!subs7B.has('sub-751'), 'CSE-7B must NOT have 23CS751');

  // Verify that CSE-7C got 23CS753 and 23OECS73 ONLY
  const entries7C = result.entries.filter((e) => e.section === 'sec-7c');
  assert.equal(entries7C.length, 16);
  const subs7C = new Set(entries7C.map((e) => e.subject));
  assert.ok(subs7C.has('sub-753'), 'CSE-7C must have 23CS753');
  assert.ok(subs7C.has('sub-oe73'), 'CSE-7C must have 23OECS73');

  // Audit validation
  const audit = auditTimetable({
    entries: result.entries,
    sections,
    subjects: allSubjects,
    classrooms,
    timeSlots,
    availability: [],
  });
  assert.equal(audit.isValid, true);
  assert.equal(audit.violations.length, 0);
});

