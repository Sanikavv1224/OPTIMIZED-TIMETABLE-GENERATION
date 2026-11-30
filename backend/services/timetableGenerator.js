// TIMETABLE GENERATOR
// ----------------------------------------------------------------------------
// HARD CONSTRAINTS (must always hold - enforced by constraintValidator.js)
//   faculty / classroom / section clashes, capacity, room type, faculty availability,
//   valid teaching slots, weekly period limit, assigned faculty, subject-section match.
//
// OPTIMIZATION OBJECTIVES (nice to have - NOT guaranteed by the current strategy)
//   - fewer idle periods between a section's classes on the same day
//   - avoid the same one-period subject twice on the same day
//   - avoid wasting seats (do not put 30 students in a 120-seat hall)
//   - (future) balance faculty workload, balance room usage, raise classroom utilization
//
// CURRENT STRATEGY: "greedy"
//   A simple constructive heuristic. It places the hardest sessions first (labs), then
//   scans the weekly grid and takes the FIRST faculty/room/slot combination that satisfies
//   every hard constraint. It produces a VALID timetable if one is found, but it does NOT
//   search for the best one. A timetable made by this strategy is therefore
//   "valid, not optimized", and the API response says so (optimized: false).
//
// ADDING A GENETIC ALGORITHM (or another optimizer) LATER
//   1. Write a function  (context) => ({ entries, unscheduled })  in a new file,
//      e.g. services/geneticAlgorithm.js. Use validateEntry() to test constraints and
//      scoreTimetable() as (part of) the fitness function.
//   2. Register it:  registerStrategy('genetic', geneticAlgorithm);
//   3. Call the API with  { "strategy": "genetic" }.
//   Nothing else in the project has to change.
//   Only after the algorithm is implemented AND evaluated (e.g. compared against the greedy
//   result with scoreTimetable) may the project claim a timetable is "optimized".

const { DAYS } = require('../utils/constants');
const {
  validateEntry,
  checkRoomSuitability,
  subjectsForSection,
  idOf,
  isTeachingSlot,
  timeToMinutes,
  auditTimetable,
  isFacultyAvailable,
  timesOverlap,
  isSameSection,
  isSameSubject,
  isSameClassroom,
  isSameFaculty,
} = require('./constraintValidator');

const HARD_CONSTRAINTS = [
  'FACULTY_CLASH',
  'CLASSROOM_CLASH',
  'SECTION_CLASH',
  'CAPACITY',
  'ROOM_TYPE',
  'FACULTY_AVAILABILITY',
  'NOT_WORKING_SLOT',
  'WEEKLY_LIMIT',
  'FACULTY_NOT_ASSIGNED',
  'SUBJECT_SECTION_MISMATCH',
];

const OPTIMIZATION_OBJECTIVES = [
  'minimize idle periods between classes of a section',
  'avoid the same one-period subject twice on one day',
  'minimize unused seats in the assigned room',
];

// ---- helpers ----------------------------------------------------------------

// Teaching slots grouped by day, in Monday..Sunday order, sorted by start time.
function groupSlotsByDay(timeSlots) {
  const days = [];
  for (const day of DAYS) {
    const slots = timeSlots
      .filter((s) => isTeachingSlot(s) && s.dayOfWeek === day)
      .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
    if (slots.length) days.push({ day, slots });
  }
  return days;
}

// All places where `size` back-to-back periods fit (a period must start exactly when the
// previous one ends, so a lab can never straddle a break).
function buildCandidates(days, size) {
  const candidates = [];
  days.forEach(({ day, slots }, dayIndex) => {
    for (let i = 0; i + size <= slots.length; i += 1) {
      const window = slots.slice(i, i + size);
      let consecutive = true;
      for (let j = 0; j < window.length - 1; j += 1) {
        if (window[j].endTime !== window[j + 1].startTime) consecutive = false;
      }
      if (consecutive) candidates.push({ day, dayIndex, slots: window });
    }
  });
  return candidates;
}

