// Turns the sample data into "in-memory documents" that look like database documents,
// so the services can be tested WITHOUT a database. The readable business id doubles as _id.
const sample = require('../seed/sampleData');

function buildDataset(overrides = {}) {
  const faculty = sample.faculty.map((f) => ({ ...f, _id: f.facultyId }));
  const sections = sample.sections.map((s) => ({ ...s, _id: s.sectionId }));
  const classrooms = sample.classrooms.map((r) => ({ ...r, _id: r.roomId }));
  const timeSlots = sample.timeSlots.map((t, i) => ({ ...t, _id: `slot-${i}` }));
  const subjects = sample.subjects.map((s) => {
    const { facultyIds, ...rest } = s;
    return {
      ...rest,
      _id: s.subjectCode,
      faculty: facultyIds,
      requiresLab: s.requiresLab !== undefined ? s.requiresLab : s.subjectType !== 'theory',
    };
  });
  const availability = sample.availability.map((a, i) => {
    const { facultyId, ...rest } = a;
    return { ...rest, _id: `av-${i}`, faculty: facultyId };
  });
  return { faculty, sections, classrooms, timeSlots, subjects, availability, ...overrides };
}

// A deliberately TIGHT variant of the sample data.
function buildTightDataset() {
  const data = buildDataset();

  return {
    ...data,
    classrooms: data.classrooms.filter((r) =>
      ['CR101', 'CR102', 'LAB1'].includes(r._id)
    ),
    timeSlots: data.timeSlots.filter((t) =>
      ['Monday', 'Tuesday', 'Wednesday'].includes(t.dayOfWeek)
    ),
  };
}

module.exports = { buildDataset, buildTightDataset };
