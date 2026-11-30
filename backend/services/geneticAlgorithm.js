// GENETIC ALGORITHM (strategy name: "genetic")
// ----------------------------------------------------------------------------
// This file ADDS a second timetable strategy next to the existing "greedy" one.
// It does not change how greedy works. It is registered at the bottom of this file, and
// loaded by one line in server.js:   require('./services/geneticAlgorithm');
//
// HOW IT WORKS (short version)
//   * A candidate solution ("chromosome") does NOT store final placements. It stores
//     (a) the ORDER in which sessions are placed and (b) per session a PREFERENCE
//     (preferred time window, faculty and room).
//   * A "decoder" turns a chromosome into a real timetable. For each session it tries the
//     preferred option first, then scans the other options, and accepts the first one that
//     passes constraintValidator.validateEntry(). So EVERY decoded timetable satisfies all
//     hard constraints. A session that cannot be placed is reported as unscheduled.
//   * Fitness scores a decoded timetable: unscheduled periods are punished very heavily,
//     then room consolidation + seat fit (primary) and idle gaps + repeats (secondary).
//   * The GA evolves chromosomes (selection, crossover, mutation) and keeps the best.
//
// BASELINE GUARD: with seedWithGreedy = true the greedy result is evaluated with the SAME
// fitness function and kept as a baseline. The final answer is the better of
// (best evolved timetable, greedy baseline), so under this fitness it can never be worse
// than greedy.
//
// IMPORTANT: this does not make a timetable "optimized". generateTimetable() still reports
// optimized:false. Only claim optimization if scripts/compareStrategies.js shows the GA
// really beats greedy on your data.

const {
  registerStrategy,
  greedyStrategy,
  scoreTimetable,
  groupSlotsByDay,
  buildCandidates,
  buildSessions,
  tryScheduleBundle,
} = require('./timetableGenerator');
const {
  validateEntry,
  checkRoomSuitability,
  idOf,
  isSameSection,
  isSameSubject,
} = require('./constraintValidator');
const { calculateUtilization } = require('./utilizationCalculator');

// ============================================================================
// SETTINGS - change these numbers to tune the algorithm.
// (Tests and scripts can also pass overrides: runGeneticAlgorithm(ctx, { populationSize: 60 }))
// ============================================================================
const GA_DEFAULTS = {
  // --- search size (increase for bigger / harder data; costs more time) ---
  populationSize: 30, // candidate timetables kept per generation
  maxGenerations: 50, // hard limit on generations
  stagnationLimit: 15, // stop early after this many generations without improvement
  timeLimitMs: 10000, // wall-clock cap. The best result found so far is returned.

  // --- reproducibility ---
  randomSeed: 12345, // same seed + same data = same result

  // --- evolution ---
  tournamentSize: 3, // parent selection pressure
  crossoverRate: 0.8, // chance a child is a mix of two parents
  mutationRate: 0.3, // chance for each random mutation type
  consolidationMutationRate: 0.4, // chance of the "move sessions to the busiest room" mutation

  // --- baseline ---
  seedWithGreedy: true, // start from the greedy solution and never return worse than it

  // --- fitness ---
  // Each quality term is between 0 and 1 (1 = best). The weights add up to 1.
  weights: {
    consolidation: 0.35, // PRIMARY: fewer rooms used, each fuller
    seatFit: 0.2, //        PRIMARY/SECONDARY (merged): little unused seating
    idleGaps: 0.25, //      SECONDARY: few idle periods between a section's classes
    repeats: 0.2, //        SECONDARY: same one-period subject not twice a day
  },
  // quality is scaled to 0-100. Every period that stays unscheduled costs this many points.
  // It is larger than the whole quality range, so scheduling one more period ALWAYS beats
  // any improvement in room usage or student comfort.
  unscheduledPeriodPenalty: 1000,
};

// ============================================================================
// Small helpers
// ============================================================================