// Try to place a bundle of simultaneous elective sessions at candidate slot `cand`
function tryScheduleBundle({
  cand,
  section,
  groups,
  classrooms,
  availabilityByFaculty,
  placed,
  timeSlots,
  allFaculty = null,
  allSections = null,
  subjects = null,
}) {
  const slot = cand.slots[0];
  const secId = idOf(section._id || section);

  // 1. Check if section already has any regular whole-section class at this slot
  const sectionBusy = placed.some(
    (e) =>
      isSameSection(e.section, section, section, allSections) &&
      e.dayOfWeek === slot.dayOfWeek &&
      timesOverlap(e.startTime, e.endTime, slot.startTime, slot.endTime) &&
      !e.electiveGroup
  );
  if (sectionBusy) return null;

  // 2. Candidate theory classrooms
  const theoryRooms = classrooms
    .filter((r) => r.roomType === 'classroom')
    .sort((a, b) => a.capacity - b.capacity || String(a.roomId).localeCompare(String(b.roomId)));

  // Backtracking search: find distinct room and distinct faculty for each group
  function assignGroup(gIdx, usedRooms, usedFaculty, assignedEntries) {
    if (gIdx >= groups.length) return assignedEntries;

    const g = groups[gIdx];
    const suitableRooms = theoryRooms.filter(
      (r) => !usedRooms.has(idOf(r._id)) && Number(r.capacity) >= Number(g.studentCount)
    );

    for (const facId of g.facultyIds) {
      if (usedFaculty.has(facId)) continue;
      const facAvail = availabilityByFaculty.get(facId) || [];
      const testEntry = {
        section: secId,
        subject: idOf(g.subject._id || g.subject),
        faculty: facId,
        classroom: null,
        dayOfWeek: slot.dayOfWeek,
        startTime: slot.startTime,
        endTime: slot.endTime,
        electiveGroup: g.group,
        studentCount: g.studentCount,
      };
      if (!isFacultyAvailable(testEntry, facAvail)) continue;

      for (const room of suitableRooms) {
        const fullEntry = { ...testEntry, classroom: idOf(room._id) };
        const problems = validateEntry({
          entry: fullEntry,
          section,
          subject: g.subject,
          classroom: room,
          timeSlots,
          availabilityRecords: facAvail,
          existingEntries: [...placed, ...assignedEntries],
          classrooms,
          allFaculty,
          allSections,
          subjects,
        });

        if (problems.length === 0) {
          usedRooms.add(idOf(room._id));
          usedFaculty.add(facId);
          assignedEntries.push(fullEntry);

          const result = assignGroup(gIdx + 1, usedRooms, usedFaculty, assignedEntries);
          if (result) return result;

          // Backtrack
          assignedEntries.pop();
          usedRooms.delete(idOf(room._id));
          usedFaculty.delete(facId);
        }
      }
    }
    return null;
  }

  return assignGroup(0, new Set(), new Set(), []);
}

