const Timetable = require('../models/Timetable');
const Section = require('../models/Section');
const Subject = require('../models/Subject');
const Faculty = require('../models/Faculty');
const Classroom = require('../models/Classroom');
const TimeSlot = require('../models/TimeSlot');
const FacultyAvailability = require('../models/FacultyAvailability');

const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { DAYS, TIME_REGEX, OBJECT_ID_REGEX } = require('../utils/constants');
const { validateEntry, auditTimetable, CLASH_TYPES } = require('../services/constraintValidator');
const {
  generateTimetable,
  HARD_CONSTRAINTS,
  OPTIMIZATION_OBJECTIVES,
} = require('../services/timetableGenerator');

const ENTRY_FIELDS = ['section', 'subject', 'faculty', 'classroom', 'dayOfWeek', 'startTime', 'endTime'];
const REF_FIELDS = ['section', 'subject', 'faculty', 'classroom'];

// What we show for each reference when listing timetable entries.
const POPULATE = [
  { path: 'section', select: 'sectionId sectionName semester studentCount' },
  { path: 'subject', select: 'subjectCode subjectName subjectType' },
  { path: 'faculty', select: 'facultyId name' },
  { path: 'classroom', select: 'roomId roomName roomType capacity' },
];

const populateAll = (query) => {
  POPULATE.forEach((p) => query.populate(p));
  return query;
};

// ---- request checking -------------------------------------------------------

// Checks the shape of a manual-entry body. For create, every field is required.
function checkEntryBody(body, requireAll) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError('Request body must be a JSON object', 400);
  }
  const keys = Object.keys(body);
  const unknown = keys.filter((k) => !ENTRY_FIELDS.includes(k));
  if (unknown.length) {
    throw new AppError(`Unknown field(s): ${unknown.join(', ')}. Allowed: ${ENTRY_FIELDS.join(', ')}`, 400);
  }
  if (!requireAll && keys.length === 0) {
    throw new AppError('Request body is empty - nothing to update', 400);
  }
  if (requireAll) {
    const missing = ENTRY_FIELDS.filter((f) => body[f] === undefined);
    if (missing.length) throw new AppError(`Missing required field(s): ${missing.join(', ')}`, 400);
  }
  for (const f of REF_FIELDS) {
    if (body[f] !== undefined && !(typeof body[f] === 'string' && OBJECT_ID_REGEX.test(body[f]))) {
      throw new AppError(`${f} must be a valid MongoDB ObjectId string`, 400);
    }
  }
  if (body.dayOfWeek !== undefined && !DAYS.includes(body.dayOfWeek)) {
    throw new AppError(`dayOfWeek must be one of: ${DAYS.join(', ')}`, 400);
  }
  for (const f of ['startTime', 'endTime']) {
    if (body[f] !== undefined && !(typeof body[f] === 'string' && TIME_REGEX.test(body[f]))) {
      throw new AppError(`${f} must be in 24-hour HH:mm format, e.g. 09:00`, 400);
    }
  }
  if (body.startTime !== undefined && body.endTime !== undefined && body.endTime <= body.startTime) {
    throw new AppError('endTime must be later than startTime', 400);
  }
}