// Seeded random numbers (mulberry32): the same seed always gives the same sequence.
function createRandom(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (n) => Math.floor(next() * n), // 0 .. n-1
    chance: (p) => next() < p,
  };
}

function checkOptions(o) {
  const positiveInt = (name) => {
    if (!Number.isInteger(o[name]) || o[name] < 1) throw new Error(`GA option ${name} must be a positive whole number`);
  };
  ['populationSize', 'maxGenerations', 'stagnationLimit', 'timeLimitMs', 'tournamentSize'].forEach(positiveInt);
  if (o.populationSize < 2) throw new Error('GA option populationSize must be at least 2');
  if (!Number.isInteger(o.randomSeed)) throw new Error('GA option randomSeed must be a whole number');
  ['crossoverRate', 'mutationRate', 'consolidationMutationRate'].forEach((name) => {
    if (typeof o[name] !== 'number' || o[name] < 0 || o[name] > 1) throw new Error(`GA option ${name} must be between 0 and 1`);
  });
  const sum = Object.values(o.weights).reduce((s, w) => s + w, 0);
  if (Math.abs(sum - 1) > 1e-9) throw new Error('GA option weights must add up to 1');
}

// ============================================================================
// Step 1 - describe the problem once (so the decoder is fast)
// ============================================================================
function prepareProblem(ctx) {
  const {
    sections,
    allSections,
    subjects,
    classrooms,
    timeSlots,
    availabilityByFaculty,
    allFaculty,
    fixedEntries,
    sectionSubjectsMap,
    electiveGroups,
    sectionFacultyMap,
  } = ctx;

  const days = groupSlotsByDay(timeSlots);
  // Same sessions, in the same order, that greedy uses. Session i of the GA = session i of greedy.
  const sessions = buildSessions(
    sections,
    subjects,
    sectionSubjectsMap,
    electiveGroups,
    sectionFacultyMap
  );

  const candidatesBySize = new Map(); // size -> list of back-to-back windows
  const infos = sessions.map((session) => {
    if (session.type === 'bundle') {
      const size = session.size || 1;
      if (!candidatesBySize.has(size)) candidatesBySize.set(size, buildCandidates(days, size));
      const candidates = candidatesBySize.get(size);
      const missingFac = session.groups.find((g) => !g.facultyIds || !g.facultyIds.length);
      const fixedReason = missingFac ? `Elective ${missingFac.group} has no assigned faculty` : null;
      return {
        session,
        isBundle: true,
        groups: session.groups,
        size,
        candidates,
        facultyIds: [],
        rooms: [],
        fixedReason,
      };
    }

    const { section, subject, size } = session;
    const facultyIds =
      session.facultyIds && session.facultyIds.length > 0
        ? session.facultyIds.map(idOf)
        : (subject.faculty || []).map(idOf);
    // Rooms that pass the room hard constraints (capacity + type), smallest first - same order as greedy.
    const rooms = classrooms
      .filter((room) => checkRoomSuitability(subject, room, section).length === 0)
      .sort((a, b) => a.capacity - b.capacity || String(a.roomId).localeCompare(String(b.roomId)));
    if (!candidatesBySize.has(size)) candidatesBySize.set(size, buildCandidates(days, size));
    const candidates = candidatesBySize.get(size);

    // Reasons that make a session impossible whatever the schedule looks like.
    let fixedReason = null;
    if (!facultyIds.length) fixedReason = 'The subject has no assigned faculty';
    else if (!rooms.length)
      fixedReason = 'No classroom is suitable for this subject and section size (check room type and capacity)';
    else if (!candidates.length) fixedReason = `The time slots do not contain ${size} back-to-back teaching periods`;

    return { session, isBundle: false, facultyIds, rooms, candidates, fixedReason };
  });

  return {
    sections,
    allSections: allSections || sections,
    allFaculty: allFaculty || [],
    subjects,
    classrooms,
    timeSlots,
    availabilityByFaculty,
    fixedEntries: fixedEntries || [],
    infos,
    totalPeriods: sessions.reduce(
      (sum, s) => sum + (s.type === 'bundle' ? s.groups.length : s.size),
      0
    ),
  };
}

