const test = require('node:test');
const assert = require('node:assert/strict');
const { generateTimetable } = require('../services/timetableGenerator');
const { auditTimetable, validateEntry } = require('../services/constraintValidator');
require('../services/geneticAlgorithm');

function setupTestEnvironment() {
  const sections = [
    { _id: 'sec-5a', sectionId: 'CSE-5A', department: 'CSE', semester: 5, studentCount: 60 },
    { _id: 'sec-5b', sectionId: 'CSE-5B', department: 'CSE', semester: 5, studentCount: 60 },
  ];

  const faculty = [
    { _id: 'f1', facultyId: 'MCE01', name: 'Dr. Faculty A' },
    { _id: 'f2', facultyId: 'MCE02', name: 'Dr. Faculty B' },
    { _id: 'f3', facultyId: 'MCE03', name: 'Dr. Faculty C' },
    { _id: 'f4', facultyId: 'MCE04', name: 'Dr. Faculty D' },
    { _id: 'f5', facultyId: 'MCE05', name: 'Dr. Faculty E' },
    { _id: 'f6', facultyId: 'MCE06', name: 'Dr. Faculty F' },
  ];

  const subjects = [
    {
      _id: 'sub-501',
      subjectCode: '24CS501',
      subjectName: 'Finite Automata',
      department: 'CSE',
      semester: 5,
      periodsPerWeek: 4,
      periodsPerSession: 1,
      requiresLab: false,
      faculty: ['f1'],
    },
    {
      _id: 'sub-562',
      subjectCode: '24CS562',
      subjectName: 'Data Mining and Warehousing',
      department: 'CSE',
      semester: 5,
      periodsPerWeek: 3,
      periodsPerSession: 1,
      requiresLab: false,
      faculty: ['f2', 'f3', 'f4'],
    },
    {
      _id: 'sub-563',
      subjectCode: '24CS563',
      subjectName: 'Internet of Things',
      department: 'CSE',
      semester: 5,
      periodsPerWeek: 3,
      periodsPerSession: 1,
      requiresLab: false,
      faculty: ['f5', 'f6'],
    },
  ];

  const classrooms = [
    { _id: 'r1', roomId: 'CRB1', roomType: 'classroom', capacity: 70 },
    { _id: 'r2', roomId: 'CRB2', roomType: 'classroom', capacity: 70 },
    { _id: 'r3', roomId: 'CS305', roomType: 'classroom', capacity: 70 },
  ];

  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
  const timeSlots = [];
  days.forEach((day) => {
    ['08:30-09:30', '09:30-10:30', '11:00-12:00', '12:00-13:00', '14:00-15:00', '15:00-16:00', '16:00-17:00'].forEach(
      (range, i) => {
        const [startTime, endTime] = range.split('-');
        timeSlots.push({ _id: `slot-${day}-${i}`, dayOfWeek: day, startTime, endTime, slotType: 'teaching' });
      }
    );
  });

  return { sections, faculty, subjects, classrooms, timeSlots };
}