// Loads everything needed and runs ALL hard-constraint checks for one entry.
// `data` holds string ids; `ignoreId` is the entry being edited (so it does not clash with itself).
async function assertEntryIsValid(data, ignoreId) {
  const [section, subject, faculty, classroom] = await Promise.all([
    Section.findById(data.section).lean(),
    Subject.findById(data.subject).lean(),
    Faculty.findById(data.faculty).lean(),
    Classroom.findById(data.classroom).lean(),
  ]);
  if (!section) throw new AppError('Section not found', 404);
  if (!subject) throw new AppError('Subject not found', 404);
  if (!faculty) throw new AppError('Faculty not found', 404);
  if (!classroom) throw new AppError('Classroom not found', 404);

  const [timeSlots, availabilityRecords, existingEntries] = await Promise.all([
    TimeSlot.find().lean(),
    FacultyAvailability.find({ faculty: data.faculty }).lean(),
    // Everything that could clash: all of this section's entries (also needed for the weekly
    // limit), plus this faculty's / this room's entries on the same day.
    Timetable.find({
      $or: [
        { section: data.section },
        { dayOfWeek: data.dayOfWeek, faculty: data.faculty },
        { dayOfWeek: data.dayOfWeek, classroom: data.classroom },
      ],
    }).lean(),
  ]);

  const violations = validateEntry({
    entry: { ...data, _id: ignoreId },
    section,
    subject,
    classroom,
    timeSlots,
    availabilityRecords,
    existingEntries,
  });

  if (violations.length) {
    // 409 Conflict for time clashes, 422 for other rule violations.
    const status = violations.some((v) => CLASH_TYPES.includes(v.type)) ? 409 : 422;
    throw new AppError('This timetable entry breaks one or more hard constraints', status, violations);
  }
}

// ---- retrieval --------------------------------------------------------------

// GET /api/timetable?section=&faculty=&classroom=&dayOfWeek=
const getAll = asyncHandler(async (req, res) => {
  const filter = {};
  for (const f of ['section', 'faculty', 'classroom', 'dayOfWeek']) {
    const value = req.query[f];
    if (value === undefined) continue;
    if (typeof value !== 'string') throw new AppError(`Query parameter "${f}" must be a single text value`, 400);
    if (f === 'dayOfWeek') {
      if (!DAYS.includes(value)) throw new AppError(`dayOfWeek must be one of: ${DAYS.join(', ')}`, 400);
    } else if (!OBJECT_ID_REGEX.test(value)) {
      throw new AppError(`Invalid ${f}: not a valid MongoDB ObjectId`, 400);
    }
    filter[f] = value;
  }

  const entries = await populateAll(Timetable.find(filter).limit(5000));
  // Sort Monday..Sunday, then by start time (alphabetical day order would be wrong).
  entries.sort(
    (a, b) => DAYS.indexOf(a.dayOfWeek) - DAYS.indexOf(b.dayOfWeek) || a.startTime.localeCompare(b.startTime)
  );
  res.status(200).json({ success: true, count: entries.length, data: entries });
});

// GET /api/timetable/:id
const getOne = asyncHandler(async (req, res) => {
  const entry = await populateAll(Timetable.findById(req.params.id));
  if (!entry) throw new AppError('Timetable entry not found', 404);
  res.status(200).json({ success: true, data: entry });
});

// ---- manual management ------------------------------------------------------

// POST /api/timetable   (one period; every hard constraint is checked first)
const create = asyncHandler(async (req, res) => {
  checkEntryBody(req.body, true);
  await assertEntryIsValid(req.body, undefined);

  const created = await Timetable.create(req.body);
  const entry = await populateAll(Timetable.findById(created._id));
  res.status(201).json({ success: true, message: 'Timetable entry created', data: entry });
});

// PUT/PATCH /api/timetable/:id   (partial update; the final result is re-validated)
const update = asyncHandler(async (req, res) => {
  checkEntryBody(req.body, false);

  const doc = await Timetable.findById(req.params.id);
  if (!doc) throw new AppError('Timetable entry not found', 404);

  const merged = {};
  for (const f of ENTRY_FIELDS) {
    merged[f] = req.body[f] !== undefined ? req.body[f] : String(doc[f]);
  }
  if (merged.endTime <= merged.startTime) throw new AppError('endTime must be later than startTime', 400);
  await assertEntryIsValid(merged, String(doc._id));

  doc.set(req.body);
  await doc.save();
  const entry = await populateAll(Timetable.findById(doc._id));
  res.status(200).json({ success: true, message: 'Timetable entry updated', data: entry });
});

// DELETE /api/timetable/:id
const remove = asyncHandler(async (req, res) => {
  const doc = await Timetable.findById(req.params.id);
  if (!doc) throw new AppError('Timetable entry not found', 404);
  await doc.deleteOne();
  res.status(200).json({ success: true, message: 'Timetable entry deleted' });
});

