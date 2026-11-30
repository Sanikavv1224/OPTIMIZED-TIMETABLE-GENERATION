// Describes each manageable record type for <ResourceManager>. Every resource below exists in the
// backend (see backend/server.js):  /api/faculty, /api/sections, /api/subjects, /api/classrooms,
// /api/timeslots, /api/availability  - all with GET, POST, PATCH and DELETE.
//
// Field options:
//   immutable  - can be typed when creating, but the backend refuses to change it later
//   type       - text | email | number | time | select | checks | checkbox | tags
import { Badge } from '../components/ui/index.js';
import { DAY_ORDER, ROOM_TYPE_LABELS } from '../utils/format.js';

const dayOptions = DAY_ORDER.map((d) => ({ value: d, label: d }));

export const facultyConfig = {
  key: 'faculty',
  resource: 'faculty',
  title: 'Faculty',
  singular: 'Faculty member',
  description: 'Teachers who can be assigned to subjects.',
  fields: [
    { name: 'facultyId', label: 'Faculty ID', type: 'text', required: true, immutable: true, placeholder: 'F001' },
    { name: 'name', label: 'Name', type: 'text', required: true },
    { name: 'department', label: 'Department', type: 'text', required: true, placeholder: 'CSE' },
    { name: 'email', label: 'Email', type: 'email', required: true },
    { name: 'designation', label: 'Designation (optional)', type: 'text', full: true },
  ],
  columns: [
    { header: 'ID', render: (r) => <strong>{r.facultyId}</strong> },
    { header: 'Name', render: (r) => r.name },
    { header: 'Department', render: (r) => r.department },
    { header: 'Email', render: (r) => r.email },
    { header: 'Designation', render: (r) => r.designation || '-' },
  ],
  toForm: (r) => ({ facultyId: r.facultyId, name: r.name, department: r.department, email: r.email, designation: r.designation || '' }),
  label: (r) => `${r.name} (${r.facultyId})`,
  searchText: (r) => `${r.facultyId} ${r.name} ${r.department} ${r.email}`,
};

export const sectionConfig = {
  key: 'sections',
  resource: 'sections',
  title: 'Sections',
  singular: 'Section',
  description: 'Groups of students that attend classes together. A section studies every subject of its department and semester.',
  fields: [
    { name: 'sectionId', label: 'Section ID', type: 'text', required: true, immutable: true, placeholder: 'CSE-3A' },
    { name: 'department', label: 'Department', type: 'text', required: true, placeholder: 'CSE' },
    { name: 'academicYear', label: 'Academic year', type: 'text', required: true, placeholder: '2026-2027' },
    { name: 'semester', label: 'Semester', type: 'number', required: true, min: 1, max: 12 },
    { name: 'sectionName', label: 'Section name', type: 'text', required: true, placeholder: 'A' },
    { name: 'studentCount', label: 'Number of students', type: 'number', required: true, min: 1 },
  ],
  columns: [
    { header: 'ID', render: (r) => <strong>{r.sectionId}</strong> },
    { header: 'Department', render: (r) => r.department },
    { header: 'Year', render: (r) => r.academicYear },
    { header: 'Semester', numeric: true, render: (r) => r.semester },
    { header: 'Section', render: (r) => r.sectionName },
    { header: 'Students', numeric: true, render: (r) => r.studentCount },
  ],
  toForm: (r) => ({ sectionId: r.sectionId, department: r.department, academicYear: r.academicYear, semester: r.semester, sectionName: r.sectionName, studentCount: r.studentCount }),
  label: (r) => r.sectionId,
  searchText: (r) => `${r.sectionId} ${r.department} ${r.academicYear} ${r.sectionName}`,
};

