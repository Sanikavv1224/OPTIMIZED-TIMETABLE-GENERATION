// MCE Academic Data for CSE Semester 5 (Academic Year 2026-2027)
// Malnad College of Engineering (MCE), Hassan
// Department of Computer Science and Engineering

const sections = [
  {
    sectionId: 'CSE-5A',
    department: 'CSE',
    academicYear: '2026-2027',
    semester: 5,
    sectionName: 'A',
    studentCount: 60,
  },
  {
    sectionId: 'CSE-5B',
    department: 'CSE',
    academicYear: '2026-2027',
    semester: 5,
    sectionName: 'B',
    studentCount: 60,
  },
  {
    sectionId: 'CSE-5C',
    department: 'CSE',
    academicYear: '2026-2027',
    semester: 5,
    sectionName: 'C',
    studentCount: 65,
  },
  {
    sectionId: 'CSE-5D',
    department: 'CSE',
    academicYear: '2026-2027',
    semester: 5,
    sectionName: 'D',
    studentCount: 65,
  },
];

const faculty = [
  { facultyId: '1-482761703', name: 'Dr. Chandrika.J', designation: 'Professor', department: 'CSE', email: 'jc@mcehassan.ac.in', phone: '9448871082' },
  { facultyId: '1-482761699', name: 'Dr. B Uma', designation: 'Professor', department: 'CSE', email: 'bu@mcehassan.ac.in', phone: '9964911267' },
  { facultyId: '1-482761711', name: 'Dr. GeethaKiran A', designation: 'Professor', department: 'CSE', email: 'agk@mcehassan.ac.in', phone: '9448179074' },
  { facultyId: '1-7504428326', name: 'Dr. Ananda Babu J', designation: 'Professor and HOD', department: 'CSE', email: 'abj@mcehassan.ac.in', phone: '9844081383' },
  { facultyId: '1-9317120882', name: 'Dr. Balaji Prabhu B V', designation: 'Professor', department: 'CSE', email: 'bvb@mcehassan.ac.in', phone: '8497883766' },
  { facultyId: '1-482761707', name: 'Mr. Shashidhara H.V', designation: 'Associate Professor', department: 'CSE', email: 'hvs@mcehassan.ac.in', phone: '9844352124' },
  { facultyId: '1-7339816401', name: 'Dr. Keerthi Kumar H M', designation: 'Associate Professor', department: 'CSE', email: 'hmk@mcehassan.ac.in', phone: '9886664922' },
  { facultyId: '1-2978389382', name: 'Dr. Kavyasri M N', designation: 'Associate Professor', department: 'CSE', email: 'mnk@mcehassan.ac.in', phone: '9480943883' },
  { facultyId: '1-475640507', name: 'Dr. Sunitha. P', designation: 'Associate Professor', department: 'CSE', email: 'ps@mcehassan.ac.in', phone: '8317362914' },
  { facultyId: '1-738371760', name: 'Mr. Vinod A M', designation: 'Assistant Professor', department: 'CSE', email: 'amv@mcehassan.ac.in', phone: '9844099118' },
  { facultyId: '1-44070754955', name: 'Mrs. Ayeesha Siddiqha', designation: 'Assistant Professor', department: 'CSE', email: 'as@mcehassan.ac.in', phone: '8951181548' },
  { facultyId: '1-2193284389', name: 'Mr. Keerthi K S', designation: 'Assistant Professor', department: 'CSE', email: 'kks@mcehassan.ac.in', phone: '9986699771' },
  { facultyId: '1-3304869773', name: 'Mr. Tejonidhi M R', designation: 'Assistant Professor', department: 'CSE', email: 'tmr@mcehassan.ac.in', phone: '9844051956' },
  { facultyId: '1-3241842635', name: 'Mrs. Shobha Chandra K', designation: 'Assistant Professor', department: 'CSE', email: 'ksc@mcehassan.ac.in', phone: '9886894539' },
  { facultyId: '1-7504428206', name: 'Dr. Harshitha S', designation: 'Assistant Professor', department: 'CSE', email: 'sh@mcehassan.ac.in', phone: '8050487592' },
  { facultyId: '1-7504431986', name: 'Mrs. Nithyashree R', designation: 'Assistant Professor', department: 'CSE', email: 'rn@mcehassan.ac.in', phone: '9743535868' },
  { facultyId: '1-9321615564', name: 'Mrs. Chandana H M', designation: 'Assistant Professor', department: 'CSE', email: 'hmc@mcehassan.ac.in', phone: '9739399866' },
  { facultyId: '1-9321164201', name: 'Mrs. Nayana R', designation: 'Assistant Professor', department: 'CSE', email: 'nay@mcehassan.ac.in', phone: '9008185849' },
  { facultyId: '1-1077178842', name: 'Mrs. Nivyashree R', designation: 'Assistant Professor', department: 'CSE', email: 'rns@mcehassan.ac.in', phone: '9742910271' },
  { facultyId: '1-11066641706', name: 'Mr. Ravi Kumar D', designation: 'Assistant Professor', department: 'CSE', email: 'rd@mcehassan.ac.in', phone: '9686871518' },
  { facultyId: '1-770338650', name: 'M S Prapulla Kumar', designation: 'Assistant Professor', department: 'CSE', email: 'pms@mcehassan.ac.in', phone: '9844990268' },
  { facultyId: '1-471256721', name: 'Mrs. Shruthi K R', designation: 'Assistant Professor', department: 'CSE', email: 'skr@mcehassan.ac.in', phone: '9611247880' },
  { facultyId: '1-43385027521', name: 'Mrs. Monika M M', designation: 'Assistant Professor', department: 'CSE', email: 'mmm@mcehassan.ac.in', phone: '9481756714' },
  { facultyId: '1-46927339082', name: 'Mrs. D.Charitha', designation: 'Assistant Professor', department: 'CSE', email: 'dc@mcehassan.ac.in', phone: '8147009897' },
  { facultyId: '1-46927339103', name: 'Ms. Ananya A', designation: 'Assistant Professor', department: 'CSE', email: 'aa@mcehassan.ac.in', phone: '9448742897' },
  { facultyId: '1-46927339111', name: 'Ms. Bimba Prasad', designation: 'Assistant Professor', department: 'CSE', email: 'bim@mcehassan.ac.in', phone: '9481929788' },
  { facultyId: '1-44715303384', name: 'Mrs. Prakruthi M B', designation: 'Assistant Professor', department: 'CSE', email: 'pmb@mcehassan.ac.in', phone: '8971805650' },
];