// One "session" = one block of periodsPerSession periods that must be placed together.
// Supports both regular sessions and simultaneous Semester-5 elective bundles.
function buildSessions(sections, subjects, sectionSubjectsMap, electiveGroups, sectionFacultyMap) {
  const sessions = [];
  const subjectMapByCode = new Map(subjects.map((s) => [s.subjectCode, s]));

  for (const section of sections) {
    const sId = idOf(section._id || section);
    const secCode = section.sectionId;

    // Check if this section has Semester 5 elective groups configured or applicable
    const hasS5Electives =
      (electiveGroups && (electiveGroups[sId] || electiveGroups[secCode])) ||
      (Number(section.semester) === 5 && subjectMapByCode.has('24CS562') && subjectMapByCode.has('24CS563'));

    const s5ElectiveConfig = hasS5Electives
      ? (electiveGroups && (electiveGroups[sId] || electiveGroups[secCode])) || [
          { group: 'Group 1', subjectCode: '24CS562' },
          { group: 'Group 2', subjectCode: '24CS562' },
          { group: 'Group 3', subjectCode: '24CS563' },
        ]
      : null;

    let sectionSubjects =
      sectionSubjectsMap && (sectionSubjectsMap[sId] || sectionSubjectsMap[secCode])
        ? sectionSubjectsMap[sId] || sectionSubjectsMap[secCode]
        : subjectsForSection(section, subjects);

    // If section has S5 elective groups, separate out 24CS562 and 24CS563 from regular whole-section sessions
    if (s5ElectiveConfig && s5ElectiveConfig.length > 0) {
      sectionSubjects = sectionSubjects.filter(
        (s) => s.subjectCode !== '24CS562' && s.subjectCode !== '24CS563'
      );
    }

    // 1. Regular subjects
    const secFacultyCfg =
      sectionFacultyMap && (sectionFacultyMap[sId] || sectionFacultyMap[secCode])
        ? sectionFacultyMap[sId] || sectionFacultyMap[secCode]
        : null;

    for (const subject of sectionSubjects) {
      const subId = idOf(subject._id || subject);
      const subCode = subject.subjectCode;
      const assignedFacIds =
        secFacultyCfg && (secFacultyCfg[subId] || secFacultyCfg[subCode])
          ? secFacultyCfg[subId] || secFacultyCfg[subCode]
          : (subject.faculty || []).map(idOf);

      const scopedSubject =
        assignedFacIds && assignedFacIds.length > 0
          ? { ...subject, faculty: assignedFacIds }
          : subject;

      const size = subject.periodsPerSession || 1;
      const count = Math.floor(subject.periodsPerWeek / size);
      for (let index = 0; index < count; index += 1) {
        sessions.push({
          type: 'regular',
          section,
          subject: scopedSubject,
          facultyIds: assignedFacIds,
          size,
          index,
        });
      }
    }

    // 2. Synchronized Elective Bundles (if applicable)
    if (s5ElectiveConfig && s5ElectiveConfig.length > 0) {
      const groups = s5ElectiveConfig.map((cfg) => {
        const sub = subjectMapByCode.get(cfg.subjectCode) || cfg.subject;
        const facIds = cfg.facultyId
          ? [idOf(cfg.facultyId)]
          : cfg.facultyIds
          ? cfg.facultyIds.map(idOf)
          : (sub?.faculty || []).map(idOf);
        const count =
          cfg.studentCount !== undefined && cfg.studentCount !== null
            ? Number(cfg.studentCount)
            : Math.ceil(Number(section.studentCount) / 3);
        return {
          group: cfg.group,
          subject: sub,
          facultyIds: facIds,
          studentCount: count,
        };
      });

      // Both 24CS562 and 24CS563 have 3 periodsPerWeek, periodsPerSession: 1
      const bundleCount = 3;
      for (let index = 0; index < bundleCount; index += 1) {
        sessions.push({
          type: 'bundle',
          section,
          size: 1,
          index,
          groups,
        });
      }
    }
  }

  // Hardest first:
  // 1. Multi-period labs (size > 1)
  // 2. Synchronized elective bundles (3 rooms & 3 faculty simultaneously)
  // 3. Regular single-period sessions
  sessions.sort((a, b) => {
    if (a.size !== b.size) return b.size - a.size;
    const aIsBundle = a.type === 'bundle' ? 1 : 0;
    const bIsBundle = b.type === 'bundle' ? 1 : 0;
    if (aIsBundle !== bIsBundle) return bIsBundle - aIsBundle;
    const aFacCount = a.type === 'bundle' ? 1 : (a.subject?.faculty || []).length;
    const bFacCount = b.type === 'bundle' ? 1 : (b.subject?.faculty || []).length;
    if (aFacCount !== bFacCount) return aFacCount - bFacCount;
    if (b.section.studentCount !== a.section.studentCount) {
      return b.section.studentCount - a.section.studentCount;
    }
    const secCmp = String(a.section.sectionId).localeCompare(String(b.section.sectionId));
    if (secCmp !== 0) return secCmp;
    const aCode = a.type === 'bundle' ? 'ELECTIVE_BUNDLE' : a.subject.subjectCode;
    const bCode = b.type === 'bundle' ? 'ELECTIVE_BUNDLE' : b.subject.subjectCode;
    const subCmp = String(aCode).localeCompare(String(bCode));
    if (subCmp !== 0) return subCmp;
    return a.index - b.index;
  });

  return sessions;
}

// ---- strategy 1: greedy -----------------------------------------------------

