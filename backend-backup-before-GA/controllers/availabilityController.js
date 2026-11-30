const FacultyAvailability = require('../models/FacultyAvailability');
const Faculty = require('../models/Faculty');
const createCrudController = require('../utils/crudFactory');
const AppError = require('../utils/AppError');
const { OBJECT_ID_REGEX } = require('../utils/constants');

// Faculty availability CRUD.
module.exports = createCrudController({
  Model: FacultyAvailability,
  resourceName: 'Faculty availability',
  createFields: ['faculty', 'dayOfWeek', 'startTime', 'endTime', 'status'],
  immutableFields: ['faculty'], // to move a record to another teacher, delete and re-create it
  filterFields: ['faculty', 'dayOfWeek', 'status'],
  objectIdFilterFields: ['faculty'],
  populate: [{ path: 'faculty', select: 'facultyId name department' }],
  sort: { dayOfWeek: 1, startTime: 1 },

  beforeSave: async (data, doc) => {
    if (doc) return; // faculty cannot change on update, so nothing to check
    if (typeof data.faculty !== 'string' || !OBJECT_ID_REGEX.test(data.faculty)) {
      throw new AppError('faculty must be a valid faculty _id', 400);
    }
    if (!(await Faculty.exists({ _id: data.faculty }))) {
      throw new AppError('Faculty not found', 404);
    }
  },
});
