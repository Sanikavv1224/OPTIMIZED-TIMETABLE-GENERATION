const mongoose = require('mongoose');
const { DAYS, TIME_REGEX } = require('../utils/constants');

// TIMETABLE - ONE PERIOD of ONE class: "Section X has Subject Y with Faculty Z in Room R
// on <day> from <start> to <end>".
// A lab session of 2 periods is stored as 2 consecutive Timetable documents.
//
// References: Section, Subject, Faculty, Classroom
const timetableSchema = new mongoose.Schema(
  {
    section: { type: mongoose.Schema.Types.ObjectId, ref: 'Section', required: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    faculty: { type: mongoose.Schema.Types.ObjectId, ref: 'Faculty', required: true },
    classroom: { type: mongoose.Schema.Types.ObjectId, ref: 'Classroom', required: true },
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
    // Optional student subgroup identifier (e.g. "Group 1", "Group 2", "Group 3").
    // null for standard whole-section classes.
    electiveGroup: {
      type: String,
      default: null,
      trim: true,
    },
    // Optional student enrolment count for subgroup capacity checking.
    studentCount: {
      type: Number,
      default: null,
    },
  },
  { timestamps: true }
);

timetableSchema.pre('validate', async function () {
  if (this.startTime && this.endTime && this.endTime <= this.startTime) {
    this.invalidate('endTime', 'endTime must be later than startTime', this.endTime);
  }
});

// Safety net at the database level:
// - Same section cannot hold two entries with the same electiveGroup (or two regular classes where electiveGroup is null)
//   at the same day and start time.
// - Faculty and classroom uniqueness strictly prevents simultaneous clashes across all sections and semesters.
timetableSchema.index(
  { section: 1, dayOfWeek: 1, startTime: 1, electiveGroup: 1 },
  { unique: true }
);
timetableSchema.index({ faculty: 1, dayOfWeek: 1, startTime: 1 }, { unique: true });
timetableSchema.index({ classroom: 1, dayOfWeek: 1, startTime: 1 }, { unique: true });
timetableSchema.index({ subject: 1 });

module.exports = mongoose.model('Timetable', timetableSchema);