function greedyStrategy(ctx) {
  const {
    sections,
    subjects,
    classrooms,
    timeSlots,
    availabilityByFaculty,
    fixedEntries = [],
    sectionSubjectsMap,
    electiveGroups,
    sectionFacultyMap,
  } = ctx;

  const days = groupSlotsByDay(timeSlots);
  const placed = fixedEntries.slice(); // everything scheduled so far (fixed + generated)
  const generated = [];
  const unscheduled = [];
  let counter = 0;

  const sameSubjectOnDay = (section, subject, day) =>
    placed.some(
      (e) =>
        isSameSection(e.section, section, section, ctx.allSections) &&
        isSameSubject(e.subject, subject, subject, ctx.subjects) &&
        e.dayOfWeek === day
    );

  const sectionHasElectiveOnDay = (section, day) =>
    placed.some(
      (e) =>
        isSameSection(e.section, section, section, ctx.allSections) &&
        Boolean(e.electiveGroup) &&
        e.dayOfWeek === day
    );

  for (const session of buildSessions(sections, subjects, sectionSubjectsMap, electiveGroups, sectionFacultyMap)) {
    // Handling synchronized elective bundles
    if (session.type === 'bundle') {
      const { section, groups, size } = session;
      const fail = (reason) =>
        unscheduled.push({
          sectionId: section.sectionId,
          subjectCode: 'ELECTIVE_GROUPS (24CS562/24CS563)',
          periodsInSession: size,
          reason,
        });

      const missingFacGroup = groups.find((g) => !g.facultyIds || !g.facultyIds.length);
      if (missingFacGroup) {
        fail(`Elective ${missingFacGroup.group} has no assigned faculty`);
        continue;
      }

      const candidates = buildCandidates(days, size);
      if (!candidates.length) {
        fail(`The time slots do not contain ${size} teaching periods`);
        continue;
      }

      const offset = session.index % days.length;
      const ordered = candidates
        .map((c, i) => ({ c, i }))
        .sort(
          (a, b) =>
            ((a.c.dayIndex - offset + days.length) % days.length) -
              ((b.c.dayIndex - offset + days.length) % days.length) || a.i - b.i
        )
        .map((x) => x.c);

      let accepted = null;
      for (const pass of ['spread', 'any']) {
        for (const cand of ordered) {
          if (accepted) break;
          if (pass === 'spread' && sectionHasElectiveOnDay(section, cand.day)) continue;

          accepted = tryScheduleBundle({
            cand,
            section,
            groups,
            classrooms,
            availabilityByFaculty,
            placed,
            timeSlots,
            allFaculty: ctx.allFaculty,
            allSections: ctx.allSections,
            subjects,
          });
        }
        if (accepted) break;
      }

      if (accepted) {
        for (const entry of accepted) {
          counter += 1;
          const withId = { _id: `gen-${counter}`, ...entry };
          placed.push(withId);
          generated.push(withId);
        }
      } else {
        fail('No conflict-free slot with 3 available theory classrooms and 3 available faculty members was found');
      }
      continue;
    }

    // Regular sessions
    const { section, subject, size } = session;
    const fail = (reason) =>
      unscheduled.push({
        sectionId: section.sectionId,
        subjectCode: subject.subjectCode,
        periodsInSession: size,
        reason,
      });

    const facultyIds =
      session.facultyIds && session.facultyIds.length > 0
        ? session.facultyIds.map(idOf)
        : (subject.faculty || []).map(idOf);
    if (!facultyIds.length) {
      fail('The subject has no assigned faculty');
      continue;
    }

    // Rooms that pass the room hard constraints. Smallest suitable room first.
    const rooms = classrooms
      .filter((room) => checkRoomSuitability(subject, room, section).length === 0)
      .sort((a, b) => a.capacity - b.capacity || String(a.roomId).localeCompare(String(b.roomId)));
    if (!rooms.length) {
      fail('No classroom is suitable for this subject and section size (check room type and capacity)');
      continue;
    }

    const candidates = buildCandidates(days, size);
    if (!candidates.length) {
      fail(`The time slots do not contain ${size} back-to-back teaching periods`);
      continue;
    }

    // Spread sessions of one subject over different days by rotating the starting day.
    const offset = session.index % days.length;
    const ordered = candidates
      .map((c, i) => ({ c, i }))
      .sort(
        (a, b) =>
          ((a.c.dayIndex - offset + days.length) % days.length) -
            ((b.c.dayIndex - offset + days.length) % days.length) || a.i - b.i
      )
      .map((x) => x.c);

    const blockers = {};
    let accepted = null;

    for (const pass of ['spread', 'any']) {
      for (const cand of ordered) {
        if (accepted) break;
        if (pass === 'spread' && sameSubjectOnDay(section, subject, cand.day)) continue;

        for (const facultyId of facultyIds) {
          if (accepted) break;
          for (const room of rooms) {
            const proposed = cand.slots.map((slot) => ({
              section: idOf(section._id),
              subject: idOf(subject._id),
              faculty: facultyId,
              classroom: idOf(room._id),
              dayOfWeek: slot.dayOfWeek,
              startTime: slot.startTime,
              endTime: slot.endTime,
            }));

            const problems = proposed.flatMap((entry) =>
              validateEntry({
                entry,
                section,
                subject,
                classroom: room,
                timeSlots,
                availabilityRecords: availabilityByFaculty.get(facultyId) || [],
                existingEntries: placed,
                classrooms,
                allFaculty: ctx.allFaculty,
                allSections: ctx.allSections,
                subjects,
              })
            );

            if (problems.length === 0) {
              accepted = proposed;
              break;
            }
            if (pass === 'any') {
              problems.forEach((p) => {
                blockers[p.type] = (blockers[p.type] || 0) + 1;
              });
            }
          }
        }
      }
      if (accepted) break;
    }

    if (accepted) {
      for (const entry of accepted) {
        counter += 1;
        const withId = { _id: `gen-${counter}`, ...entry };
        placed.push(withId);
        generated.push(withId);
      }
    } else {
      const top = Object.entries(blockers)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([type, n]) => `${type} (${n}x)`)
        .join(', ');
      fail(`No conflict-free faculty/room/time combination was found. Main blockers: ${top || 'none recorded'}`);
    }
  }

  return { entries: generated, unscheduled };
}