test('Semester 5 Electives: Greedy schedules 3 groups simultaneously in separate classrooms with distinct faculty', () => {
  const { sections, subjects, classrooms, timeSlots } = setupTestEnvironment();

  const electiveGroups = {
    'CSE-5A': [
      { group: 'Group 1', subjectCode: '24CS562', facultyId: 'f2', studentCount: 22 },
      { group: 'Group 2', subjectCode: '24CS562', facultyId: 'f3', studentCount: 20 },
      { group: 'Group 3', subjectCode: '24CS563', facultyId: 'f5', studentCount: 18 },
    ],
  };

  const result = generateTimetable(
    {
      sections: [sections[0]],
      allSections: sections,
      subjects,
      classrooms,
      timeSlots,
      availability: [],
      fixedEntries: [],
      electiveGroups,
    },
    { strategy: 'greedy' }
  );

  assert.equal(result.unscheduled.length, 0);

  // 4 periods of 24CS501 + 3 periods * 3 groups = 4 + 9 = 13 periods
  assert.equal(result.stats.periodsCreated, 13);

  const electiveEntries = result.entries.filter((e) => e.electiveGroup);
  assert.equal(electiveEntries.length, 9);

  // Group by (dayOfWeek, startTime)
  const slotGroups = new Map();
  electiveEntries.forEach((e) => {
    const key = `${e.dayOfWeek}|${e.startTime}|${e.endTime}`;
    if (!slotGroups.has(key)) slotGroups.set(key, []);
    slotGroups.get(key).push(e);
  });

  // Must have exactly 3 synchronized bundle slots
  assert.equal(slotGroups.size, 3);

  for (const [slotKey, groupEntries] of slotGroups.entries()) {
    // Exactly 3 groups per slot
    assert.equal(groupEntries.length, 3, `Slot ${slotKey} must have 3 simultaneous groups`);

    // Group 1, Group 2, Group 3 all present
    const groupNames = groupEntries.map((e) => e.electiveGroup).sort();
    assert.deepEqual(groupNames, ['Group 1', 'Group 2', 'Group 3']);

    // Distinct classrooms
    const roomIds = new Set(groupEntries.map((e) => String(e.classroom)));
    assert.equal(roomIds.size, 3, `All 3 groups in ${slotKey} must be in distinct classrooms`);

    // Distinct faculty
    const facultyIds = new Set(groupEntries.map((e) => String(e.faculty)));
    assert.equal(facultyIds.size, 3, `All 3 groups in ${slotKey} must have distinct faculty`);

    // Check specific assigned faculty
    const g1 = groupEntries.find((e) => e.electiveGroup === 'Group 1');
    const g2 = groupEntries.find((e) => e.electiveGroup === 'Group 2');
    const g3 = groupEntries.find((e) => e.electiveGroup === 'Group 3');
    assert.equal(String(g1.faculty), 'f2');
    assert.equal(String(g2.faculty), 'f3');
    assert.equal(String(g3.faculty), 'f5');

    // Configurable student count preserved
    assert.equal(g1.studentCount, 22);
    assert.equal(g2.studentCount, 20);
    assert.equal(g3.studentCount, 18);
  }

  // Audit must pass with zero hard violations
  const audit = auditTimetable({
    entries: result.entries,
    sections: [sections[0]],
    subjects,
    classrooms,
    timeSlots,
    availability: [],
  });

  assert.equal(audit.isValid, true);
  assert.equal(audit.violations.length, 0);
});

test('Semester 5 Electives: Constraint Validator permits distinct elective groups simultaneously but forbids same-group and regular overlap', () => {
  const { sections, subjects, classrooms, timeSlots } = setupTestEnvironment();

  const baseSlot = {
    section: 'sec-5a',
    dayOfWeek: 'Monday',
    startTime: '08:30',
    endTime: '09:30',
  };

  const group1Entry = {
    ...baseSlot,
    subject: 'sub-562',
    faculty: 'f2',
    classroom: 'r1',
    electiveGroup: 'Group 1',
    studentCount: 20,
  };

  const group2Entry = {
    ...baseSlot,
    subject: 'sub-562',
    faculty: 'f3',
    classroom: 'r2',
    electiveGroup: 'Group 2',
    studentCount: 20,
  };

  const sameGroupClash = {
    ...baseSlot,
    subject: 'sub-562',
    faculty: 'f4',
    classroom: 'r3',
    electiveGroup: 'Group 1', // duplicate Group 1
    studentCount: 20,
  };

  const regularClassClash = {
    ...baseSlot,
    subject: 'sub-501',
    faculty: 'f1',
    classroom: 'r3',
    electiveGroup: null, // whole-section class
  };

  // 1. Group 2 alongside Group 1 -> VALID (no SECTION_CLASH)
  const validProb = validateEntry({
    entry: group2Entry,
    section: sections[0],
    subject: subjects[1],
    classroom: classrooms[1],
    timeSlots,
    availabilityRecords: [],
    existingEntries: [group1Entry],
  });
  assert.equal(validProb.length, 0, 'Distinct elective groups in same section should be valid');

  // 2. Duplicate Group 1 -> INVALID (SECTION_CLASH)
  const clashProb = validateEntry({
    entry: sameGroupClash,
    section: sections[0],
    subject: subjects[1],
    classroom: classrooms[2],
    timeSlots,
    availabilityRecords: [],
    existingEntries: [group1Entry],
  });
  assert.ok(
    clashProb.some((p) => p.type === 'SECTION_CLASH'),
    'Duplicate Group 1 at same time must cause SECTION_CLASH'
  );

  // 3. Whole-section class alongside Group 1 -> INVALID (SECTION_CLASH)
  const regProb = validateEntry({
    entry: regularClassClash,
    section: sections[0],
    subject: subjects[0],
    classroom: classrooms[2],
    timeSlots,
    availabilityRecords: [],
    existingEntries: [group1Entry],
  });
  assert.ok(
    regProb.some((p) => p.type === 'SECTION_CLASH'),
    'Regular whole-section class cannot overlap with elective group'
  );
});