// Classrooms & Laboratories
// NOTE: Capacity 65 is a planning assumption, not an officially verified physical room capacity.
const classrooms = [
  { roomId: 'CRB1', roomName: 'CRB1', capacity: 65, roomType: 'classroom', department: 'CSE' },
  { roomId: 'CRB2', roomName: 'CRB2', capacity: 65, roomType: 'classroom', department: 'CSE' },
  { roomId: 'CS305', roomName: 'CS305', capacity: 65, roomType: 'classroom', department: 'CSE' },
  { roomId: 'CSLAB2', roomName: 'CSLAB2', capacity: 65, roomType: 'laboratory', department: 'CSE' },
  { roomId: 'HONEYWELL LAB', roomName: 'HONEYWELL LAB', capacity: 65, roomType: 'laboratory', department: 'CSE' },
];

// Teaching Time Slots: Monday to Saturday (39 teaching periods/week)
// Monday - Friday: 7 periods each (08:30-10:30, 11:00-13:00, 14:00-17:00). Break 10:30-11:00, Lunch 13:00-14:00 (omitted).
// Saturday: 4 periods (08:30-10:30, 11:00-13:00). Break 10:30-11:00 (omitted).
const DAYS_MON_FRI = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const MON_FRI_PERIODS = [
  { startTime: '08:30', endTime: '09:30', slotType: 'teaching' },
  { startTime: '09:30', endTime: '10:30', slotType: 'teaching' },
  { startTime: '11:00', endTime: '12:00', slotType: 'teaching' },
  { startTime: '12:00', endTime: '13:00', slotType: 'teaching' },
  { startTime: '14:00', endTime: '15:00', slotType: 'teaching' },
  { startTime: '15:00', endTime: '16:00', slotType: 'teaching' },
  { startTime: '16:00', endTime: '17:00', slotType: 'teaching' },
];
const SAT_PERIODS = [
  { startTime: '08:30', endTime: '09:30', slotType: 'teaching' },
  { startTime: '09:30', endTime: '10:30', slotType: 'teaching' },
  { startTime: '11:00', endTime: '12:00', slotType: 'teaching' },
  { startTime: '12:00', endTime: '13:00', slotType: 'teaching' },
];

const timeSlots = [];
for (const day of DAYS_MON_FRI) {
  for (const p of MON_FRI_PERIODS) {
    timeSlots.push({ dayOfWeek: day, ...p });
  }
}
for (const p of SAT_PERIODS) {
  timeSlots.push({ dayOfWeek: 'Saturday', ...p });
}

