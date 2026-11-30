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
const { validateEntry, auditTimetable, CLASH_TYPES, idOf, isSameSection } = require('../services/constraintValidator');
const {
  generateTimetable,
  HARD_CONSTRAINTS,
  OPTIMIZATION_OBJECTIVES,
} = require('../services/timetableGenerator');

const REQUIRED_ENTRY_FIELDS = ['section', 'subject', 'faculty', 'classroom', 'dayOfWeek', 'startTime', 'endTime'];
const OPTIONAL_ENTRY_FIELDS = ['electiveGroup', 'studentCount'];
const ENTRY_FIELDS = [...REQUIRED_ENTRY_FIELDS, ...OPTIONAL_ENTRY_FIELDS];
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

// Checks the shape of a manual-entry body. For create, every required field must be present.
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
    const missing = REQUIRED_ENTRY_FIELDS.filter((f) => body[f] === undefined);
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
    requireSubjectFaculty: (subject.faculty || []).length > 0,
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

// POST /api/timetable   (one period or bulk array; every hard constraint is checked first)
const create = asyncHandler(async (req, res) => {
  const isBulk = Array.isArray(req.body) || (req.body && Array.isArray(req.body.entries));
  if (isBulk) {
    const rawList = Array.isArray(req.body) ? req.body : req.body.entries;
    const replaceExisting = req.body && req.body.replaceExisting === true;

    if (!Array.isArray(rawList) || rawList.length === 0) {
      throw new AppError('entries must be a non-empty array of timetable period objects', 400);
    }

    for (const item of rawList) {
      checkEntryBody(item, true);
    }

    const targetSectionIds = [...new Set(rawList.map((e) => idOf(e.section)).filter(Boolean))];
    if (replaceExisting && targetSectionIds.length > 0) {
      await Timetable.deleteMany({ section: { $in: targetSectionIds } });
    }

    const inserted = await Timetable.insertMany(rawList);
    return res.status(201).json({
      success: true,
      count: inserted.length,
      message: `${inserted.length} timetable entries saved`,
      data: inserted,
    });
  }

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
//     "replaceExisting": false, "dryRun": false,
//     "facultyAssignments": { "<subject _id>": ["<faculty _id>", ...] } }
//
// facultyAssignments is OPTIONAL.
//   - If provided: each entry restricts WHICH of that subject's pre-assigned faculty
//     the generator may use for this run only. IDs must be a non-empty subset of
//     subject.faculty so that saved entries will pass FACULTY_NOT_ASSIGNED validation.
//   - If omitted: the generator uses each subject's full stored faculty list (default behaviour).
const generate = asyncHandler(async (req, res) => {
  const body = req.body || {};
  if (typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError('Request body must be a JSON object', 400);
  }
  const allowed = [
    'strategy',
    'sectionIds',
    'semester',
    'replaceExisting',
    'dryRun',
    'facultyAssignments',
    'sectionSubjectIds',
    'electiveGroups',
  ];
  const unknown = Object.keys(body).filter((k) => !allowed.includes(k));
  if (unknown.length) {
    throw new AppError(`Unknown option(s): ${unknown.join(', ')}. Allowed: ${allowed.join(', ')}`, 400);
  }

  const strategy = body.strategy === undefined ? 'greedy' : body.strategy;
  const replaceExisting = body.replaceExisting === undefined ? false : body.replaceExisting;
  const dryRun = body.dryRun === undefined ? false : body.dryRun;
  const semester = body.semester;
  if (typeof strategy !== 'string') throw new AppError('strategy must be a string', 400);
  if (typeof replaceExisting !== 'boolean') throw new AppError('replaceExisting must be true or false', 400);
  if (typeof dryRun !== 'boolean') throw new AppError('dryRun must be true or false', 400);
  if (semester !== undefined && semester !== null && isNaN(Number(semester))) {
    throw new AppError('semester must be a valid number or numeric string', 400);
  }

  let sectionIds = body.sectionIds;
  if (sectionIds !== undefined) {
    if (
      !Array.isArray(sectionIds) ||
      sectionIds.length === 0 ||
      sectionIds.some((id) => typeof id !== 'string' || id.trim().length === 0)
    ) {
      throw new AppError('sectionIds must be a non-empty array of valid section _id or sectionId strings', 400);
    }
  }

  // Load all data (plain objects, so the services stay database-free).
  const [allSections, subjects, classrooms, timeSlots, availability, existing, allFaculty] = await Promise.all([
    Section.find().lean(),
    Subject.find().lean(),
    Classroom.find().lean(),
    TimeSlot.find().lean(),
    FacultyAvailability.find().lean(),
    Timetable.find().lean(),
    Faculty.find().lean(),
  ]);

  let candidateSections = allSections;
  if (semester !== undefined && semester !== null) {
    candidateSections = candidateSections.filter((s) => Number(s.semester) === Number(semester));
  }

  const sections = sectionIds
    ? candidateSections.filter((s) =>
        sectionIds.includes(idOf(s._id)) ||
        sectionIds.includes(String(s._id)) ||
        (s.sectionId && sectionIds.includes(String(s.sectionId)))
      )
    : candidateSections;
  if (sectionIds && sections.length !== new Set(sectionIds).size) {
    throw new AppError('One or more sectionIds do not exist', 404);
  }
  if (sections.length === 0) {
    throw new AppError('There are no sections to generate a timetable for. Create sections first.', 400);
  }

  // ---- Optional facultyAssignments override -----------------------------------
  // Supports both:
  // 1. Section-wise: { "<sectionId or section _id>": { "<subjectId or subjectCode>": ["<facultyId or _id>", ...] } }
  // 2. Flat / global legacy format: { "<subjectId or subjectCode>": ["<facultyId or _id>", ...] }
  //
  // Normalizes into canonical sectionFacultyMap:
  //   sectionFacultyMap[secKey][subKey] = [resolvedFacultyIds]
  // And updates in-memory subject.faculty to the union of assigned faculty so general validators succeed.
  // Preserves existing stored faculty data in MongoDB without auto-mutating.
  // Omitting this field (or passing null) keeps each subject's stored faculty list.
  const facultyAssignments = body.facultyAssignments;
  let sectionFacultyMap = null;

  if (facultyAssignments !== undefined && facultyAssignments !== null) {
    if (typeof facultyAssignments !== 'object' || Array.isArray(facultyAssignments)) {
      throw new AppError(
        'facultyAssignments must be a plain object (either section-wise or subject-wise mapping)',
        400
      );
    }

    const resolveFacultyList = (providedIds, subCode, secCode = '') => {
      if (
        !Array.isArray(providedIds) ||
        providedIds.length === 0 ||
        providedIds.some((id) => typeof id !== 'string' || id.trim().length === 0)
      ) {
        throw new AppError(
          `facultyAssignments: faculty array for subject ${subCode} ${secCode ? `(section ${secCode}) ` : ''}must be a non-empty array of valid faculty IDs`,
          400
        );
      }
      if (new Set(providedIds).size !== providedIds.length) {
        throw new AppError(
          `facultyAssignments: duplicate faculty IDs found for subject ${subCode} ${secCode ? `(section ${secCode})` : ''}`,
          400
        );
      }
      const resolved = [];
      const invalid = [];
      for (const fRef of providedIds) {
        const facDoc = allFaculty.find(
          (f) => idOf(f._id) === fRef || String(f._id) === fRef || f.facultyId === fRef
        );
        if (!facDoc) invalid.push(fRef);
        else resolved.push(idOf(facDoc._id));
      }
      if (invalid.length) {
        throw new AppError(
          `facultyAssignments: faculty ID(s) ${invalid.join(', ')} do not exist for subject ${subCode}`,
          400
        );
      }
      return resolved;
    };

    const isKnownSection = (k) =>
      allSections.some((s) => idOf(s._id) === k || String(s._id) === k || s.sectionId === k);

    const hasSectionKeys = Object.keys(facultyAssignments).some((k) => isKnownSection(k));

    const isSectionWise =
      hasSectionKeys ||
      Object.values(facultyAssignments).some(
        (v) => typeof v === 'object' && v !== null && !Array.isArray(v)
      );

    const unionFacultyBySubject = new Map();

    if (isSectionWise) {
      sectionFacultyMap = {};
      for (const [sectionKey, secAssignments] of Object.entries(facultyAssignments)) {
        if (typeof secAssignments !== 'object' || secAssignments === null) {
          continue;
        }
        if (Array.isArray(secAssignments)) {
          if (isKnownSection(sectionKey)) {
            throw new AppError(
              `facultyAssignments for section "${sectionKey}" must be an object mapping subjects to faculty ID arrays, e.g. { "${sectionKey}": { "<subjectCode>": ["<facultyId>"] } }`,
              400
            );
          }
          continue;
        }
        const section = allSections.find(
          (s) => idOf(s._id) === sectionKey || String(s._id) === sectionKey || s.sectionId === sectionKey
        );
        const secId = section ? idOf(section._id) : sectionKey;
        const secCode = section ? section.sectionId : sectionKey;

        const secMap = {};
        for (const [subjectKey, fIds] of Object.entries(secAssignments)) {
          const subject = subjects.find(
            (s) => idOf(s._id) === subjectKey || String(s._id) === subjectKey || s.subjectCode === subjectKey
          );
          if (!subject) {
            if (isKnownSection(subjectKey)) {
              throw new AppError(
                `facultyAssignments: section identifier "${subjectKey}" was provided where a subject identifier was expected in section "${sectionKey}"`,
                400
              );
            }
            throw new AppError(`Subject not found in facultyAssignments: ${subjectKey}`, 404);
          }
          const resolved = resolveFacultyList(fIds, subject.subjectCode, secCode);
          secMap[idOf(subject._id)] = resolved;
          secMap[subject.subjectCode] = resolved;

          if (!unionFacultyBySubject.has(idOf(subject._id))) {
            unionFacultyBySubject.set(idOf(subject._id), new Set());
          }
          resolved.forEach((fId) => unionFacultyBySubject.get(idOf(subject._id)).add(fId));
        }

        sectionFacultyMap[secId] = secMap;
        if (secCode) sectionFacultyMap[secCode] = secMap;
      }
    } else {
      // Flat legacy format: apply across all targeted sections
      sectionFacultyMap = {};
      const flatMap = {};
      for (const [subjectKey, fIds] of Object.entries(facultyAssignments)) {
        const subject = subjects.find(
          (s) => idOf(s._id) === subjectKey || String(s._id) === subjectKey || s.subjectCode === subjectKey
        );
        if (!subject) {
          if (isKnownSection(subjectKey)) {
            throw new AppError(
              `facultyAssignments: "${subjectKey}" is a section identifier, not a subject. For section-wise faculty assignments, nest subjects under the section: { "${subjectKey}": { "<subjectCode>": ["<facultyId>"] } }`,
              400
            );
          }
          throw new AppError(`Subject not found in facultyAssignments: ${subjectKey}`, 404);
        }
        const resolved = resolveFacultyList(fIds, subject.subjectCode);
        flatMap[idOf(subject._id)] = resolved;
        flatMap[subject.subjectCode] = resolved;

        if (!unionFacultyBySubject.has(idOf(subject._id))) {
          unionFacultyBySubject.set(idOf(subject._id), new Set());
        }
        resolved.forEach((fId) => unionFacultyBySubject.get(idOf(subject._id)).add(fId));
      }
      for (const sec of sections) {
        sectionFacultyMap[idOf(sec._id)] = flatMap;
        if (sec.sectionId) sectionFacultyMap[sec.sectionId] = flatMap;
      }
    }

    // Apply the in-memory union override on subjects for validator compatibility
    for (const subject of subjects) {
      const assignedSet = unionFacultyBySubject.get(idOf(subject._id));
      if (assignedSet && assignedSet.size > 0) {
        subject.faculty = Array.from(assignedSet);
      }
    }
  }
  // (If facultyAssignments was omitted, subjects keep their stored faculty arrays unchanged.)

  // If electiveGroups assigns faculty to subjects, ensure those faculty IDs are in subject.faculty
  if (body.electiveGroups && typeof body.electiveGroups === 'object') {
    for (const groups of Object.values(body.electiveGroups)) {
      if (Array.isArray(groups)) {
        for (const g of groups) {
          const sub = subjects.find(
            (s) => s.subjectCode === g.subjectCode || idOf(s._id) === idOf(g.subjectId || g.subject)
          );
          if (sub && g.facultyId) {
            const facDoc = allFaculty.find(
              (f) => idOf(f._id) === String(g.facultyId) || f.facultyId === String(g.facultyId)
            );
            const facId = facDoc ? idOf(facDoc._id) : String(g.facultyId);
            const currentFac = (sub.faculty || []).map(idOf);
            if (!currentFac.includes(facId)) {
              sub.faculty = [...currentFac, facId];
            }
          }
        }
      }
    }
  }

  if (!timeSlots.some((s) => (s.slotType || 'teaching') === 'teaching')) {
    throw new AppError('There are no teaching time slots. Create time slots first.', 400);
  }
  if (classrooms.length === 0) {
    throw new AppError('There are no classrooms. Create classrooms first.', 400);
  }

  // Target sections being generated: collect both _id and sectionId representations
  const targetSectionIdSet = new Set(
    sections.flatMap((s) => [s._id ? idOf(s._id) : null, s.sectionId ? String(s.sectionId) : null].filter(Boolean))
  );

  const isTargetSectionEntry = (e) => {
    if (!e || !e.section) return false;
    const sId = idOf(e.section);
    if (sId && targetSectionIdSet.has(sId)) return true;
    if (typeof e.section === 'object') {
      if (e.section._id && targetSectionIdSet.has(idOf(e.section._id))) return true;
      if (e.section.sectionId && targetSectionIdSet.has(String(e.section.sectionId))) return true;
    }
    if (typeof e.section === 'string' && targetSectionIdSet.has(e.section)) return true;
    return false;
  };

  // Existing entries of the sections we are about to generate.
  const existingForTargets = existing.filter(isTargetSectionEntry);
  if (existingForTargets.length > 0 && !replaceExisting) {
    throw new AppError(
      `${existingForTargets.length} timetable entries already exist for these sections. ` +
      'Send "replaceExisting": true to replace them, or "dryRun": true to preview.',
      409
    );
  }
  // Entries of OTHER sections stay as they are and must be respected (global faculty/room clashes).
  const fixedEntries = existing.filter((e) => !isTargetSectionEntry(e));

  // Optional section-specific subject overrides (e.g. for independent section electives)
  // Format: { "<sectionId or section _id>": ["<subjectId or subjectCode>", ...] }
  let sectionSubjectsMap = null;
  if (body.sectionSubjectIds && typeof body.sectionSubjectIds === 'object' && !Array.isArray(body.sectionSubjectIds)) {
    sectionSubjectsMap = {};
    const subMapById = new Map(subjects.map((s) => [String(s._id), s]));
    const subMapByCode = new Map(subjects.map((s) => [s.subjectCode, s]));

    for (const [secKey, subRefs] of Object.entries(body.sectionSubjectIds)) {
      if (Array.isArray(subRefs)) {
        const mapped = subRefs
          .map((ref) => subMapById.get(String(ref)) || subMapByCode.get(String(ref)))
          .filter(Boolean);
        if (mapped.length > 0) {
          sectionSubjectsMap[secKey] = mapped;
        }
      }
    }
  }

  let result;
  try {
    result = generateTimetable(
      {
        sections,
        allSections,
        allFaculty,
        subjects,
        classrooms,
        timeSlots,
        availability,
        fixedEntries,
        sectionSubjectsMap,
        electiveGroups: body.electiveGroups,
        sectionFacultyMap,
      },
      { strategy }
    );
  } catch (err) {
    if (err.code === 'UNKNOWN_STRATEGY') throw new AppError(err.message, 400);
    throw err;
  }

  const response = {
    strategy: result.strategy,
    optimized: result.optimized,
    optimizedFlag: result.optimized,
    dryRun,
    stats: result.stats,
    unscheduled: result.unscheduled,
    objectiveMetrics: result.objectiveMetrics,
    validation: result.validation,
    hardConstraints: HARD_CONSTRAINTS,
    optimizationObjectives: OPTIMIZATION_OBJECTIVES,
    note:
      result.strategy === 'genetic'
        ? 'This timetable was generated using the Genetic Algorithm to optimize classroom utilization and reduce idle periods.'
        : 'This timetable satisfies the hard constraints but has NOT been optimized. ' +
          'The "greedy" strategy only builds a valid timetable; use the genetic algorithm for optimization.',
  };

  // Build human-readable preview mapping and raw entry documents for both preview and saved modes
  const secMap = new Map(allSections.map((s) => [idOf(s._id), s.sectionId]));
  const subMap = new Map(subjects.map((s) => [idOf(s._id), s.subjectCode]));
  const facMap = new Map(allFaculty.map((f) => [idOf(f._id), f.facultyId]));
  const roomMap = new Map(classrooms.map((r) => [idOf(r._id), r.roomId]));
  response.preview = result.entries.map((e) => ({
    sectionId: secMap.get(idOf(e.section)) || e.section,
    subjectCode: subMap.get(idOf(e.subject)) || e.subject,
    facultyId: facMap.get(idOf(e.faculty)) || e.faculty,
    roomId: roomMap.get(idOf(e.classroom)) || e.classroom,
    dayOfWeek: e.dayOfWeek,
    startTime: e.startTime,
    endTime: e.endTime,
    electiveGroup: e.electiveGroup || null,
  }));
  response.entries = result.entries.map(({ _id, ...rest }) => rest);

  if (dryRun) {
    return res.status(200).json({ success: true, message: 'Dry run complete - nothing was saved', data: response });
  }

  // Save. Remove the temporary generator ids first.
  const docs = result.entries.map(({ _id, ...rest }) => rest);
  const targetObjectIds = sections.map((s) => s._id);

  // NOTE: for a bigger system, wrap delete+insert in a MongoDB transaction.
  if (replaceExisting) {
    await Timetable.deleteMany({ section: { $in: targetObjectIds } });
  }
  if (docs.length > 0) {
    try {
      await Timetable.insertMany(docs);
    } catch (err) {
      // Do not leave a half-saved timetable behind.
      await Timetable.deleteMany({ section: { $in: targetObjectIds } });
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

  const audit = auditTimetable({
    entries,
    sections,
    subjects,
    classrooms,
    timeSlots,
    availability,
    requireSubjectFaculty: false,
  });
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
