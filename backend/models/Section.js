const mongoose = require('mongoose');
const { isInteger } = require('../utils/constants');

// SECTION - a group of students that attends classes together (e.g. "CSE 3rd sem, Section A").
// Referenced by: Timetable.section
// A section is linked to subjects through (department + semester): every Subject with the
// same department and semester is taught to the section. No extra join table is needed.
const sectionSchema = new mongoose.Schema(
  {
    sectionId: {
      type: String,
      required: [true, 'sectionId is required'],
      unique: true, // e.g. "CSE-3A"
      trim: true,
      uppercase: true,
      immutable: true,
    },
    department: {
      type: String,
      required: [true, 'department is required'],
      trim: true,
    },
    // Free text such as "2026-2027" (or "2nd year" if you prefer).
    academicYear: {
      type: String,
      required: [true, 'academicYear is required'],
      trim: true,
    },
    semester: {
      type: Number,
      required: [true, 'semester is required'],
      min: [1, 'semester must be at least 1'],
      max: [12, 'semester must be at most 12'],
      validate: isInteger,
    },
    sectionName: {
      type: String,
      required: [true, 'sectionName is required'],
      trim: true,
    },
    studentCount: {
      type: Number,
      required: [true, 'studentCount is required'],
      min: [1, 'studentCount must be at least 1'],
      validate: isInteger,
    },
  },
  { timestamps: true }
);

// The same section cannot be entered twice.
sectionSchema.index(
  { department: 1, academicYear: 1, semester: 1, sectionName: 1 },
  { unique: true }
);

module.exports = mongoose.model('Section', sectionSchema);
