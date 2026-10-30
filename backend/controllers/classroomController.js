const Classroom = require('../models/Classroom');
const Timetable = require('../models/Timetable');
const UtilizationResult = require('../models/UtilizationResult');
const createCrudController = require('../utils/crudFactory');

// Classroom CRUD.
// Note: if you reduce capacity or change roomType after a timetable exists, run
// GET /api/timetable/validate to check that the timetable is still valid.
module.exports = createCrudController({
  Model: Classroom,
  resourceName: 'Classroom',
  createFields: ['roomId', 'roomName', 'capacity', 'roomType', 'department', 'facilities'],
  immutableFields: ['roomId'],
  filterFields: ['roomType', 'department'],
  sort: { roomId: 1 },

  checkBeforeDelete: async (doc) => {
    if (await Timetable.exists({ classroom: doc._id })) {
      return 'Cannot delete: this classroom is used in the timetable. Delete those entries first.';
    }
    return null;
  },

  // Saved utilization snapshots of a deleted room are no longer meaningful.
  afterDelete: async (doc) => {
    await UtilizationResult.deleteMany({ classroom: doc._id });
  },
});