export const subjectConfig = {
  key: 'subjects',
  resource: 'subjects',
  title: 'Subjects',
  singular: 'Subject',
  description: 'Courses with weekly periods and the faculty who can teach them. Practical/laboratory subjects need a laboratory room.',
  lookups: ['faculty'],
  requiredLookups: ['faculty'],
  fields: [
    { name: 'subjectCode', label: 'Subject code', type: 'text', required: true, immutable: true, placeholder: 'CS301' },
    { name: 'subjectName', label: 'Subject name', type: 'text', required: true },
    { name: 'department', label: 'Department', type: 'text', required: true, placeholder: 'CSE' },
    { name: 'semester', label: 'Semester', type: 'number', required: true, min: 1, max: 12 },
    {
      name: 'subjectType',
      label: 'Type',
      type: 'select',
      required: true,
      options: [
        { value: 'theory', label: 'Theory' },
        { value: 'practical', label: 'Practical' },
        { value: 'laboratory', label: 'Laboratory' },
      ],
    },
    { name: 'periodsPerWeek', label: 'Periods per week', type: 'number', required: true, min: 1, hint: 'Must be a multiple of periods per session' },
    { name: 'periodsPerSession', label: 'Periods per session', type: 'number', required: true, min: 1, defaultValue: 1, hint: '1 for theory, usually 2 for a lab' },
    {
      name: 'faculty',
      label: 'Faculty who can teach it',
      type: 'checks',
      required: true,
      options: (lookups) => (lookups.faculty || []).map((f) => ({ value: f._id, label: `${f.name} (${f.facultyId})` })),
    },
    { name: 'requiresLab', label: 'Needs a laboratory room', type: 'checkbox', full: true, hint: 'Always on for practical and laboratory subjects' },
  ],
  // Picking a practical/laboratory type switches "needs a laboratory" on automatically.
  onChange: (form, name, value) => (name === 'subjectType' && value ? { ...form, requiresLab: value !== 'theory' } : form),
  columns: [
    { header: 'Code', render: (r) => <strong>{r.subjectCode}</strong> },
    { header: 'Name', render: (r) => r.subjectName },
    { header: 'Dept / Sem', render: (r) => `${r.department} / ${r.semester}` },
    { header: 'Type', render: (r) => <Badge tone={r.subjectType === 'theory' ? 'info' : 'success'}>{r.subjectType}</Badge> },
    { header: 'Periods', render: (r) => `${r.periodsPerWeek} per week (${r.periodsPerSession} per session)` },
    { header: 'Faculty', render: (r) => (r.faculty || []).map((f) => f.name).join(', ') || '-' },
  ],
  toForm: (r) => ({
    subjectCode: r.subjectCode,
    subjectName: r.subjectName,
    department: r.department,
    semester: r.semester,
    subjectType: r.subjectType,
    periodsPerWeek: r.periodsPerWeek,
    periodsPerSession: r.periodsPerSession,
    faculty: (r.faculty || []).map((f) => f._id),
    requiresLab: !!r.requiresLab,
  }),
  label: (r) => `${r.subjectName} (${r.subjectCode})`,
  searchText: (r) => `${r.subjectCode} ${r.subjectName} ${r.department} ${r.subjectType}`,
};

export const classroomConfig = {
  key: 'classrooms',
  resource: 'classrooms',
  title: 'Classrooms & laboratories',
  singular: 'Classroom',
  description: 'Rooms where classes are held. Laboratory rooms are used for practical/laboratory subjects, other rooms for theory.',
  fields: [
    { name: 'roomId', label: 'Room ID', type: 'text', required: true, immutable: true, placeholder: 'CR101' },
    { name: 'roomName', label: 'Room name', type: 'text', required: true, placeholder: 'Classroom 101' },
    { name: 'capacity', label: 'Capacity (seats)', type: 'number', required: true, min: 1 },
    {
      name: 'roomType',
      label: 'Room type',
      type: 'select',
      required: true,
      options: Object.entries(ROOM_TYPE_LABELS).map(([value, label]) => ({ value, label })),
    },
    { name: 'department', label: 'Department (optional)', type: 'text' },
    { name: 'facilities', label: 'Facilities (optional)', type: 'tags', placeholder: 'projector, AC', hint: 'Separate with commas' },
  ],
  columns: [
    { header: 'ID', render: (r) => <strong>{r.roomId}</strong> },
    { header: 'Name', render: (r) => r.roomName },
    { header: 'Type', render: (r) => <Badge tone={r.roomType === 'laboratory' ? 'success' : 'info'}>{ROOM_TYPE_LABELS[r.roomType] || r.roomType}</Badge> },
    { header: 'Capacity', numeric: true, render: (r) => r.capacity },
    { header: 'Department', render: (r) => r.department || '-' },
    { header: 'Facilities', render: (r) => (r.facilities || []).join(', ') || '-' },
  ],
  toForm: (r) => ({ roomId: r.roomId, roomName: r.roomName, capacity: r.capacity, roomType: r.roomType, department: r.department || '', facilities: (r.facilities || []).join(', ') }),
  label: (r) => `${r.roomName} (${r.roomId})`,
  searchText: (r) => `${r.roomId} ${r.roomName} ${r.roomType} ${r.department || ''}`,
};

