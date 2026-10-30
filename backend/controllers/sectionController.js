const Section = require('../models/Section');
const Timetable = require('../models/Timetable');
const createCrudController = require('../utils/crudFactory');

// Section CRUD.
// Note: if you change studentCount after a timetable exists, run GET /api/timetable/validate
// to check that the rooms are still big enough.
module.exports = createCrudController({
  Model: Section,
  resourceName: 'Section',
  createFields: ['sectionId', 'department', 'academicYear', 'semester', 'sectionName', 'studentCount'],
  immutableFields: ['sectionId'],
  filterFields: ['department', 'academicYear', 'semester'],
  sort: { sectionId: 1 },

  checkBeforeDelete: async (doc) => {
    if (await Timetable.exists({ section: doc._id })) {
      return 'Cannot delete: this section has timetable entries. Delete them first (DELETE /api/timetable?section=<id>&confirm=true).';
    }
    return null;
  },
});
