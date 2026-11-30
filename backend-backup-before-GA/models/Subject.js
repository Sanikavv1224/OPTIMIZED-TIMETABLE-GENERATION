const mongoose = require('mongoose');
const { SUBJECT_TYPES, isInteger } = require('../utils/constants');

// SUBJECT - a course taught to sections of the same department + semester.
// References: Faculty (one or more teachers who can teach it)
// Referenced by: Timetable.subject
const subjectSchema = new mongoose.Schema(
  {
    subjectCode: {
      type: String,
      required: [true, 'subjectCode is required'],
      unique: true, // e.g. "CS301"
      trim: true,
      uppercase: true,
      immutable: true,
    },
    subjectName: {
      type: String,
      required: [true, 'subjectName is required'],
      trim: true,
    },
    department: {
      type: String,
      required: [true, 'department is required'],
      trim: true,
    },
    semester: {
      type: Number,
      required: [true, 'semester is required'],
      min: [1, 'semester must be at least 1'],
      max: [12, 'semester must be at most 12'],
      validate: isInteger,
    },
    subjectType: {
      type: String,
      required: [true, 'subjectType is required'],
      enum: {
        values: SUBJECT_TYPES,
        message: 'subjectType must be one of: ' + SUBJECT_TYPES.join(', '),
      },
    },
    // How many one-period lessons the subject needs in a week (e.g. 4).
    periodsPerWeek: {
      type: Number,
      required: [true, 'periodsPerWeek is required'],
      min: [1, 'periodsPerWeek must be at least 1'],
      max: [40, 'periodsPerWeek is unrealistically large'],
      validate: isInteger,
    },
    // How many back-to-back periods make ONE session (1 for theory, usually 2 for a lab).
    periodsPerSession: {
      type: Number,
      default: 1,
      min: [1, 'periodsPerSession must be at least 1'],
      max: [6, 'periodsPerSession is unrealistically large'],
      validate: isInteger,
    },
    // One or more teachers who may teach this subject.
    faculty: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Faculty' }],
      validate: {
        validator: (arr) =>
          Array.isArray(arr) &&
          arr.length > 0 &&
          new Set(arr.map(String)).size === arr.length,
        message: 'faculty must contain at least one faculty id, with no duplicates',
      },
    },
    // Does this subject need a laboratory room? Defaults to true for practical/laboratory subjects.
    requiresLab: {
      type: Boolean,
      default: function () {
        return this.subjectType !== 'theory';
      },
    },
  },
  { timestamps: true }
);

// Cross-field rules.
subjectSchema.pre('validate', async function () {
  if (this.periodsPerWeek && this.periodsPerSession) {
    if (this.periodsPerWeek % this.periodsPerSession !== 0) {
      this.invalidate(
        'periodsPerSession',
        'periodsPerWeek must be an exact multiple of periodsPerSession',
        this.periodsPerSession
      );
    }
  }
  if (this.subjectType && this.subjectType !== 'theory' && this.requiresLab === false) {
    this.invalidate(
      'requiresLab',
      'practical/laboratory subjects must have requiresLab = true',
      this.requiresLab
    );
  }
});

subjectSchema.index({ department: 1, semester: 1 });
subjectSchema.index({ faculty: 1 });

module.exports = mongoose.model('Subject', subjectSchema);
