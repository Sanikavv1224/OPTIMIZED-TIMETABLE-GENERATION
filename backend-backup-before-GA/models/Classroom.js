const mongoose = require('mongoose');
const { ROOM_TYPES, isInteger } = require('../utils/constants');

// CLASSROOM - any room that can hold a class.
// Referenced by: Timetable.classroom, UtilizationResult.classroom
const classroomSchema = new mongoose.Schema(
  {
    roomId: {
      type: String,
      required: [true, 'roomId is required'],
      unique: true, // e.g. "CR101"
      trim: true,
      uppercase: true,
      immutable: true,
    },
    roomName: {
      type: String,
      required: [true, 'roomName is required'],
      trim: true,
    },
    capacity: {
      type: Number,
      required: [true, 'capacity is required'],
      min: [1, 'capacity must be at least 1'],
      validate: isInteger,
    },
    roomType: {
      type: String,
      required: [true, 'roomType is required'],
      enum: {
        values: ROOM_TYPES,
        message: 'roomType must be one of: ' + ROOM_TYPES.join(', '),
      },
    },
    department: { type: String, trim: true }, // optional (informational for now)
    facilities: { type: [String], default: [] }, // optional, e.g. ["projector", "AC"]
  },
  { timestamps: true }
);

classroomSchema.index({ roomType: 1, capacity: 1 });

module.exports = mongoose.model('Classroom', classroomSchema);