export const timeSlotConfig = {
  key: 'timeslots',
  resource: 'timeslots',
  title: 'Time slots',
  singular: 'Time slot',
  description: 'The weekly grid. Days and periods that have a "teaching" slot are the only ones used for classes. Breaks are never scheduled. A slot already used by the timetable cannot be changed.',
  fields: [
    { name: 'dayOfWeek', label: 'Day', type: 'select', required: true, options: dayOptions },
    {
      name: 'slotType',
      label: 'Slot type',
      type: 'select',
      required: true,
      defaultValue: 'teaching',
      options: [
        { value: 'teaching', label: 'Teaching' },
        { value: 'break', label: 'Break' },
        { value: 'lunch', label: 'Lunch' },
      ],
    },
    { name: 'startTime', label: 'Start time', type: 'time', required: true },
    { name: 'endTime', label: 'End time', type: 'time', required: true },
  ],
  columns: [
    { header: 'Day', render: (r) => <strong>{r.dayOfWeek}</strong> },
    { header: 'Start', render: (r) => r.startTime },
    { header: 'End', render: (r) => r.endTime },
    { header: 'Type', render: (r) => <Badge tone={r.slotType === 'teaching' ? 'info' : 'warning'}>{r.slotType}</Badge> },
  ],
  toForm: (r) => ({ dayOfWeek: r.dayOfWeek, slotType: r.slotType || 'teaching', startTime: r.startTime, endTime: r.endTime }),
  label: (r) => `${r.dayOfWeek} ${r.startTime}-${r.endTime}`,
  searchText: (r) => `${r.dayOfWeek} ${r.startTime} ${r.endTime} ${r.slotType}`,
};

export const availabilityConfig = {
  key: 'availability',
  resource: 'availability',
  title: 'Faculty availability',
  singular: 'Availability rule',
  description:
    'All 27 MCE CSE faculty members are available across all 39 weekly teaching periods by default. An empty collection indicates full availability. Only explicitly configured unavailable restrictions are stored in MongoDB.',
  lookups: ['faculty'],
  requiredLookups: ['faculty'],
  fields: [
    {
      name: 'faculty',
      label: 'Faculty member',
      type: 'select',
      required: true,
      immutable: true,
      full: true,
      options: (lookups) => (lookups.faculty || []).map((f) => ({ value: f._id, label: `${f.name} (${f.facultyId})` })),
    },
    { name: 'dayOfWeek', label: 'Day', type: 'select', required: true, options: dayOptions },
    {
      name: 'status',
      label: 'Status',
      type: 'select',
      required: true,
      defaultValue: 'available',
      options: [
        { value: 'available', label: 'Available' },
        { value: 'unavailable', label: 'Unavailable' },
      ],
    },
    { name: 'startTime', label: 'From', type: 'time', required: true },
    { name: 'endTime', label: 'To', type: 'time', required: true },
  ],
  columns: [
    { header: 'Faculty', render: (r) => <strong>{r.faculty ? r.faculty.name : '-'}</strong> },
    { header: 'Day', render: (r) => r.dayOfWeek },
    { header: 'From', render: (r) => r.startTime },
    { header: 'To', render: (r) => r.endTime },
    { header: 'Status', render: (r) => <Badge tone={r.status === 'available' ? 'success' : 'danger'}>{r.status}</Badge> },
  ],
  toForm: (r) => ({ faculty: r.faculty ? r.faculty._id : '', dayOfWeek: r.dayOfWeek, status: r.status, startTime: r.startTime, endTime: r.endTime }),
  label: (r) => `${r.faculty ? r.faculty.name : 'Faculty'} - ${r.dayOfWeek} ${r.startTime}-${r.endTime}`,
  searchText: (r) => `${r.faculty ? r.faculty.name : ''} ${r.dayOfWeek} ${r.status}`,
};

export const RESOURCE_TABS = [sectionConfig, subjectConfig, facultyConfig, classroomConfig, timeSlotConfig, availabilityConfig];