// ============================================================================
// Step 2 - the decoder: chromosome -> real timetable (always valid)
// ============================================================================
// chromosome = { order: [sessionIndex, ...], genes: [{ cand, fac, room }, ...] }
//   order[k]      which session is placed k-th
//   genes[i].cand preferred time window of session i (index into its candidate list)
//   genes[i].fac  preferred faculty (index into the subject's faculty list)
//   genes[i].room preferred room (index into the suitable rooms, smallest first)
function decode(problem, chromosome) {
  const placed = problem.fixedEntries.slice(); // everything occupied so far (other sections + new)
  const entries = [];
  const failures = []; // { sessionIndex, item }
  let unscheduledPeriods = 0;
  let counter = 0;

  for (const sIdx of chromosome.order) {
    const info = problem.infos[sIdx];
    const gene = chromosome.genes[sIdx];
    const { section, subject, size } = info.session;

    const fail = (reason) => {
      const code = info.isBundle ? 'ELECTIVE_GROUPS (24CS562/24CS563)' : subject?.subjectCode;
      const periods = info.isBundle ? info.session.groups.length : size;
      failures.push({
        sessionIndex: sIdx,
        item: { sectionId: section.sectionId, subjectCode: code, periodsInSession: periods, reason },
      });
      unscheduledPeriods += periods;
    };

    if (info.fixedReason) {
      fail(info.fixedReason);
      continue;
    }

    if (info.isBundle) {
      const C = info.candidates.length;
      let accepted = null;
      searchBundle: for (let ci = 0; ci < C; ci += 1) {
        const cand = info.candidates[(gene.cand + ci) % C];
        const res = tryScheduleBundle({
          cand,
          section: info.session.section,
          groups: info.session.groups,
          classrooms: problem.classrooms,
          availabilityByFaculty: problem.availabilityByFaculty,
          placed,
          timeSlots: problem.timeSlots,
          allFaculty: problem.allFaculty,
          allSections: problem.allSections,
          subjects: problem.subjects,
        });
        if (res) {
          accepted = res;
          break searchBundle;
        }
      }

      if (accepted) {
        for (const entry of accepted) {
          counter += 1;
          const withId = { _id: `gen-${counter}`, ...entry };
          placed.push(withId);
          entries.push(withId);
        }
      } else {
        fail('No conflict-free slot with 3 available theory classrooms and 3 available faculty members was found');
      }
      continue;
    }

    const C = info.candidates.length;
    const F = info.facultyIds.length;
    const R = info.rooms.length;
    const blockers = {}; // which hard constraint blocked us how often (for the failure message)
    let accepted = null;

    // Try the preferred option first, then wrap around through all the others.
    search: for (let ci = 0; ci < C; ci += 1) {
      const cand = info.candidates[(gene.cand + ci) % C];
      for (let fi = 0; fi < F; fi += 1) {
        const facultyId = info.facultyIds[(gene.fac + fi) % F];
        const availabilityRecords = problem.availabilityByFaculty.get(facultyId) || [];
        for (let ri = 0; ri < R; ri += 1) {
          const room = info.rooms[(gene.room + ri) % R];
          const proposed = cand.slots.map((slot) => ({
            section: idOf(section._id),
            subject: idOf(subject._id),
            faculty: facultyId,
            classroom: idOf(room._id),
            dayOfWeek: slot.dayOfWeek,
            startTime: slot.startTime,
            endTime: slot.endTime,
          }));

          // Every period of the session (a lab has several) must pass ALL hard constraints.
          let ok = true;
          for (const entry of proposed) {
            const problems = validateEntry({
              entry,
              section,
              subject,
              classroom: room,
              timeSlots: problem.timeSlots,
              availabilityRecords,
              existingEntries: placed,
              classrooms: problem.classrooms,
              allFaculty: problem.allFaculty,
              allSections: problem.allSections,
              subjects: problem.subjects,
            });
            if (problems.length) {
              problems.forEach((p) => {
                blockers[p.type] = (blockers[p.type] || 0) + 1;
              });
              ok = false;
              break;
            }
          }
          if (ok) {
            accepted = proposed;
            break search;
          }
        }
      }
    }

    if (accepted) {
      for (const entry of accepted) {
        counter += 1;
        const withId = { _id: `gen-${counter}`, ...entry };
        placed.push(withId);
        entries.push(withId);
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

  // Report unscheduled sessions in the same order greedy does (session order).
  failures.sort((a, b) => a.sessionIndex - b.sessionIndex);
  return { entries, unscheduled: failures.map((f) => f.item), unscheduledPeriods };
}

// ============================================================================
// Step 3 - fitness: how good is a decoded timetable? (higher is better)
// ============================================================================
function evaluate(problem, decoded, opts) {
  const { weights } = opts;

  // --- Room consolidation (PRIMARY) ---
  // Uses the project's own utilization formula over ALL entries (other sections' fixed entries
  // included), because rooms freed or filled by anybody matter.
  const util = calculateUtilization({
    classrooms: problem.classrooms,
    timeSlots: problem.timeSlots,
    timetableEntries: problem.fixedEntries.concat(decoded.entries),
  });
  const slotsPerRoom = util.results.length ? util.results[0].totalAvailablePeriods : 0;
  const usedRooms = util.results.filter((r) => r.occupiedPeriods > 0);
  const totalOccupied = usedRooms.reduce((s, r) => s + r.occupiedPeriods, 0);

  // (a) average utilization of the rooms that are in use  (1 = every used room is full all week)
  const meanUsedRoomUtilization =
    usedRooms.length && slotsPerRoom ? totalOccupied / (usedRooms.length * slotsPerRoom) : 0;
  // (b) concentration: 1 = everything in one room, 1/rooms = spread evenly.
  //     Gives the search a smooth hint even when the number of used rooms does not change yet.
  const concentration = totalOccupied
    ? usedRooms.reduce((s, r) => s + (r.occupiedPeriods / totalOccupied) ** 2, 0)
    : 0;
  const consolidation = 0.5 * meanUsedRoomUtilization + 0.5 * concentration;

  // --- Student timetable quality and seat fit (SECONDARY / merged seat fit) ---
  const metrics = scoreTimetable({
    entries: decoded.entries,
    subjects: problem.subjects,
    classrooms: problem.classrooms,
    sections: problem.sections,
    timeSlots: problem.timeSlots,
  });
  const sectionCount = Math.max(1, problem.sections.length);
  const seatFit = decoded.entries.length ? 1 - metrics.averageUnusedSeatPercent / 100 : 0;
  const idleGaps = 1 / (1 + metrics.idlePeriodsBetweenClasses / sectionCount);
  const repeats = 1 / (1 + metrics.sameSubjectRepeatedOnDay / sectionCount);

  const quality =
    weights.consolidation * consolidation +
    weights.seatFit * seatFit +
    weights.idleGaps * idleGaps +
    weights.repeats * repeats;

  // Completeness comes first: every unscheduled period costs more than the whole quality range.
  const fitness = 100 * quality - opts.unscheduledPeriodPenalty * decoded.unscheduledPeriods;

  return {
    fitness,
    quality,
    unscheduledPeriods: decoded.unscheduledPeriods,
    roomsUsed: usedRooms.length,
    terms: { consolidation, meanUsedRoomUtilization, concentration, seatFit, idleGaps, repeats },
    metrics,
  };
}

// ============================================================================
// Step 4 - evolution operators
// ============================================================================
const cloneChromosome = (c) => ({ order: c.order.slice(), genes: c.genes.map((g) => ({ ...g })) });

function randomGene(info, rng) {
  return {
    cand: rng.int(Math.max(1, info.candidates.length)),
    fac: rng.int(Math.max(1, info.facultyIds.length)),
    room: rng.int(Math.max(1, info.rooms.length)),
  };
}

function shuffle(list, rng) {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = rng.int(i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// "perturbed": the greedy order with a few random swaps (usually good). "random": fully shuffled.
function randomChromosome(problem, rng, kind) {
  const n = problem.infos.length;
  const order = [...Array(n).keys()];
  if (kind === 'random') shuffle(order, rng);
  else {
    const swaps = Math.max(1, Math.floor(n * 0.1));
    for (let k = 0; k < swaps && n > 1; k += 1) {
      const i = rng.int(n);
      const j = rng.int(n);
      [order[i], order[j]] = [order[j], order[i]];
    }
  }
  return { order, genes: problem.infos.map((info) => randomGene(info, rng)) };
}

// Turn the greedy result into a chromosome that (normally) decodes to the very same timetable.
function chromosomeFromGreedy(problem, greedyResult) {
  const n = problem.infos.length;
  const genes = problem.infos.map(() => ({ cand: 0, fac: 0, room: 0 }));
  let pos = 0;
  problem.infos.forEach((info, i) => {
    if (info.isBundle) {
      const groupCount = info.session.groups.length;
      const chunk = greedyResult.entries.slice(pos, pos + groupCount);
      const matches =
        chunk.length === groupCount &&
        chunk.every(
          (e) =>
            isSameSection(e.section, info.session.section, info.session.section, problem.allSections) &&
            e.electiveGroup
        );
      if (!matches) return;
      pos += groupCount;
      const first = chunk[0];
      const ci = info.candidates.findIndex(
        (c) => c.day === first.dayOfWeek && c.slots[0].startTime === first.startTime
      );
      if (ci >= 0) genes[i] = { cand: ci, fac: 0, room: 0 };
      return;
    }

    const { section, subject, size } = info.session;
    const chunk = greedyResult.entries.slice(pos, pos + size);
    const matches =
      chunk.length === size &&
      chunk.every(
        (e) =>
          isSameSection(e.section, section, section, problem.allSections) &&
          isSameSubject(e.subject, subject, subject, problem.subjects)
      );
    if (!matches) return; // greedy could not place this session
    pos += size;
    const first = chunk[0];
    const ci = info.candidates.findIndex(
      (c) => c.day === first.dayOfWeek && c.slots[0].startTime === first.startTime
    );
    const fi = info.facultyIds.indexOf(idOf(first.faculty));
    const ri = info.rooms.findIndex((r) => idOf(r._id) === idOf(first.classroom));
    if (ci >= 0 && fi >= 0 && ri >= 0) genes[i] = { cand: ci, fac: fi, room: ri };
  });
  return { order: [...Array(n).keys()], genes };
}

// Order crossover on the placement order + random pick per session for the preferences.
// Sessions are never split, so a multi-period lab always stays ONE unit.
function crossover(a, b, rng) {
  const n = a.order.length;
  if (n < 2) return cloneChromosome(a);
  const i = rng.int(n);
  const j = rng.int(n);
  const lo = Math.min(i, j);
  const hi = Math.max(i, j);
  const order = new Array(n).fill(-1);
  const used = new Set();
  for (let k = lo; k <= hi; k += 1) {
    order[k] = a.order[k];
    used.add(a.order[k]);
  }
  let pos = 0;
  for (const v of b.order) {
    if (used.has(v)) continue;
    while (order[pos] !== -1) pos += 1;
    order[pos] = v;
  }
  const genes = a.genes.map((g, s) => ({ ...(rng.chance(0.5) ? g : b.genes[s]) }));
  return { order, genes };
}

function mutate(problem, child, parent, rng, opts) {
  const n = problem.infos.length;
  if (n === 0) return;

  // 1. swap two sessions in the placement order
  if (n > 1 && rng.chance(opts.mutationRate)) {
    const i = rng.int(n);
    const j = rng.int(n);
    [child.order[i], child.order[j]] = [child.order[j], child.order[i]];
  }
  // 2. change one preference of one session (time window, faculty or room)
  if (rng.chance(opts.mutationRate)) {
    const s = rng.int(n);
    const fresh = randomGene(problem.infos[s], rng);
    const field = ['cand', 'fac', 'room'][rng.int(3)];
    child.genes[s][field] = fresh[field];
  }
  // 3. consolidation: point a few sessions at the room that is busiest in the parent's timetable
  if (rng.chance(opts.consolidationMutationRate) && parent.decoded) {
    const load = new Map();
    for (const e of problem.fixedEntries.concat(parent.decoded.entries)) {
      const room = idOf(e.classroom);
      load.set(room, (load.get(room) || 0) + 1);
    }
    const times = 1 + rng.int(3);
    for (let t = 0; t < times; t += 1) {
      const s = rng.int(n);
      const rooms = problem.infos[s].rooms;
      if (rooms.length < 2) continue;
      let bestIdx = 0;
      rooms.forEach((room, idx) => {
        if ((load.get(idOf(room._id)) || 0) > (load.get(idOf(rooms[bestIdx]._id)) || 0)) bestIdx = idx;
      });
      child.genes[s].room = bestIdx;
    }
  }
}

function tournament(population, size, rng) {
  let winner = population[rng.int(population.length)];
  for (let k = 1; k < size; k += 1) {
    const challenger = population[rng.int(population.length)];
    if (challenger.eval.fitness > winner.eval.fitness) winner = challenger;
  }
  return winner;
}

// ============================================================================
// Step 5 - the main loop
// ============================================================================
// ctx is exactly what a strategy receives from generateTimetable().
// Returns { entries, unscheduled, report }.
function runGeneticAlgorithm(ctx, overrides = {}) {
  const opts = { ...GA_DEFAULTS, ...overrides, weights: { ...GA_DEFAULTS.weights, ...(overrides.weights || {}) } };
  checkOptions(opts);

  const startedAt = Date.now();
  const timeUp = () => Date.now() - startedAt >= opts.timeLimitMs;
  const rng = createRandom(opts.randomSeed);
  const problem = prepareProblem(ctx);
  const n = problem.infos.length;

  const report = {
    strategy: 'genetic',
    optimizedClaim: false, // never claimed here; see scripts/compareStrategies.js
    settings: { ...opts },
    sessions: n,
    periodsRequired: problem.totalPeriods,
    generations: 0,
    evaluations: 0,
    stopReason: 'no_sessions',
    timedOut: false,
    baseline: null,
    final: null,
    resultSource: null, // 'greedy_baseline' or 'evolved'
    improvedOverBaseline: null,
    seedReproducesGreedy: null,
    warnings: [],
  };

  if (n === 0) {
    report.elapsedMs = Date.now() - startedAt;
    return { entries: [], unscheduled: [], report };
  }

  // --- greedy baseline (kept untouched) ---
  let baseline = null;
  if (opts.seedWithGreedy) {
    const greedy = greedyStrategy(ctx);
    const decodedLike = {
      entries: greedy.entries,
      unscheduled: greedy.unscheduled,
      unscheduledPeriods: greedy.unscheduled.reduce((s, u) => s + u.periodsInSession, 0),
    };
    baseline = { ...decodedLike, eval: evaluate(problem, decodedLike, opts) };
    report.baseline = { fitness: baseline.eval.fitness, unscheduledPeriods: baseline.eval.unscheduledPeriods };
  }

  const score = (chromosome) => {
    const decoded = decode(problem, chromosome);
    report.evaluations += 1;
    return { chromosome, decoded, eval: evaluate(problem, decoded, opts) };
  };

  // --- initial population ---
  let population = [];
  if (baseline) {
    const seed = score(chromosomeFromGreedy(problem, baseline));
    report.seedReproducesGreedy = Math.abs(seed.eval.fitness - baseline.eval.fitness) < 1e-9;
    population.push(seed);
  }
  while (population.length < opts.populationSize) {
    if (population.length > 0 && timeUp()) break;
    const kind = population.length % 2 === 0 ? 'perturbed' : 'random';
    population.push(score(randomChromosome(problem, rng, kind)));
  }
  const byFitness = (a, b) => b.eval.fitness - a.eval.fitness;
  population.sort(byFitness);

  let best = population[0];
  let stagnant = 0;
  let stopReason = null;

  // --- generations ---
  while (!stopReason) {
    if (report.generations >= opts.maxGenerations) stopReason = 'max_generations';
    else if (stagnant >= opts.stagnationLimit) stopReason = 'stagnation';
    else if (timeUp()) stopReason = 'time_limit';
    if (stopReason) break;

    report.generations += 1;
    const children = [];
    while (children.length < opts.populationSize) {
      if (timeUp()) break;
      const parentA = tournament(population, opts.tournamentSize, rng);
      const parentB = tournament(population, opts.tournamentSize, rng);
      const child = rng.chance(opts.crossoverRate)
        ? crossover(parentA.chromosome, parentB.chromosome, rng)
        : cloneChromosome(parentA.chromosome);
      mutate(problem, child, parentA, rng, opts);
      children.push(score(child));
    }

    // Survivors = the best of parents AND children, so the best-so-far can never be lost.
    population = population.concat(children).sort(byFitness).slice(0, opts.populationSize);
    if (population[0].eval.fitness > best.eval.fitness + 1e-9) {
      best = population[0];
      stagnant = 0;
    } else {
      stagnant += 1;
    }
    if (children.length < opts.populationSize) stopReason = 'time_limit';
  }
  report.stopReason = stopReason;
  report.timedOut = stopReason === 'time_limit';

  // --- choose the final answer (baseline wins ties, so greedy is never replaced for no gain) ---
  const useBaseline = baseline && baseline.eval.fitness >= best.eval.fitness - 1e-9;
  const chosen = useBaseline ? baseline : { ...best.decoded, eval: best.eval };
  report.resultSource = useBaseline ? 'greedy_baseline' : 'evolved';
  report.improvedOverBaseline = baseline ? !useBaseline : null;
  report.final = {
    fitness: chosen.eval.fitness,
    unscheduledPeriods: chosen.eval.unscheduledPeriods,
    roomsUsed: chosen.eval.roomsUsed,
    terms: chosen.eval.terms,
    metrics: chosen.eval.metrics,
  };
  report.elapsedMs = Date.now() - startedAt;

  if (report.timedOut) {
    report.warnings.push(
      `Time limit (${opts.timeLimitMs} ms) reached after ${report.generations} generations. ` +
        'The best valid timetable found so far is returned; a longer limit may find a better one.'
    );
  }
  if (chosen.unscheduled.length > 0) {
    report.warnings.push(`${chosen.unscheduled.length} session(s) could not be scheduled - see "unscheduled".`);
  }

  return { entries: chosen.entries, unscheduled: chosen.unscheduled, report };
}

// ============================================================================
// Strategy wrapper + registration
// ============================================================================
let lastReport = null;

// This is what generateTimetable() calls for { "strategy": "genetic" }.
function geneticStrategy(ctx) {
  const { entries, unscheduled, report } = runGeneticAlgorithm(ctx);
  lastReport = report;
  // The API response has no field for GA details, so make a cut-short run visible on the server.
  report.warnings.forEach((w) => console.warn(`[genetic] ${w}`));
  return { entries, unscheduled };
}

registerStrategy('genetic', geneticStrategy);

module.exports = {
  GA_DEFAULTS,
  runGeneticAlgorithm,
  geneticStrategy,
  getLastReport: () => lastReport, // details of the most recent run through the API
  // exported for tests and the comparison script
  prepareProblem,
  decode,
  evaluate,
};