test('Semester 5 Electives: Genetic Algorithm also schedules bundles without violations', () => {
  const { sections, subjects, classrooms, timeSlots } = setupTestEnvironment();

  const electiveGroups = {
    'CSE-5A': [
      { group: 'Group 1', subjectCode: '24CS562', facultyId: 'f2', studentCount: 20 },
      { group: 'Group 2', subjectCode: '24CS562', facultyId: 'f3', studentCount: 20 },
      { group: 'Group 3', subjectCode: '24CS563', facultyId: 'f5', studentCount: 20 },
    ],
  };

  const result = generateTimetable(
    {
      sections: [sections[0]],
      allSections: sections,
      subjects,
      classrooms,
      timeSlots,
      availability: [],
      fixedEntries: [],
      electiveGroups,
    },
    { strategy: 'genetic' }
  );

  assert.equal(result.unscheduled.length, 0);
  assert.equal(result.stats.periodsCreated, 13);
  assert.equal(result.validation.isValid, true);
  assert.equal(result.validation.violations.length, 0);

  const electiveEntries = result.entries.filter((e) => e.electiveGroup);
  assert.equal(electiveEntries.length, 9);
});

test('Semester 5 Electives: Independent faculty assignments across multiple sections', () => {
  const { sections, subjects, classrooms, timeSlots } = setupTestEnvironment();

  // CSE-5A uses f2 (G1), f3 (G2), f5 (G3)
  // CSE-5B uses f4 (G1), f2 (G2), f6 (G3)
  const electiveGroups = {
    'CSE-5A': [
      { group: 'Group 1', subjectCode: '24CS562', facultyId: 'f2', studentCount: 20 },
      { group: 'Group 2', subjectCode: '24CS562', facultyId: 'f3', studentCount: 20 },
      { group: 'Group 3', subjectCode: '24CS563', facultyId: 'f5', studentCount: 20 },
    ],
    'CSE-5B': [
      { group: 'Group 1', subjectCode: '24CS562', facultyId: 'f4', studentCount: 25 },
      { group: 'Group 2', subjectCode: '24CS562', facultyId: 'f2', studentCount: 15 },
      { group: 'Group 3', subjectCode: '24CS563', facultyId: 'f6', studentCount: 20 },
    ],
  };

  const result = generateTimetable(
    {
      sections,
      allSections: sections,
      subjects,
      classrooms,
      timeSlots,
      availability: [],
      fixedEntries: [],
      electiveGroups,
    },
    { strategy: 'greedy' }
  );

  assert.equal(result.unscheduled.length, 0);
  assert.equal(result.validation.isValid, true);
  assert.equal(result.validation.violations.length, 0);

  // Check 5B specific faculty assignments
  const sec5BEntries = result.entries.filter((e) => String(e.section) === 'sec-5b' && e.electiveGroup);
  assert.equal(sec5BEntries.length, 9);
  const g1 = sec5BEntries.find((e) => e.electiveGroup === 'Group 1');
  const g2 = sec5BEntries.find((e) => e.electiveGroup === 'Group 2');
  const g3 = sec5BEntries.find((e) => e.electiveGroup === 'Group 3');
  assert.equal(String(g1.faculty), 'f4');
  assert.equal(String(g2.faculty), 'f2');
  assert.equal(String(g3.faculty), 'f6');
  assert.equal(g1.studentCount, 25);
  assert.equal(g2.studentCount, 15);
  assert.equal(g3.studentCount, 20);
});