// DELETE /api/timetable?confirm=true            -> deletes the WHOLE timetable
// DELETE /api/timetable?section=<id>&confirm=true -> deletes one section's timetable
const removeMany = asyncHandler(async (req, res) => {
  if (req.query.confirm !== 'true') {
    throw new AppError('This deletes many entries. Add ?confirm=true to proceed.', 400);
  }
  const filter = {};
  if (req.query.section !== undefined) {
    if (typeof req.query.section !== 'string' || !OBJECT_ID_REGEX.test(req.query.section)) {
      throw new AppError('Invalid section: not a valid MongoDB ObjectId', 400);
    }
    filter.section = req.query.section;
  }
  const result = await Timetable.deleteMany(filter);
  res.status(200).json({ success: true, message: 'Timetable entries deleted', deletedCount: result.deletedCount });
});

// ---- generation -------------------------------------------------------------

// POST /api/timetable/generate
// Body (all optional):
//   { "strategy": "greedy", "sectionIds": ["<section _id>", ...],
//     "replaceExisting": false, "dryRun": false }
const generate = asyncHandler(async (req, res) => {
  const body = req.body || {};
  if (typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError('Request body must be a JSON object', 400);
  }
  const allowed = ['strategy', 'sectionIds', 'replaceExisting', 'dryRun'];
  const unknown = Object.keys(body).filter((k) => !allowed.includes(k));
  if (unknown.length) throw new AppError(`Unknown option(s): ${unknown.join(', ')}. Allowed: ${allowed.join(', ')}`, 400);

  const strategy = body.strategy === undefined ? 'greedy' : body.strategy;
  const replaceExisting = body.replaceExisting === undefined ? false : body.replaceExisting;
  const dryRun = body.dryRun === undefined ? false : body.dryRun;
  if (typeof strategy !== 'string') throw new AppError('strategy must be a string', 400);
  if (typeof replaceExisting !== 'boolean') throw new AppError('replaceExisting must be true or false', 400);
  if (typeof dryRun !== 'boolean') throw new AppError('dryRun must be true or false', 400);

  let sectionIds = body.sectionIds;
  if (sectionIds !== undefined) {
    if (!Array.isArray(sectionIds) || sectionIds.length === 0 ||
        sectionIds.some((id) => typeof id !== 'string' || !OBJECT_ID_REGEX.test(id))) {
      throw new AppError('sectionIds must be a non-empty array of valid section _id values', 400);
    }
  }

  // Load all data (plain objects, so the services stay database-free).
  const [allSections, subjects, classrooms, timeSlots, availability, existing] = await Promise.all([
    Section.find().lean(),
    Subject.find().lean(),
    Classroom.find().lean(),
    TimeSlot.find().lean(),
    FacultyAvailability.find().lean(),
    Timetable.find().lean(),
  ]);

  const sections = sectionIds
    ? allSections.filter((s) => sectionIds.includes(String(s._id)))
    : allSections;
  if (sectionIds && sections.length !== new Set(sectionIds).size) {
    throw new AppError('One or more sectionIds do not exist', 404);
  }
  if (sections.length === 0) throw new AppError('There are no sections to generate a timetable for. Create sections first.', 400);
  if (!timeSlots.some((s) => (s.slotType || 'teaching') === 'teaching')) {
    throw new AppError('There are no teaching time slots. Create time slots first.', 400);
  }
  if (classrooms.length === 0) throw new AppError('There are no classrooms. Create classrooms first.', 400);

  // Existing entries of the sections we are about to generate.
  const targetIds = new Set(sections.map((s) => String(s._id)));
  const existingForTargets = existing.filter((e) => targetIds.has(String(e.section)));
  if (existingForTargets.length > 0 && !replaceExisting) {
    throw new AppError(
      `${existingForTargets.length} timetable entries already exist for these sections. ` +
        'Send "replaceExisting": true to replace them, or "dryRun": true to preview.',
      409
    );
  }
  // Entries of OTHER sections stay as they are and must be respected (faculty/room clashes).
  const fixedEntries = existing.filter((e) => !targetIds.has(String(e.section)));

  let result;
  try {
    result = generateTimetable(
      { sections, allSections, subjects, classrooms, timeSlots, availability, fixedEntries },
      { strategy }
    );
  } catch (err) {
    if (err.code === 'UNKNOWN_STRATEGY') throw new AppError(err.message, 400);
    throw err;
  }

  const response = {
    strategy: result.strategy,
    optimized: result.optimized,
    dryRun,
    stats: result.stats,
    unscheduled: result.unscheduled,
    objectiveMetrics: result.objectiveMetrics,
    validation: result.validation,
    hardConstraints: HARD_CONSTRAINTS,
    optimizationObjectives: OPTIMIZATION_OBJECTIVES,
    note:
      'This timetable satisfies the hard constraints but has NOT been optimized. ' +
      'The "greedy" strategy only builds a valid timetable; no optimization algorithm has been implemented yet.',
  };

  if (dryRun) {
    // Readable preview, nothing is saved.
    const secMap = new Map(allSections.map((s) => [String(s._id), s.sectionId]));
    const subMap = new Map(subjects.map((s) => [String(s._id), s.subjectCode]));
    const facMap = new Map((await Faculty.find().lean()).map((f) => [String(f._id), f.facultyId]));
    const roomMap = new Map(classrooms.map((r) => [String(r._id), r.roomId]));
    response.preview = result.entries.map((e) => ({
      sectionId: secMap.get(e.section),
      subjectCode: subMap.get(e.subject),
      facultyId: facMap.get(e.faculty),
      roomId: roomMap.get(e.classroom),
      dayOfWeek: e.dayOfWeek,
      startTime: e.startTime,
      endTime: e.endTime,
    }));
    return res.status(200).json({ success: true, message: 'Dry run complete - nothing was saved', data: response });
  }

  // Save. Remove the temporary generator ids first.
  const docs = result.entries.map(({ _id, ...rest }) => rest);
  const targetList = [...targetIds];

  // NOTE: for a bigger system, wrap delete+insert in a MongoDB transaction.
  if (replaceExisting && existingForTargets.length > 0) {
    await Timetable.deleteMany({ section: { $in: targetList } });
  }
  if (docs.length > 0) {
    try {
      await Timetable.insertMany(docs);
    } catch (err) {
      // Do not leave a half-saved timetable behind.
      await Timetable.deleteMany({ section: { $in: targetList } });
      throw err;
    }
  }

  res.status(docs.length > 0 ? 201 : 200).json({
    success: true,
    message:
      docs.length > 0
        ? `Timetable generated: ${docs.length} periods saved`
        : 'No periods could be scheduled - see "unscheduled" for the reasons',
    data: response,
  });
});

// ---- verification -----------------------------------------------------------

// GET /api/timetable/validate
// Re-checks the whole saved timetable against every hard constraint and reports any
// section/subject that has fewer periods than periodsPerWeek.
const validateAll = asyncHandler(async (req, res) => {
  const [entries, sections, subjects, classrooms, timeSlots, availability] = await Promise.all([
    Timetable.find().lean(),
    Section.find().lean(),
    Subject.find().lean(),
    Classroom.find().lean(),
    TimeSlot.find().lean(),
    FacultyAvailability.find().lean(),
  ]);

  const audit = auditTimetable({ entries, sections, subjects, classrooms, timeSlots, availability });
  res.status(200).json({
    success: true,
    data: {
      totalEntries: entries.length,
      isValid: audit.isValid,
      isComplete: audit.isComplete,
      violationCount: audit.violations.length,
      violations: audit.violations,
      shortfalls: audit.shortfalls,
    },
  });
});

module.exports = { getAll, getOne, create, update, remove, removeMany, generate, validateAll };
