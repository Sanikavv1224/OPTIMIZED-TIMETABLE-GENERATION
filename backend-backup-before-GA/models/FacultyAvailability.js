const mongoose = require('mongoose');
const { DAYS, TIME_REGEX, AVAILABILITY_STATUSES } = require('../utils/constants');

// FACULTY AVAILABILITY - when a teacher can / cannot teach.
// References: Faculty
//
// How the timetable service interprets these records (see constraintValidator.js):
//   1. A faculty member with NO records is available in every teaching slot.
//   2. A slot overlapping any "unavailable" record is blocked.
//   3. If a faculty member has at least one "available" record, they can ONLY teach in
//      slots fully covered by an "available" record (a whitelist).
const facultyAvailabilitySchema = new mongoose.Schema(
  {
    faculty: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Faculty',
      required: [true, 'faculty is required'],
    },
    dayOfWeek: {
      type: String,
      required: [true, 'dayOfWeek is required'],
      enum: { values: DAYS, message: 'dayOfWeek must be one of: ' + DAYS.join(', ') },
    },
    startTime: {
      type: String,
      required: [true, 'startTime is required'],
      match: [TIME_REGEX, 'startTime must be in 24-hour HH:mm format'],
    },
    endTime: {
      type: String,
      required: [true, 'endTime is required'],
      match: [TIME_REGEX, 'endTime must be in 24-hour HH:mm format'],
    },
    status: {
      type: String,
      enum: {
        values: AVAILABILITY_STATUSES,
        message: 'status must be one of: ' + AVAILABILITY_STATUSES.join(', '),
      },
      default: 'available',
    },
  },
  { timestamps: true }
);

facultyAvailabilitySchema.index(
  { faculty: 1, dayOfWeek: 1, startTime: 1, endTime: 1 },
  { unique: true }
);

facultyAvailabilitySchema.pre('validate', async function () {
  if (this.startTime && this.endTime && this.endTime <= this.startTime) {
    this.invalidate('endTime', 'endTime must be later than startTime', this.endTime);
  }
});

module.exports = mongoose.model('FacultyAvailability', facultyAvailabilitySchema);
