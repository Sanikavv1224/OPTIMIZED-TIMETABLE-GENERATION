const Faculty = require('../models/Faculty');
const Subject = require('../models/Subject');
const Timetable = require('../models/Timetable');
const FacultyAvailability = require('../models/FacultyAvailability');
const createCrudController = require('../utils/crudFactory');

// Faculty CRUD. The generic handlers come from crudFactory; only the rules specific
// to faculty are described here.
module.exports = createCrudController({
  Model: Faculty,
  resourceName: 'Faculty',
  createFields: ['facultyId', 'name', 'department', 'email', 'designation', 'phone'],
  immutableFields: ['facultyId'], // the business id can never change
  filterFields: ['department', 'designation'],
  sort: { facultyId: 1 },

  // A teacher who is still used elsewhere cannot be deleted (keeps references valid).
  checkBeforeDelete: async (doc) => {
    if (await Subject.exists({ faculty: doc._id })) {
      return 'Cannot delete: this faculty member is assigned to one or more subjects. Remove them from the subjects first.';
    }
    if (await Timetable.exists({ faculty: doc._id })) {
      return 'Cannot delete: this faculty member appears in the timetable. Remove those timetable entries first.';
    }
    return null;
  },

  // Their availability records are meaningless without them, so remove them too.
  afterDelete: async (doc) => {
    await FacultyAvailability.deleteMany({ faculty: doc._id });
  },
});
