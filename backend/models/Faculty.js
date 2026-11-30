const mongoose = require('mongoose');

// FACULTY - a teacher.
// Referenced by: Subject.faculty, FacultyAvailability.faculty, Timetable.faculty
const facultySchema = new mongoose.Schema(
  {
    facultyId: {
      type: String,
      required: [true, 'facultyId is required'],
      unique: true, // business identifier, e.g. "F001"
      trim: true,
      uppercase: true,
      immutable: true, // cannot be changed after creation
    },
    name: { type: String, required: [true, 'name is required'], trim: true },
    department: {
      type: String,
      required: [true, 'department is required'],
      trim: true,
    },
    email: {
      type: String,
      required: [true, 'email is required'],
      unique: true,
      trim: true,
      lowercase: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'email is not a valid email address'],
    },
    designation: { type: String, trim: true }, // optional
    phone: { type: String, trim: true }, // optional
  },
  { timestamps: true }
);

facultySchema.index({ department: 1 });

module.exports = mongoose.model('Faculty', facultySchema);
