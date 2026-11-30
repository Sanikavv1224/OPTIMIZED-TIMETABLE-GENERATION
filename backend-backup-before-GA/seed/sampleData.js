// SAMPLE DATA for testing. Plain objects only (no database code here).
// References use the readable business ids (facultyId, ...). seed.js turns them into
// real MongoDB ObjectIds, and the unit tests use them directly.

const faculty = [
  { facultyId: 'F001', name: 'Dr. Anita Rao', department: 'CSE', email: 'anita.rao@example.edu', designation: 'Professor' },
  { facultyId: 'F002', name: 'Dr. Rahul Menon', department: 'CSE', email: 'rahul.menon@example.edu', designation: 'Associate Professor' },
  { facultyId: 'F003', name: 'Ms. Priya Nair', department: 'CSE', email: 'priya.nair@example.edu', designation: 'Assistant Professor' },
  { facultyId: 'F004', name: 'Mr. Karthik S', department: 'CSE', email: 'karthik.s@example.edu', designation: 'Assistant Professor' },
  { facultyId: 'F005', name: 'Dr. Meera Iyer', department: 'CSE', email: 'meera.iyer@example.edu', designation: 'Associate Professor' },
  { facultyId: 'F006', name: 'Mr. Arjun Das', department: 'CSE', email: 'arjun.das@example.edu' }, // designation is optional
];

const sections = [
  { sectionId: 'CSE-3A', department: 'CSE', academicYear: '2026-2027', semester: 3, sectionName: 'A', studentCount: 58 },
  { sectionId: 'CSE-3B', department: 'CSE', academicYear: '2026-2027', semester: 3, sectionName: 'B', studentCount: 55 },
  { sectionId: 'CSE-5A', department: 'CSE', academicYear: '2026-2027', semester: 5, sectionName: 'A', studentCount: 52 },
];

const subjects = [
  // Semester 3
  { subjectCode: 'CS301', subjectName: 'Data Structures', department: 'CSE', semester: 3, subjectType: 'theory', periodsPerWeek: 4, periodsPerSession: 1, facultyIds: ['F001'] },
  { subjectCode: 'CS302', subjectName: 'Database Management Systems', department: 'CSE', semester: 3, subjectType: 'theory', periodsPerWeek: 3, periodsPerSession: 1, facultyIds: ['F002', 'F003'] },
  { subjectCode: 'CS303', subjectName: 'Object Oriented Programming', department: 'CSE', semester: 3, subjectType: 'theory', periodsPerWeek: 3, periodsPerSession: 1, facultyIds: ['F003'] },
  { subjectCode: 'CS304', subjectName: 'Discrete Mathematics', department: 'CSE', semester: 3, subjectType: 'theory', periodsPerWeek: 3, periodsPerSession: 1, facultyIds: ['F004'] },
  { subjectCode: 'CS351', subjectName: 'Data Structures Lab', department: 'CSE', semester: 3, subjectType: 'laboratory', periodsPerWeek: 2, periodsPerSession: 2, facultyIds: ['F001', 'F006'], requiresLab: true },
  // Semester 5
  { subjectCode: 'CS501', subjectName: 'Operating Systems', department: 'CSE', semester: 5, subjectType: 'theory', periodsPerWeek: 4, periodsPerSession: 1, facultyIds: ['F002'] },
  { subjectCode: 'CS502', subjectName: 'Computer Networks', department: 'CSE', semester: 5, subjectType: 'theory', periodsPerWeek: 3, periodsPerSession: 1, facultyIds: ['F005', 'F004'] },
  { subjectCode: 'CS503', subjectName: 'Software Engineering', department: 'CSE', semester: 5, subjectType: 'theory', periodsPerWeek: 3, periodsPerSession: 1, facultyIds: ['F006'] },
  { subjectCode: 'CS551', subjectName: 'Computer Networks Lab', department: 'CSE', semester: 5, subjectType: 'practical', periodsPerWeek: 2, periodsPerSession: 2, facultyIds: ['F004', 'F006'], requiresLab: true },
];

const classrooms = [
  { roomId: 'CR101', roomName: 'Classroom 101', capacity: 60, roomType: 'classroom', department: 'CSE', facilities: ['projector'] },
  { roomId: 'CR102', roomName: 'Classroom 102', capacity: 60, roomType: 'classroom', facilities: ['projector', 'whiteboard'] },
  { roomId: 'LH1', roomName: 'Lecture Hall 1', capacity: 120, roomType: 'lecture_hall', facilities: ['projector', 'sound system'] },
  { roomId: 'LAB1', roomName: 'Computer Lab 1', capacity: 60, roomType: 'laboratory', department: 'CSE', facilities: ['60 PCs'] },
  { roomId: 'LAB2', roomName: 'Computer Lab 2', capacity: 60, roomType: 'laboratory', department: 'CSE', facilities: ['60 PCs'] },
];

// Monday-Friday, 6 teaching periods a day, with a short break and a lunch break.
// Breaks are stored as slots too, but they are never used for classes.
const DAYS_USED = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const DAY_PATTERN = [
  ['09:00', '09:50', 'teaching'],
  ['09:50', '10:40', 'teaching'],
  ['10:40', '10:55', 'break'],
  ['10:55', '11:45', 'teaching'],
  ['11:45', '12:35', 'teaching'],
  ['12:35', '13:25', 'lunch'],
  ['13:25', '14:15', 'teaching'],
  ['14:15', '15:05', 'teaching'],
];
const timeSlots = [];
for (const dayOfWeek of DAYS_USED) {
  for (const [startTime, endTime, slotType] of DAY_PATTERN) {
    timeSlots.push({ dayOfWeek, startTime, endTime, slotType });
  }
}

const availability = [
  // Dr. Rahul Menon cannot teach on Monday morning (first two periods).
  { facultyId: 'F002', dayOfWeek: 'Monday', startTime: '09:00', endTime: '10:40', status: 'unavailable' },
  // Mr. Karthik is unavailable on Friday afternoon.
  { facultyId: 'F004', dayOfWeek: 'Friday', startTime: '13:25', endTime: '15:05', status: 'unavailable' },
  // Dr. Meera Iyer is only at college Monday-Wednesday (she has "available" records,
  // so she can ONLY be scheduled where an "available" record covers the slot).
  { facultyId: 'F005', dayOfWeek: 'Monday', startTime: '09:00', endTime: '15:05', status: 'available' },
  { facultyId: 'F005', dayOfWeek: 'Tuesday', startTime: '09:00', endTime: '15:05', status: 'available' },
  { facultyId: 'F005', dayOfWeek: 'Wednesday', startTime: '09:00', endTime: '15:05', status: 'available' },
];

module.exports = { faculty, sections, subjects, classrooms, timeSlots, availability };