// Semester 5 Subjects
// Mixed L-T-P subjects are represented as separated theory and practical/laboratory records
// because each component requires distinct room types (classroom vs laboratory) and session block sizes.
// 24CS501 (2-2-0): 2 Lecture + 2 Tutorial = 4 periods/week in classroom.
const subjects = [
  // 1a. 24CS501: Finite Automata and Formal Languages (Lecture, 2-0-0)
  // 2 periods/wk, scheduled in a classroom.
  {
    subjectCode: '24CS501',
    courseCode: '24CS501',
    subjectName: 'Finite Automata and Formal Languages (Lecture)',
    department: 'CSE',
    semester: 5,
    subjectType: 'theory',
    periodsPerWeek: 2,
    periodsPerSession: 1,
    requiresLab: false,
    faculty: [],
  },
  // 1b. 24CS501-T: Finite Automata and Formal Languages (Tutorial, 0-2-0)
  // 2 periods/wk, scheduled in a classroom.
  {
    subjectCode: '24CS501-T',
    courseCode: '24CS501',
    subjectName: 'Finite Automata and Formal Languages (Tutorial)',
    department: 'CSE',
    semester: 5,
    subjectType: 'theory',
    periodsPerWeek: 2,
    periodsPerSession: 1,
    requiresLab: false,
    faculty: [],
  },

  // 2. 24CS502: Software Engineering and Project Management (3-0-0)
  {
    subjectCode: '24CS502',
    courseCode: '24CS502',
    subjectName: 'Software Engineering and Project Management',
    department: 'CSE',
    semester: 5,
    subjectType: 'theory',
    periodsPerWeek: 3,
    periodsPerSession: 1,
    requiresLab: false,
    faculty: [],
  },

  // 3. 24CS503: Computer Networks (3-0-2) -> Theory component (3 periods)
  {
    subjectCode: '24CS503',
    courseCode: '24CS503',
    subjectName: 'Computer Networks',
    department: 'CSE',
    semester: 5,
    subjectType: 'theory',
    periodsPerWeek: 3,
    periodsPerSession: 1,
    requiresLab: false,
    faculty: [],
  },
  // 3b. 24CS503 Practical component (2 periods/wk, 2 per session in lab)
  {
    subjectCode: '24CS503-L',
    courseCode: '24CS503',
    subjectName: 'Computer Networks Laboratory',
    department: 'CSE',
    semester: 5,
    subjectType: 'laboratory',
    periodsPerWeek: 2,
    periodsPerSession: 2,
    requiresLab: true,
    faculty: [],
  },

  // 4. 24CS504: Computer Graphics and Visualization (2-0-2) -> Theory component (2 periods)
  {
    subjectCode: '24CS504',
    courseCode: '24CS504',
    subjectName: 'Computer Graphics and Visualization',
    department: 'CSE',
    semester: 5,
    subjectType: 'theory',
    periodsPerWeek: 2,
    periodsPerSession: 1,
    requiresLab: false,
    faculty: [],
  },
  // 4b. 24CS504 Practical component (2 periods/wk, 2 per session in lab)
  {
    subjectCode: '24CS504-L',
    courseCode: '24CS504',
    subjectName: 'Computer Graphics and Visualization Laboratory',
    department: 'CSE',
    semester: 5,
    subjectType: 'laboratory',
    periodsPerWeek: 2,
    periodsPerSession: 2,
    requiresLab: true,
    faculty: [],
  },

  // 5. 24CS505: Web Programming Laboratory (0-0-2)
  {
    subjectCode: '24CS505',
    courseCode: '24CS505',
    subjectName: 'Web Programming Laboratory',
    department: 'CSE',
    semester: 5,
    subjectType: 'laboratory',
    periodsPerWeek: 2,
    periodsPerSession: 2,
    requiresLab: true,
    faculty: [],
  },

  // 6. 24CS562: Data Mining and Warehousing (3-0-0) [Professional Elective]
  {
    subjectCode: '24CS562',
    courseCode: '24CS562',
    subjectName: 'Data Mining and Warehousing',
    department: 'CSE',
    semester: 5,
    subjectType: 'theory',
    periodsPerWeek: 3,
    periodsPerSession: 1,
    requiresLab: false,
    faculty: [],
  },

  // 7. 24CS563: Internet of Things (3-0-0) [Professional Elective]
  {
    subjectCode: '24CS563',
    courseCode: '24CS563',
    subjectName: 'Internet of Things',
    department: 'CSE',
    semester: 5,
    subjectType: 'theory',
    periodsPerWeek: 3,
    periodsPerSession: 1,
    requiresLab: false,
    faculty: [],
  },

  // 8. 24CS507: Mini Project (0-0-2)
  {
    subjectCode: '24CS507',
    courseCode: '24CS507',
    subjectName: 'Mini Project',
    department: 'CSE',
    semester: 5,
    subjectType: 'practical',
    periodsPerWeek: 2,
    periodsPerSession: 2,
    requiresLab: true,
    faculty: [],
  },

  // 9. 24RIP: Research Methodology and IPR (3-0-0)
  {
    subjectCode: '24RIP',
    courseCode: '24RIP',
    subjectName: 'Research Methodology and IPR',
    department: 'CSE',
    semester: 5,
    subjectType: 'theory',
    periodsPerWeek: 3,
    periodsPerSession: 1,
    requiresLab: false,
    faculty: [],
  },

  // 10. 24EVS: Environmental Studies (0-0-2)
  // Practical activity subject conducted in a normal classroom (requiresLab: false).
  {
    subjectCode: '24EVS',
    courseCode: '24EVS',
    subjectName: 'Environmental Studies',
    department: 'CSE',
    semester: 5,
    subjectType: 'practical',
    periodsPerWeek: 2,
    periodsPerSession: 2,
    requiresLab: false,
    faculty: [],
  },
];

module.exports = {
  sections,
  faculty,
  classrooms,
  timeSlots,
  subjects,
};

