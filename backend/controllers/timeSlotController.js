const TimeSlot = require('../models/TimeSlot');
const Timetable = require('../models/Timetable');
const createCrudController = require('../utils/crudFactory');
const AppError = require('../utils/AppError');

// Is any timetable entry using this exact slot?
const slotInUse = (slot) =>
  Timetable.exists({
    dayOfWeek: slot.dayOfWeek,
    startTime: slot.startTime,
    endTime: slot.endTime,
  });

// Time slot CRUD. (Overlap and endTime > startTime checks live in the TimeSlot model.)
module.exports = createCrudController({
  Model: TimeSlot,
  resourceName: 'Time slot',
  createFields: ['dayOfWeek', 'startTime', 'endTime', 'slotType'],
  filterFields: ['dayOfWeek', 'slotType'],
  sort: { dayOfWeek: 1, startTime: 1 },

  // A slot that the timetable already uses cannot be moved or re-typed.
  beforeSave: async (data, doc) => {
    if (!doc) return; // creating
    const changesSlot = ['dayOfWeek', 'startTime', 'endTime', 'slotType'].some(
      (f) => data[f] !== undefined && data[f] !== doc[f]
    );
    if (changesSlot && (await slotInUse(doc))) {
      throw new AppError('Cannot change this time slot: it is used by timetable entries.', 409);
    }
  },

  checkBeforeDelete: async (doc) =>
    (await slotInUse(doc))
      ? 'Cannot delete: this time slot is used by timetable entries.'
      : null,
});