test('Semester 5 Electives: Global theory classroom exclusivity prevents other sections from occupying them', () => {
  const { sections, subjects, classrooms, timeSlots } = setupTestEnvironment();

  // Fix an entry for CSE-5B in CRB1 on Monday 08:30-09:30
  const fixedEntry = {
    _id: 'fixed-1',
    section: 'sec-5b',
    subject: 'sub-501',
    faculty: 'f1',
    classroom: 'r1', // CRB1
    dayOfWeek: 'Monday',
    startTime: '08:30',
    endTime: '09:30',
  };

  const electiveGroups = {
    'CSE-5A': [
      { group: 'Group 1', subjectCode: '24CS562', facultyId: 'f2', studentCount: 20 },
      { group: 'Group 2', subjectCode: '24CS562', facultyId: 'f3', studentCount: 20 },
      { group: 'Group 3', subjectCode: '24CS563', facultyId: 'f5', studentCount: 20 },
    ],
  };

  const result = generateTimetable(
    {
      sections: [sections[0]],
      allSections: sections,
      subjects,
      classrooms,
      timeSlots,
      availability: [],
      fixedEntries: [fixedEntry],
      electiveGroups,
    },
    { strategy: 'greedy' }
  );

  // Verify no elective entry of CSE-5A is placed on Monday 08:30-09:30
  // because CRB1 is occupied by CSE-5B and the 3 elective groups require ALL 3 theory rooms!
  const mondayMorning5A = result.entries.filter(
    (e) => String(e.section) === 'sec-5a' && e.dayOfWeek === 'Monday' && e.startTime === '08:30' && e.electiveGroup
  );
  assert.equal(mondayMorning5A.length, 0, 'Cannot schedule 3 elective groups when a theory room is already occupied');
  assert.equal(result.validation.isValid, true);
});

test('Semester 5 Electives: Cross-semester faculty clash prevention', () => {
  const { sections, subjects, classrooms, timeSlots } = setupTestEnvironment();

  // Suppose faculty f2 is busy teaching a 3rd semester section on Monday 09:30-10:30
  const sem3Entry = {
    _id: 'sem3-1',
    section: 'sec-3a',
    subject: 'sub-301',
    faculty: 'f2',
    classroom: 'r1',
    dayOfWeek: 'Monday',
    startTime: '09:30',
    endTime: '10:30',
  };

  const electiveGroups = {
    'CSE-5A': [
      { group: 'Group 1', subjectCode: '24CS562', facultyId: 'f2', studentCount: 20 },
      { group: 'Group 2', subjectCode: '24CS562', facultyId: 'f3', studentCount: 20 },
      { group: 'Group 3', subjectCode: '24CS563', facultyId: 'f5', studentCount: 20 },
    ],
  };

  const result = generateTimetable(
    {
      sections: [sections[0]],
      allSections: sections,
      subjects,
      classrooms,
      timeSlots,
      availability: [],
      fixedEntries: [sem3Entry],
      electiveGroups,
    },
    { strategy: 'greedy' }
  );

  // Group 1 (taught by f2) must NEVER be scheduled on Monday 09:30-10:30
  const clashEntry = result.entries.find(
    (e) => String(e.faculty) === 'f2' && e.dayOfWeek === 'Monday' && e.startTime === '09:30'
  );
  assert.equal(clashEntry, undefined, 'f2 cannot be double-booked with another semester');
  assert.equal(result.validation.isValid, true);
});