// ---- strategy registry ------------------------------------------------------

const strategies = { greedy: greedyStrategy };

function registerStrategy(name, fn) {
  strategies[name] = fn;
}

// ---- soft-objective metrics (information only) -----------------------------

// Measures how "nice" a timetable is. Lower is better for every number.
// This is NOT an optimization - it only MEASURES. A future algorithm can use it as
// (part of) its fitness function.
function scoreTimetable({ entries, subjects, classrooms, sections, timeSlots }) {
  const subjectMap = new Map(subjects.map((s) => [idOf(s._id), s]));
  const roomMap = new Map(classrooms.map((r) => [idOf(r._id), r]));
  const sectionMap = new Map(sections.map((s) => [idOf(s._id), s]));

  // 1. Same single-period subject more than once on a day.
  const perDay = new Map();
  for (const e of entries) {
    const subject = subjectMap.get(idOf(e.subject));
    if (!subject || (subject.periodsPerSession || 1) !== 1) continue;
    const key = `${idOf(e.section)}|${idOf(e.subject)}|${e.dayOfWeek}`;
    perDay.set(key, (perDay.get(key) || 0) + 1);
  }
  let sameSubjectRepeatedOnDay = 0;
  perDay.forEach((n) => {
    if (n > 1) sameSubjectRepeatedOnDay += n - 1;
  });

  // 2. Idle teaching periods between the first and last class of a section on a day.
  const slotIndex = new Map();
  for (const { day, slots } of groupSlotsByDay(timeSlots)) {
    slots.forEach((s, i) => slotIndex.set(`${day}|${s.startTime}`, i));
  }
  const used = new Map(); // "section|day" -> Set of slot indexes
  for (const e of entries) {
    const idx = slotIndex.get(`${e.dayOfWeek}|${e.startTime}`);
    if (idx === undefined) continue;
    const key = `${idOf(e.section)}|${e.dayOfWeek}`;
    if (!used.has(key)) used.set(key, new Set());
    used.get(key).add(idx);
  }
  let idlePeriodsBetweenClasses = 0;
  used.forEach((set) => {
    const list = [...set];
    idlePeriodsBetweenClasses += Math.max(...list) - Math.min(...list) + 1 - list.length;
  });

  // 3. Average share of seats left empty.
  let wasted = 0;
  let counted = 0;
  for (const e of entries) {
    const room = roomMap.get(idOf(e.classroom));
    const section = sectionMap.get(idOf(e.section));
    if (!room || !section || !room.capacity) continue;
    wasted += ((room.capacity - section.studentCount) / room.capacity) * 100;
    counted += 1;
  }
  const averageUnusedSeatPercent = counted ? Math.round((wasted / counted) * 100) / 100 : 0;

  return { sameSubjectRepeatedOnDay, idlePeriodsBetweenClasses, averageUnusedSeatPercent };
}

