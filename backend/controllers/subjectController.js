const Subject = require('../models/Subject');
const Faculty = require('../models/Faculty');
const Timetable = require('../models/Timetable');
const createCrudController = require('../utils/crudFactory');
const AppError = require('../utils/AppError');
const { OBJECT_ID_REGEX } = require('../utils/constants');

// Subject CRUD.
module.exports = createCrudController({
  Model: Subject,
  resourceName: 'Subject',
  createFields: [
    'subjectCode',
    'courseCode',
    'subjectName',
    'department',
    'semester',
    'subjectType',
    'periodsPerWeek',
    'periodsPerSession',
    'faculty',
    'requiresLab',
  ],
  immutableFields: ['subjectCode'],
  filterFields: ['department', 'semester', 'subjectType'],
  populate: [{ path: 'faculty', select: 'facultyId name department' }],
  sort: { subjectCode: 1 },

  // Make sure every referenced faculty id is well-formed and really exists.
 beforeSave: async (data) => {
  if (data.faculty === undefined) return;

  if (!Array.isArray(data.faculty)) {
    throw new AppError('faculty must be an array of faculty _id values', 400);
  }

  const bad = data.faculty.filter(
    (id) => typeof id !== 'string' || !OBJECT_ID_REGEX.test(id)
  );

  if (bad.length) {
    throw new AppError('faculty contains an invalid ObjectId', 400);
  }

  const unique = [...new Set(data.faculty)];

  if (unique.length !== data.faculty.length) {
    throw new AppError('faculty must not contain duplicate faculty ids', 400);
  }

  const found = await Faculty.countDocuments({ _id: { $in: unique } });

  if (found !== unique.length) {
    throw new AppError('One or more faculty ids do not exist', 400);
  }
},

  checkBeforeDelete: async (doc) => {
    if (await Timetable.exists({ subject: doc._id })) {
      return 'Cannot delete: this subject has timetable entries. Delete them first.';
    }
    return null;
  },
});
