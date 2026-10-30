const Classroom = require('../models/Classroom');
const TimeSlot = require('../models/TimeSlot');
const Timetable = require('../models/Timetable');
const UtilizationResult = require('../models/UtilizationResult');

const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { OBJECT_ID_REGEX } = require('../utils/constants');
const { calculateUtilization } = require('../services/utilizationCalculator');

// Loads data and runs the calculator. Optionally limited to one classroom (?classroom=<_id>).
async function compute(classroomId) {
  if (classroomId !== undefined) {
    if (typeof classroomId !== 'string' || !OBJECT_ID_REGEX.test(classroomId)) {
      throw new AppError('Invalid classroom: not a valid MongoDB ObjectId', 400);
    }
    if (!(await Classroom.exists({ _id: classroomId }))) {
      throw new AppError('Classroom not found', 404);
    }
  }
  const [classrooms, timeSlots, timetableEntries] = await Promise.all([
    Classroom.find(classroomId ? { _id: classroomId } : {}).sort({ roomId: 1 }).lean(),
    TimeSlot.find().lean(),
    Timetable.find().lean(),
  ]);
  return calculateUtilization({ classrooms, timeSlots, timetableEntries });
}

// GET /api/utilization[?classroom=<_id>]
// Calculates utilization right now from the current timetable. Nothing is saved.
const getReport = asyncHandler(async (req, res) => {
  const report = await compute(req.query.classroom);
  res.status(200).json({ success: true, data: report });
});

// POST /api/utilization/evaluate[?classroom=<_id>]
// Same calculation, but ALSO saves one UtilizationResult per classroom (a snapshot).
const evaluateAndSave = asyncHandler(async (req, res) => {
  const report = await compute(req.query.classroom);
  const evaluationDate = new Date();

  const docs = report.results.map((r) => ({
    classroom: r.classroom,
    totalAvailablePeriods: r.totalAvailablePeriods,
    occupiedPeriods: r.occupiedPeriods,
    utilizationPercentage: r.utilizationPercentage,
    evaluationDate,
  }));
  if (docs.length > 0) await UtilizationResult.insertMany(docs);

  res.status(201).json({
    success: true,
    message: `${docs.length} utilization result(s) saved`,
    data: report,
  });
});

// GET /api/utilization/history[?classroom=<_id>&limit=50]
// Previously saved snapshots, newest first.
const getHistory = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.classroom !== undefined) {
    if (typeof req.query.classroom !== 'string' || !OBJECT_ID_REGEX.test(req.query.classroom)) {
      throw new AppError('Invalid classroom: not a valid MongoDB ObjectId', 400);
    }
    filter.classroom = req.query.classroom;
  }
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 500);

  const results = await UtilizationResult.find(filter)
    .sort({ evaluationDate: -1 })
    .limit(limit)
    .populate('classroom', 'roomId roomName roomType capacity');

  res.status(200).json({ success: true, count: results.length, data: results });
});

module.exports = { getReport, evaluateAndSave, getHistory };