// ---- public entry point -----------------------------------------------------

// input:
//   sections        sections to generate a timetable for
//   allSections     (optional) every section, needed to verify fixedEntries (default: sections)
//   subjects, classrooms, timeSlots, availability   all documents (plain objects)
//   fixedEntries    entries that already exist for OTHER sections and must be respected
// options.strategy  name of a registered strategy (default "greedy")
function generateTimetable(input, options = {}) {
  const strategyName = options.strategy || 'greedy';
  const strategyFn = strategies[strategyName];
  if (!strategyFn) {
    const err = new Error(
      `Unknown strategy "${strategyName}". Available: ${Object.keys(strategies).join(', ')}`
    );
    err.code = 'UNKNOWN_STRATEGY';
    throw err;
  }

  const {
    sections,
    subjects,
    classrooms,
    timeSlots,
    availability = [],
    fixedEntries = [],
    sectionSubjectsMap = null,
    electiveGroups = null,
  } = input;
  const allSections = input.allSections || sections;

  const availabilityByFaculty = new Map();
  for (const rec of availability) {
    const key = idOf(rec.faculty);
    if (!availabilityByFaculty.has(key)) availabilityByFaculty.set(key, []);
    availabilityByFaculty.get(key).push(rec);
  }

  const { entries, unscheduled } = strategyFn({
    sections,
    allSections,
    allFaculty: input.allFaculty || null,
    subjects,
    classrooms,
    timeSlots,
    availabilityByFaculty,
    fixedEntries,
    sectionSubjectsMap,
    electiveGroups,
    sectionFacultyMap: input.sectionFacultyMap || null,
  });

  // Safety net: re-check the finished result with the validator, whatever strategy made it.
  const audit = auditTimetable({
    entries: [...fixedEntries, ...entries],
    sections: allSections,
    targetSections: sections,
    subjects,
    classrooms,
    timeSlots,
    availability,
    allFaculty: input.allFaculty || null,
  });
  const generatedIds = new Set(entries.map((e) => idOf(e._id)));
  const myViolations = audit.violations.filter((v) => generatedIds.has(v.entryId));

  const sessionsRequested = buildSessions(
    sections,
    subjects,
    sectionSubjectsMap,
    electiveGroups,
    input.sectionFacultyMap || null
  ).length;

  return {
    strategy: strategyName,
    optimized: false, // becomes meaningful only after a real optimizer is built AND evaluated
    entries,
    unscheduled,
    stats: {
      sessionsRequested,
      sessionsScheduled: sessionsRequested - unscheduled.length,
      sessionsUnscheduled: unscheduled.length,
      periodsCreated: entries.length,
    },
    objectiveMetrics: scoreTimetable({ entries, subjects, classrooms, sections, timeSlots }),
    validation: { isValid: myViolations.length === 0, violations: myViolations.slice(0, 20) },
  };
}

module.exports = {
  HARD_CONSTRAINTS,
  OPTIMIZATION_OBJECTIVES,
  generateTimetable,
  registerStrategy,
  scoreTimetable,
  groupSlotsByDay,
  buildCandidates,
  buildSessions,
  greedyStrategy,
  tryScheduleBundle,
};
