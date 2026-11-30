const test = require('node:test');
const assert = require('node:assert/strict');
const { ObjectId } = require('bson');
const { generateTimetable, buildSessions } = require('../services/timetableGenerator');
const {
  validateEntry,
  auditTimetable,
  isSameClassroom,
  isSameFaculty,
  isSameSection,
  isSameSubject,
  idOf,
} = require('../services/constraintValidator');
require('../services/geneticAlgorithm');

function buildCollegeEnvironment() {
  const sections = [
    { _id: 'sec-3a', sectionId: 'CSE-3A', department: 'CSE', semester: 3, studentCount: 60 },
    { _id: 'sec-3b', sectionId: 'CSE-3B', department: 'CSE', semester: 3, studentCount: 60 },
    { _id: 'sec-5a', sectionId: 'CSE-5A', department: 'CSE', semester: 5, studentCount: 60 },
    { _id: 'sec-5b', sectionId: 'CSE-5B', department: 'CSE', semester: 5, studentCount: 60 },
    { _id: 'sec-7a', sectionId: 'CSE-7A', department: 'CSE', semester: 7, studentCount: 60 },
  ];

  const faculty = [
    { _id: 'f1', facultyId: 'MCE01', name: 'Dr. Shared Faculty 1' },
    { _id: 'f2', facultyId: 'MCE02', name: 'Dr. Shared Faculty 2' },
    { _id: 'f3', facultyId: 'MCE03', name: 'Prof. Faculty 3' },
    { _id: 'f4', facultyId: 'MCE04', name: 'Prof. Faculty 4' },
    { _id: 'f5', facultyId: 'MCE05', name: 'Prof. Faculty 5' },
    { _id: 'f6', facultyId: 'MCE06', name: 'Prof. Faculty 6' },
  ];

  const subjects = [
    // 3rd Semester
    {
      _id: 'sub-301',
      subjectCode: '25MACS301',
      subjectName: 'Mathematics-III',
      department: 'CSE',
      semester: 3,
      periodsPerWeek: 3,
      periodsPerSession: 1,
      requiresLab: false,
      faculty: ['f1', 'f3'],
    },
    {
      _id: 'sub-302',
      subjectCode: '25CS302',
      subjectName: 'DDCO',
      department: 'CSE',
      semester: 3,
      periodsPerWeek: 4,
      periodsPerSession: 1,
      requiresLab: false,
      faculty: ['f2', 'f4'],
    },
    // 5th Semester
    {
      _id: 'sub-501',
      subjectCode: '24CS501',
      subjectName: 'Finite Automata',
      department: 'CSE',
      semester: 5,
      periodsPerWeek: 4,
      periodsPerSession: 1,
      requiresLab: false,
      faculty: ['f1', 'f5'],
    },
    {
      _id: 'sub-562',
      subjectCode: '24CS562',
      subjectName: 'Data Mining',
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
      subjectName: 'IoT',
      department: 'CSE',
      semester: 5,
      periodsPerWeek: 3,
      periodsPerSession: 1,
      requiresLab: false,
      faculty: ['f5', 'f6'],
    },
    // 7th Semester
    {
      _id: 'sub-701',
      subjectCode: '23CS701',
      subjectName: 'Compiler Design',
      department: 'CSE',
      semester: 7,
      periodsPerWeek: 4,
      periodsPerSession: 1,
      requiresLab: false,
      faculty: ['f2', 'f6'],
    },
  ];

  // 3 theory classrooms + 2 laboratories (exactly like MCE CSE)
  const classrooms = [
    { _id: 'r1', roomId: 'CRB1', roomType: 'classroom', capacity: 70 },
    { _id: 'r2', roomId: 'CRB2', roomType: 'classroom', capacity: 70 },
    { _id: 'r3', roomId: 'CS305', roomType: 'classroom', capacity: 70 },
    { _id: 'r4', roomId: 'CSLAB1', roomType: 'laboratory', capacity: 35 },
    { _id: 'r5', roomId: 'CSLAB2', roomType: 'laboratory', capacity: 35 },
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

test('Global Classroom Availability: checks existing entries across every semester and section', () => {
  const { sections, faculty, subjects, classrooms, timeSlots } = buildCollegeEnvironment();

  // Existing entries: CSE-3A occupies CRB1, CSE-7A occupies CRB2 at Monday 08:30-09:30
  const fixedEntries = [
    {
      _id: 'fixed-3a-1',
      section: 'sec-3a',
      subject: 'sub-301',
      faculty: 'f3',
      classroom: 'r1', // CRB1 occupied
      dayOfWeek: 'Monday',
      startTime: '08:30',
      endTime: '09:30',
    },
    {
      _id: 'fixed-7a-1',
      section: 'sec-7a',
      subject: 'sub-701',
      faculty: 'f6',
      classroom: 'r2', // CRB2 occupied
      dayOfWeek: 'Monday',
      startTime: '08:30',
      endTime: '09:30',
    },
  ];

  // Try validating an entry for CSE-5A in CRB1 or CRB2 at that same time -> must clash
  const sec5A = sections.find((s) => s.sectionId === 'CSE-5A');
  const sub501 = subjects.find((s) => s.subjectCode === '24CS501');
  const roomCRB1 = classrooms.find((c) => c.roomId === 'CRB1');
  const roomCS305 = classrooms.find((c) => c.roomId === 'CS305');

  const clashCRB1 = validateEntry({
    entry: {
      section: 'sec-5a',
      subject: 'sub-501',
      faculty: 'f1',
      classroom: 'r1',
      dayOfWeek: 'Monday',
      startTime: '08:30',
      endTime: '09:30',
    },
    section: sec5A,
    subject: sub501,
    classroom: roomCRB1,
    timeSlots,
    availabilityRecords: [],
    existingEntries: fixedEntries,
    classrooms,
  });

  assert.ok(clashCRB1.some((v) => v.type === 'CLASSROOM_CLASH'), 'Must detect CLASSROOM_CLASH for CRB1');

  // But CS305 is free at that time
  const okCS305 = validateEntry({
    entry: {
      section: 'sec-5a',
      subject: 'sub-501',
      faculty: 'f1',
      classroom: 'r3',
      dayOfWeek: 'Monday',
      startTime: '08:30',
      endTime: '09:30',
    },
    section: sec5A,
    subject: sub501,
    classroom: roomCS305,
    timeSlots,
    availabilityRecords: [],
    existingEntries: fixedEntries,
    classrooms,
  });

  assert.equal(okCS305.length, 0, 'CS305 should be available and valid');
});

test('Global Faculty Availability: faculty cannot teach two simultaneous classes across semesters', () => {
  const { sections, faculty, subjects, classrooms, timeSlots } = buildCollegeEnvironment();

  // F1 (Dr. Shared Faculty 1) is already teaching CSE-3A at Tuesday 09:30-10:30
  const fixedEntries = [
    {
      _id: 'fixed-3a-2',
      section: 'sec-3a',
      subject: 'sub-301',
      faculty: 'f1',
      classroom: 'r1',
      dayOfWeek: 'Tuesday',
      startTime: '09:30',
      endTime: '10:30',
    },
  ];

  const sec5A = sections.find((s) => s.sectionId === 'CSE-5A');
  const sub501 = subjects.find((s) => s.subjectCode === '24CS501');
  const roomCS305 = classrooms.find((c) => c.roomId === 'CS305');

  const facClash = validateEntry({
    entry: {
      section: 'sec-5a',
      subject: 'sub-501',
      faculty: 'f1', // same faculty member
      classroom: 'r3', // different room
      dayOfWeek: 'Tuesday',
      startTime: '09:30',
      endTime: '10:30',
    },
    section: sec5A,
    subject: sub501,
    classroom: roomCS305,
    timeSlots,
    availabilityRecords: [],
    existingEntries: fixedEntries,
    classrooms,
    allFaculty: faculty,
  });

  assert.ok(facClash.some((v) => v.type === 'FACULTY_CLASH'), 'Must detect FACULTY_CLASH across semesters');
});

test('Single Section Generation: generating CSE-5A respects existing schedules of CSE-3A, CSE-5B, CSE-7A', () => {
  const { sections, faculty, subjects, classrooms, timeSlots } = buildCollegeEnvironment();

  // Build existing schedules for CSE-3A, CSE-5B, CSE-7A
  const fixedEntries = [
    // CSE-3A has classes Monday 08:30-09:30 in CRB1, Tuesday 08:30-09:30 in CRB2
    {
      _id: 'fixed-3a-1',
      section: 'sec-3a',
      subject: 'sub-301',
      faculty: 'f1',
      classroom: 'r1',
      dayOfWeek: 'Monday',
      startTime: '08:30',
      endTime: '09:30',
    },
    {
      _id: 'fixed-3a-2',
      section: 'sec-3a',
      subject: 'sub-302',
      faculty: 'f2',
      classroom: 'r2',
      dayOfWeek: 'Tuesday',
      startTime: '08:30',
      endTime: '09:30',
    },
    // CSE-5B has class Monday 08:30-09:30 in CRB2
    {
      _id: 'fixed-5b-1',
      section: 'sec-5b',
      subject: 'sub-501',
      faculty: 'f5',
      classroom: 'r2',
      dayOfWeek: 'Monday',
      startTime: '08:30',
      endTime: '09:30',
    },
    // CSE-7A has class Monday 08:30-09:30 in CS305 (all 3 theory rooms occupied Monday 08:30-09:30!)
    {
      _id: 'fixed-7a-1',
      section: 'sec-7a',
      subject: 'sub-701',
      faculty: 'f6',
      classroom: 'r3',
      dayOfWeek: 'Monday',
      startTime: '08:30',
      endTime: '09:30',
    },
  ];

  const sec5A = sections.find((s) => s.sectionId === 'CSE-5A');

  const electiveGroups = {
    'CSE-5A': [
      { group: 'Group 1', subjectCode: '24CS562', facultyId: 'f2', studentCount: 20 },
      { group: 'Group 2', subjectCode: '24CS562', facultyId: 'f3', studentCount: 20 },
      { group: 'Group 3', subjectCode: '24CS563', facultyId: 'f5', studentCount: 20 },
    ],
  };

  const result = generateTimetable(
    {
      sections: [sec5A],
      allSections: sections,
      allFaculty: faculty,
      subjects,
      classrooms,
      timeSlots,
      availability: [],
      fixedEntries,
      electiveGroups,
    },
    { strategy: 'greedy' }
  );

  assert.equal(result.unscheduled.length, 0, 'All sessions for CSE-5A should be scheduled');
  assert.ok(result.entries.length > 0, 'Entries must be generated for CSE-5A');

  // Verify CSE-5A never booked any theory classroom on Monday 08:30-09:30
  const mon830Entries = result.entries.filter((e) => e.dayOfWeek === 'Monday' && e.startTime === '08:30');
  assert.equal(mon830Entries.length, 0, 'CSE-5A cannot use theory rooms at Monday 08:30 because CRB1, CRB2, CS305 are occupied');

  // Verify zero room double-booking and zero faculty double-booking with fixedEntries
  const allEntries = [...fixedEntries, ...result.entries];
  const audit = auditTimetable({
    entries: allEntries,
    sections,
    targetSections: [sec5A],
    subjects,
    classrooms,
    timeSlots,
    availability: [],
    allFaculty: faculty,
  });

  assert.ok(audit.isValid, `College-wide timetable must have 0 violations: ${JSON.stringify(audit.violations)}`);
});

test('Single Semester Generation: generating Semester 5 excludes resources allocated to Semesters 3 and 7', () => {
  const { sections, faculty, subjects, classrooms, timeSlots } = buildCollegeEnvironment();

  // Saved schedules for Semester 3 and Semester 7
  const fixedEntries = [
    {
      _id: 'fixed-3a-1',
      section: 'sec-3a',
      subject: 'sub-301',
      faculty: 'f1',
      classroom: 'r1',
      dayOfWeek: 'Monday',
      startTime: '09:30',
      endTime: '10:30',
    },
    {
      _id: 'fixed-7a-1',
      section: 'sec-7a',
      subject: 'sub-701',
      faculty: 'f2',
      classroom: 'r2',
      dayOfWeek: 'Monday',
      startTime: '09:30',
      endTime: '10:30',
    },
  ];

  const sem5Sections = sections.filter((s) => s.semester === 5);
  const electiveGroups = {
    'CSE-5A': [
      { group: 'Group 1', subjectCode: '24CS562', facultyId: 'f3', studentCount: 20 },
      { group: 'Group 2', subjectCode: '24CS562', facultyId: 'f4', studentCount: 20 },
      { group: 'Group 3', subjectCode: '24CS563', facultyId: 'f5', studentCount: 20 },
    ],
    'CSE-5B': [
      { group: 'Group 1', subjectCode: '24CS562', facultyId: 'f3', studentCount: 20 },
      { group: 'Group 2', subjectCode: '24CS562', facultyId: 'f4', studentCount: 20 },
      { group: 'Group 3', subjectCode: '24CS563', facultyId: 'f5', studentCount: 20 },
    ],
  };

  const result = generateTimetable(
    {
      sections: sem5Sections,
      allSections: sections,
      allFaculty: faculty,
      subjects,
      classrooms,
      timeSlots,
      availability: [],
      fixedEntries,
      electiveGroups,
    },
    { strategy: 'greedy' }
  );

  assert.equal(result.unscheduled.length, 0, 'All Semester 5 sessions should be scheduled');

  // Verify none of Semester 5 entries clash with F1 or F2 at Monday 09:30
  const mon930Sem5 = result.entries.filter((e) => e.dayOfWeek === 'Monday' && e.startTime === '09:30');
  for (const e of mon930Sem5) {
    assert.notEqual(e.faculty, 'f1', 'F1 is teaching Sem 3 at Monday 09:30');
    assert.notEqual(e.faculty, 'f2', 'F2 is teaching Sem 7 at Monday 09:30');
    assert.notEqual(e.classroom, 'r1', 'CRB1 is used by Sem 3 at Monday 09:30');
    assert.notEqual(e.classroom, 'r2', 'CRB2 is used by Sem 7 at Monday 09:30');
  }

  const combined = [...fixedEntries, ...result.entries];
  const audit = auditTimetable({
    entries: combined,
    sections,
    targetSections: sem5Sections,
    subjects,
    classrooms,
    timeSlots,
    availability: [],
    allFaculty: faculty,
  });
  assert.ok(audit.isValid, `Combined multi-semester schedule must be completely valid: ${JSON.stringify(audit.violations)}`);
});

test('Regeneration Behavior: regenerating one section preserves all other sections and semesters', () => {
  const { sections, faculty, subjects, classrooms, timeSlots } = buildCollegeEnvironment();

  const mockDatabase = [
    { _id: 'd1', section: 'sec-3a', subject: 'sub-301', faculty: 'f3', classroom: 'r1', dayOfWeek: 'Monday', startTime: '08:30', endTime: '09:30' },
    { _id: 'd2', section: 'sec-5a', subject: 'sub-501', faculty: 'f1', classroom: 'r2', dayOfWeek: 'Monday', startTime: '08:30', endTime: '09:30' }, // OLD entry for CSE-5A
    { _id: 'd3', section: 'sec-5b', subject: 'sub-501', faculty: 'f5', classroom: 'r3', dayOfWeek: 'Monday', startTime: '08:30', endTime: '09:30' },
    { _id: 'd4', section: 'sec-7a', subject: 'sub-701', faculty: 'f2', classroom: 'r1', dayOfWeek: 'Tuesday', startTime: '08:30', endTime: '09:30' },
  ];

  const targetSections = [sections.find((s) => s.sectionId === 'CSE-5A')];
  const targetSectionIdSet = new Set(targetSections.flatMap((s) => [String(s._id), s.sectionId].filter(Boolean)));

  const isTarget = (e) => targetSectionIdSet.has(String(e.section)) || targetSectionIdSet.has(e.section?.sectionId);
  const existingForTargets = mockDatabase.filter(isTarget);
  const fixedEntries = mockDatabase.filter((e) => !isTarget(e));

  assert.equal(existingForTargets.length, 1, 'Only CSE-5A old entry should be identified for replacement');
  assert.equal(fixedEntries.length, 3, 'CSE-3A, CSE-5B, CSE-7A entries must be preserved as fixed entries');

  // Verify preserved sections
  const preservedSections = fixedEntries.map((e) => e.section);
  assert.ok(preservedSections.includes('sec-3a'), 'CSE-3A preserved');
  assert.ok(preservedSections.includes('sec-5b'), 'CSE-5B preserved');
  assert.ok(preservedSections.includes('sec-7a'), 'CSE-7A preserved');
  assert.ok(!preservedSections.includes('sec-5a'), 'CSE-5A excluded from fixed entries');
});

test('Semester 5 Elective Bundles: 3 simultaneous groups occupy distinct classrooms and faculty, blocking them globally', () => {
  const { sections, faculty, subjects, classrooms, timeSlots } = buildCollegeEnvironment();

  const sec5A = sections.find((s) => s.sectionId === 'CSE-5A');
  const electiveGroups = {
    'CSE-5A': [
      { group: 'Group 1', subjectCode: '24CS562', facultyId: 'f2', studentCount: 20 },
      { group: 'Group 2', subjectCode: '24CS562', facultyId: 'f3', studentCount: 20 },
      { group: 'Group 3', subjectCode: '24CS563', facultyId: 'f5', studentCount: 20 },
    ],
  };

  const result = generateTimetable(
    {
      sections: [sec5A],
      allSections: sections,
      allFaculty: faculty,
      subjects,
      classrooms,
      timeSlots,
      availability: [],
      fixedEntries: [],
      electiveGroups,
    },
    { strategy: 'greedy' }
  );

  // Find the elective bundle entries
  const bundleEntries = result.entries.filter((e) => e.electiveGroup);
  assert.equal(bundleEntries.length, 9, '3 bundles * 3 groups = 9 entries');

  // Check one slot of the bundle:
  const firstSlotDay = bundleEntries[0].dayOfWeek;
  const firstSlotStart = bundleEntries[0].startTime;
  const simultaneousGroup = bundleEntries.filter((e) => e.dayOfWeek === firstSlotDay && e.startTime === firstSlotStart);

  assert.equal(simultaneousGroup.length, 3, 'All 3 groups must be scheduled in the same slot');
  const usedRooms = new Set(simultaneousGroup.map((e) => e.classroom));
  const usedFaculty = new Set(simultaneousGroup.map((e) => e.faculty));

  assert.equal(usedRooms.size, 3, 'Must use 3 distinct classrooms');
  assert.equal(usedFaculty.size, 3, 'Must use 3 distinct faculty members');

  // Test that this bundle blocks other sections (e.g. CSE-3A) from using any of those 3 rooms at that time
  const sec3A = sections.find((s) => s.sectionId === 'CSE-3A');
  const sub301 = subjects.find((s) => s.subjectCode === '25MACS301');

  for (const roomId of usedRooms) {
    const roomDoc = classrooms.find((c) => c._id === roomId);
    const clash = validateEntry({
      entry: {
        section: 'sec-3a',
        subject: 'sub-301',
        faculty: 'f1',
        classroom: roomId,
        dayOfWeek: firstSlotDay,
        startTime: firstSlotStart,
        endTime: simultaneousGroup[0].endTime,
      },
      section: sec3A,
      subject: sub301,
      classroom: roomDoc,
      timeSlots,
      availabilityRecords: [],
      existingEntries: result.entries,
      classrooms,
    });
    assert.ok(clash.some((v) => v.type === 'CLASSROOM_CLASH'), `Room ${roomDoc.roomId} must be blocked for CSE-3A`);
  }

  // Test that this bundle blocks the 3 faculty members from teaching CSE-3A at that time
  for (const facId of usedFaculty) {
    const clash = validateEntry({
      entry: {
        section: 'sec-3a',
        subject: 'sub-301',
        faculty: facId,
        classroom: 'r4', // CSLAB1
        dayOfWeek: firstSlotDay,
        startTime: firstSlotStart,
        endTime: simultaneousGroup[0].endTime,
      },
      section: sec3A,
      subject: sub301,
      classroom: classrooms.find((c) => c._id === 'r4'),
      timeSlots,
      availabilityRecords: [],
      existingEntries: result.entries,
      classrooms,
      allFaculty: faculty,
    });
    assert.ok(clash.some((v) => v.type === 'FACULTY_CLASH'), `Faculty ${facId} must be busy for CSE-3A`);
  }
});

test('Genetic Algorithm: respects global resource allocation with fixed entries and bundles', () => {
  const { sections, faculty, subjects, classrooms, timeSlots } = buildCollegeEnvironment();

  // Existing entries from other sections
  const fixedEntries = [
    {
      _id: 'fixed-3a-1',
      section: 'sec-3a',
      subject: 'sub-301',
      faculty: 'f1',
      classroom: 'r1',
      dayOfWeek: 'Monday',
      startTime: '08:30',
      endTime: '09:30',
    },
    {
      _id: 'fixed-7a-1',
      section: 'sec-7a',
      subject: 'sub-701',
      faculty: 'f2',
      classroom: 'r2',
      dayOfWeek: 'Monday',
      startTime: '08:30',
      endTime: '09:30',
    },
  ];

  const sec5A = sections.find((s) => s.sectionId === 'CSE-5A');
  const electiveGroups = {
    'CSE-5A': [
      { group: 'Group 1', subjectCode: '24CS562', facultyId: 'f3', studentCount: 20 },
      { group: 'Group 2', subjectCode: '24CS562', facultyId: 'f4', studentCount: 20 },
      { group: 'Group 3', subjectCode: '24CS563', facultyId: 'f5', studentCount: 20 },
    ],
  };

  const gaResult = generateTimetable(
    {
      sections: [sec5A],
      allSections: sections,
      allFaculty: faculty,
      subjects,
      classrooms,
      timeSlots,
      availability: [],
      fixedEntries,
      electiveGroups,
    },
    { strategy: 'genetic' }
  );

  assert.equal(gaResult.unscheduled.length, 0, 'GA must schedule all sessions');
  assert.ok(gaResult.entries.length > 0, 'GA must generate entries');

  // Verify GA entries do not clash with fixed entries
  const allEntries = [...fixedEntries, ...gaResult.entries];
  const audit = auditTimetable({
    entries: allEntries,
    sections,
    targetSections: [sec5A],
    subjects,
    classrooms,
    timeSlots,
    availability: [],
    allFaculty: faculty,
  });

  assert.ok(audit.isValid, `GA generated timetable must have 0 clashes with fixed entries: ${JSON.stringify(audit.violations)}`);
});

test('Constraint Validator: canonical identifier matching resolves ObjectIds, strings, and business keys', () => {
  const classrooms = [
    { _id: '6ae4fbe16464075171f387c2', roomId: 'CRB1' },
    { _id: '6ae4fbe16464075171f387c3', roomId: 'CRB2' },
  ];

  // Classroom matching
  assert.ok(isSameClassroom('CRB1', '6ae4fbe16464075171f387c2', null, classrooms), 'CRB1 matches ObjectId');
  assert.ok(isSameClassroom({ _id: '6ae4fbe16464075171f387c2' }, 'CRB1', null, classrooms), 'Populated matches roomId');
  assert.ok(!isSameClassroom('CRB1', 'CRB2', null, classrooms), 'Different rooms do not match');

  // Faculty matching
  const faculties = [
    { _id: '6ae4fbe16464075171f387f1', facultyId: 'FAC001' },
    { _id: '6ae4fbe16464075171f387f2', facultyId: 'FAC002' },
  ];
  assert.ok(isSameFaculty('FAC001', '6ae4fbe16464075171f387f1', faculties), 'FAC001 matches ObjectId');
  assert.ok(!isSameFaculty('FAC001', 'FAC002', faculties), 'Different faculty do not match');

  // Section matching
  const sections = [
    { _id: '6ae4fbe16464075171f387s1', sectionId: 'CSE-5A' },
    { _id: '6ae4fbe16464075171f387s2', sectionId: 'CSE-5B' },
  ];
  assert.ok(isSameSection('CSE-5A', '6ae4fbe16464075171f387s1', null, sections), 'CSE-5A matches ObjectId');
  assert.ok(!isSameSection('CSE-5A', 'CSE-5B', null, sections), 'Different sections do not match');
});

test('idOf: handles BSON ObjectIds, populated documents, and strings without collision', () => {
  const id1 = new ObjectId();
  const id2 = new ObjectId();

  // ObjectIds must never collide
  assert.notEqual(idOf(id1), idOf(id2), 'Distinct ObjectIds must never produce identical strings');
  assert.equal(idOf(id1), id1.toHexString(), 'idOf(ObjectId) must equal its 24-character hex string');
  assert.equal(idOf(id2), id2.toHexString(), 'idOf(ObjectId) must equal its 24-character hex string');

  // Populated documents
  assert.equal(idOf({ _id: id1 }), id1.toHexString(), 'Populated doc { _id } resolves to hex string');
  assert.equal(idOf({ _id: { _id: id1 } }), id1.toHexString(), 'Nested populated doc resolves to hex string');

  // Plain objects with string id
  assert.equal(idOf({ id: 'plain-room-1' }), 'plain-room-1', 'Object with string id property resolves cleanly');

  // Hex strings and literals
  assert.equal(idOf('6ae4fbe16464075171f387c2'), '6ae4fbe16464075171f387c2');
  assert.equal(idOf(12345), '12345');
  assert.equal(idOf(null), '');
  assert.equal(idOf(undefined), '');

  // Distinct BSON ObjectIds must not falsely match in entity comparators
  assert.equal(isSameSubject(id1, id2, null, []), false, 'Distinct subject ObjectIds do not match');
  assert.equal(isSameSection(id1, id2, null, []), false, 'Distinct section ObjectIds do not match');
  assert.equal(isSameClassroom(id1, id2, null, []), false, 'Distinct classroom ObjectIds do not match');
  assert.equal(isSameFaculty(id1, id2, []), false, 'Distinct faculty ObjectIds do not match');

  // Matching BSON ObjectId to its own populated document or hex string
  assert.ok(isSameSubject({ _id: id1 }, id1.toHexString(), null, []), 'Populated doc matches its hex string');
  assert.ok(isSameSection(id1, { _id: id1 }, null, []), 'ObjectId matches its populated doc');
  assert.ok(isSameClassroom({ _id: id1 }, id1, null, []), 'Populated classroom matches ObjectId');
  assert.ok(isSameFaculty(id1.toHexString(), { _id: id1 }, []), 'Hex string faculty matches populated doc');
});

test('Target Section Scoping: selecting CSE-5A only schedules exactly 23 sessions (34 periods) for CSE-5A', () => {
  const fs = require('fs');
  const path = require('path');
  const { EJSON } = require('bson');

  const backupDir = path.join(__dirname, '../backups/backup-2026-10-31T07-58-27-423Z');
  const sections = EJSON.parse(fs.readFileSync(path.join(backupDir, 'sections.json'), 'utf8'));
  const subjects = EJSON.parse(fs.readFileSync(path.join(backupDir, 'subjects.json'), 'utf8'));
  const classrooms = EJSON.parse(fs.readFileSync(path.join(backupDir, 'classrooms.json'), 'utf8'));
  const timeslots = EJSON.parse(fs.readFileSync(path.join(backupDir, 'timeslots.json'), 'utf8'));
  const faculties = EJSON.parse(fs.readFileSync(path.join(backupDir, 'faculties.json'), 'utf8'));
  const timetables = EJSON.parse(fs.readFileSync(path.join(backupDir, 'timetables.json'), 'utf8'));

  const sec5A = sections.find((s) => s.sectionId === 'CSE-5A');
  assert.ok(sec5A, 'CSE-5A must exist in dataset');

  // Verify buildSessions builds strictly 23 sessions for CSE-5A
  const s5ElectiveConfig = [
    { group: 'Group 1', subjectCode: '24CS562', facultyId: idOf(faculties[0]._id), studentCount: 20 },
    { group: 'Group 2', subjectCode: '24CS562', facultyId: idOf(faculties[1]._id), studentCount: 20 },
    { group: 'Group 3', subjectCode: '24CS563', facultyId: idOf(faculties[2]._id), studentCount: 20 },
  ];
  const electiveGroups = {
    [idOf(sec5A._id)]: s5ElectiveConfig,
    'CSE-5A': s5ElectiveConfig,
  };

  const sessions5A = buildSessions([sec5A], subjects, null, electiveGroups);
  assert.equal(sessions5A.length, 23, 'CSE-5A must build exactly 23 sessions');

  const totalPeriods5A = sessions5A.reduce(
    (sum, s) => sum + (s.type === 'bundle' ? s.groups.length * s.size : s.size),
    0
  );
  assert.equal(totalPeriods5A, 34, 'CSE-5A must request exactly 34 periods');

  // In-memory faculty assignments for CSE-5A subjects
  const subClone = subjects.map((s) => ({ ...s, faculty: s.faculty ? [...s.faculty] : [] }));
  let facIndex = 0;
  subClone
    .filter((s) => Number(s.semester) === 5 && !['24CS562', '24CS563'].includes(s.subjectCode))
    .forEach((s) => {
      s.faculty = [idOf(faculties[facIndex++ % faculties.length]._id)];
    });

  // Fixed entries: all existing entries belonging to other sections (CSE-5B, 5C, 5D, 3rd, 7th)
  const fixedEntries = timetables.filter((e) => idOf(e.section) !== idOf(sec5A._id));
  assert.ok(fixedEntries.length > 0, 'Fixed entries must include other sections');

  const result = generateTimetable(
    {
      sections: [sec5A],
      allSections: sections,
      allFaculty: faculties,
      subjects: subClone,
      classrooms,
      timeSlots: timeslots,
      availability: [],
      fixedEntries,
      electiveGroups,
    },
    { strategy: 'greedy' }
  );

  assert.equal(result.unscheduled.length, 0, 'All 23 sessions of CSE-5A must be scheduled');
  assert.equal(result.entries.length, 34, 'Exactly 34 periods must be created for CSE-5A');
  assert.ok(
    result.entries.every((e) => idOf(e.section) === idOf(sec5A._id)),
    'All generated entries must belong strictly to CSE-5A'
  );
  assert.equal(result.validation.isValid, true, 'CSE-5A schedule must have 0 clashes with fixed entries');
});

test('Target Section Scoping: generating all four Semester-5 sections schedules 92 sessions (136 periods)', () => {
  const fs = require('fs');
  const path = require('path');
  const { EJSON } = require('bson');

  const backupDir = path.join(__dirname, '../backups/backup-2026-10-31T07-58-27-423Z');
  const sections = EJSON.parse(fs.readFileSync(path.join(backupDir, 'sections.json'), 'utf8'));
  const subjects = EJSON.parse(fs.readFileSync(path.join(backupDir, 'subjects.json'), 'utf8'));
  const faculties = EJSON.parse(fs.readFileSync(path.join(backupDir, 'faculties.json'), 'utf8'));

  const sem5Sections = sections.filter((s) => Number(s.semester) === 5);
  assert.equal(sem5Sections.length, 4, 'Must have exactly 4 sections in Semester 5');

  const electiveGroups = {};
  let facIdx = 0;
  sem5Sections.forEach((sec) => {
    const sId = idOf(sec._id);
    const groups = [
      { group: 'Group 1', subjectCode: '24CS562', facultyId: idOf(faculties[facIdx++ % faculties.length]._id), studentCount: 20 },
      { group: 'Group 2', subjectCode: '24CS562', facultyId: idOf(faculties[facIdx++ % faculties.length]._id), studentCount: 20 },
      { group: 'Group 3', subjectCode: '24CS563', facultyId: idOf(faculties[facIdx++ % faculties.length]._id), studentCount: 20 },
    ];
    electiveGroups[sId] = groups;
    electiveGroups[sec.sectionId] = groups;
  });

  const sessionsAll = buildSessions(sem5Sections, subjects, null, electiveGroups);
  assert.equal(sessionsAll.length, 92, 'All 4 sections must build exactly 92 sessions (23 * 4)');

  const totalPeriodsAll = sessionsAll.reduce(
    (sum, s) => sum + (s.type === 'bundle' ? s.groups.length * s.size : s.size),
    0
  );
  assert.equal(totalPeriodsAll, 136, 'All 4 sections must request exactly 136 periods (34 * 4)');
});

test('Faculty Assignment Override: frontend assignments pass in memory without mutating database', () => {
  const fs = require('fs');
  const path = require('path');
  const { EJSON } = require('bson');

  const backupDir = path.join(__dirname, '../backups/backup-2026-10-31T07-58-27-423Z');
  const sections = EJSON.parse(fs.readFileSync(path.join(backupDir, 'sections.json'), 'utf8'));
  const subjects = EJSON.parse(fs.readFileSync(path.join(backupDir, 'subjects.json'), 'utf8'));
  const classrooms = EJSON.parse(fs.readFileSync(path.join(backupDir, 'classrooms.json'), 'utf8'));
  const timeslots = EJSON.parse(fs.readFileSync(path.join(backupDir, 'timeslots.json'), 'utf8'));
  const faculties = EJSON.parse(fs.readFileSync(path.join(backupDir, 'faculties.json'), 'utf8'));

  const sec5A = sections.find((s) => s.sectionId === 'CSE-5A');

  // Verify that in stored subjects, faculty is empty []
  const stored501 = subjects.find((s) => s.subjectCode === '24CS501');
  assert.deepEqual(stored501.faculty, [], 'Stored database subject has empty faculty array');

  // Create in-memory clone with frontend faculty assignments
  const inMemorySubjects = subjects.map((s) => ({ ...s, faculty: [...s.faculty] }));
  let fIdx = 0;
  inMemorySubjects
    .filter((s) => Number(s.semester) === 5 && !['24CS562', '24CS563'].includes(s.subjectCode))
    .forEach((s) => {
      s.faculty = [idOf(faculties[fIdx++ % faculties.length]._id)];
    });

  const electiveGroups = {
    [idOf(sec5A._id)]: [
      { group: 'Group 1', subjectCode: '24CS562', facultyId: idOf(faculties[fIdx++ % faculties.length]._id), studentCount: 20 },
      { group: 'Group 2', subjectCode: '24CS562', facultyId: idOf(faculties[fIdx++ % faculties.length]._id), studentCount: 20 },
      { group: 'Group 3', subjectCode: '24CS563', facultyId: idOf(faculties[fIdx++ % faculties.length]._id), studentCount: 20 },
    ],
  };

  const greedyResult = generateTimetable(
    {
      sections: [sec5A],
      allSections: sections,
      allFaculty: faculties,
      subjects: inMemorySubjects,
      classrooms,
      timeSlots: timeslots,
      availability: [],
      fixedEntries: [],
      electiveGroups,
    },
    { strategy: 'greedy' }
  );

  // Must not have any "The subject has no assigned faculty" failures
  const missingFac = greedyResult.unscheduled.filter((u) => u.reason.includes('no assigned faculty'));
  assert.equal(missingFac.length, 0, 'No sessions failed due to missing faculty');
  assert.equal(greedyResult.entries.length, 34, 'All 34 periods placed successfully');

  // Original stored subject must remain unmutated with empty faculty
  assert.deepEqual(stored501.faculty, [], 'Original stored subject in database was preserved unmutated');
});


