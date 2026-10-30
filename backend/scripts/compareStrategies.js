// FAIR COMPARISON: Greedy vs Genetic Algorithm on IDENTICAL input data (no database needed).
//
//   node scripts/compareStrategies.js            (or: npm run compare)
//   node scripts/compareStrategies.js --seeds=5  (fewer GA runs = faster)
//
// How the comparison is kept fair:
//   * Both algorithms receive the very same input (same sections, rooms, slots, availability,
//     same preserved entries). Nothing is saved anywhere.
//   * Every result is scored by ONE neutral scorer (below) that is independent of the GA's
//     fitness number, and every result is checked by auditTimetable() for hard-constraint
//     violations.
//   * Greedy is deterministic (one run). The GA is random, so it is run with several fixed
//     seeds and we report min / mean / max, never just the best run.
//   * The GA is run twice: SEEDED (starts from the greedy answer, so it cannot end up worse
//     under its own fitness) and UNSEEDED (a pure GA, which has to find good solutions itself).
//   * Run time is reported. The GA gets much more computing time than greedy.
//
// The final verdict line follows a rule that was written BEFORE looking at results (see verdict()).
const { buildDataset, buildTightDataset } = require('../tests/helpers');
const { greedyStrategy, scoreTimetable } = require('../services/timetableGenerator');
const { auditTimetable } = require('../services/constraintValidator');
const { calculateUtilization } = require('../services/utilizationCalculator');
const ga = require('../services/geneticAlgorithm');

const seedsArg = process.argv.find((a) => a.startsWith('--seeds='));
const SEED_COUNT = seedsArg ? parseInt(seedsArg.split('=')[1], 10) : 10;
const SEEDS = Array.from({ length: SEED_COUNT }, (_, i) => i + 1);

const makeCtx = (data) => {
  const availabilityByFaculty = new Map();
  for (const rec of data.availability) {
    if (!availabilityByFaculty.has(rec.faculty)) availabilityByFaculty.set(rec.faculty, []);
    availabilityByFaculty.get(rec.faculty).push(rec);
  }
  return {
    sections: data.sections,
    subjects: data.subjects,
    classrooms: data.classrooms,
    timeSlots: data.timeSlots,
    availabilityByFaculty,
    fixedEntries: [], // add entries here to test "preserve other sections"
  };
};

// The neutral scorer: same formulas for every algorithm.
function neutralScore(data, result) {
  const util = calculateUtilization({
    classrooms: data.classrooms,
    timeSlots: data.timeSlots,
    timetableEntries: result.entries,
  });
  const used = util.results.filter((r) => r.occupiedPeriods > 0);
  const slots = util.results.length ? util.results[0].totalAvailablePeriods : 0;
  const occupied = used.reduce((s, r) => s + r.occupiedPeriods, 0);
  const m = scoreTimetable({ ...data, entries: result.entries });
  const audit = auditTimetable({ ...data, entries: result.entries });
  return {
    periodsScheduled: result.entries.length,
    unscheduledSessions: result.unscheduled.length,
    hardViolations: audit.violations.length,
    roomsUsed: used.length,
    meanUsedRoomUtil: used.length && slots ? (occupied / (used.length * slots)) * 100 : 0,
    unusedSeatPct: m.averageUnusedSeatPercent,
    idlePeriods: m.idlePeriodsBetweenClasses,
    repeatedSubjectDays: m.sameSubjectRepeatedOnDay,
  };
}

const METRICS = [
  ['periodsScheduled', 'periods scheduled', 'higher'],
  ['unscheduledSessions', 'unscheduled sessions', 'lower'],
  ['hardViolations', 'hard-constraint violations', 'lower'],
  ['roomsUsed', 'rooms used', 'lower'],
  ['meanUsedRoomUtil', 'mean utilization of used rooms %', 'higher'],
  ['unusedSeatPct', 'unused seats %', 'lower'],
  ['idlePeriods', 'idle periods between classes', 'lower'],
  ['repeatedSubjectDays', 'repeated 1-period subject/day', 'lower'],
];

const fmt = (x) => (Number.isInteger(x) ? String(x) : x.toFixed(2));
const stats = (values) => ({
  min: Math.min(...values),
  max: Math.max(...values),
  mean: values.reduce((s, v) => s + v, 0) / values.length,
});

// Pre-declared rule: the GA "improves" on greedy only if, over all seeds,
//  - every run is valid (no hard violations) and never schedules fewer periods than greedy, AND
//  - in at least 80% of runs it uses fewer rooms OR gives higher mean utilization of used rooms
//    (the primary objective), without scheduling fewer periods.
function verdict(greedyScore, runs) {
  const allValid = runs.every((r) => r.score.hardViolations === 0);
  const neverLess = runs.every((r) => r.score.periodsScheduled >= greedyScore.periodsScheduled);
  const improved = runs.filter(
    (r) =>
      r.score.periodsScheduled >= greedyScore.periodsScheduled &&
      (r.score.roomsUsed < greedyScore.roomsUsed || r.score.meanUsedRoomUtil > greedyScore.meanUsedRoomUtil + 1e-9)
  ).length;
  const share = improved / runs.length;
  if (allValid && neverLess && share >= 0.8) return `SUPPORTED (${improved}/${runs.length} runs improve the primary objective)`;
  if (!allValid || !neverLess) return `NOT SUPPORTED (invalid or less complete runs exist)`;
  return `NOT SUPPORTED / INCONCLUSIVE (only ${improved}/${runs.length} runs improve the primary objective)`;
}

function runScenario(name, data) {
  console.log(`\n${'='.repeat(78)}\nSCENARIO: ${name}`);
  console.log(`  ${data.sections.length} sections, ${data.classrooms.length} rooms, ` +
    `${data.timeSlots.filter((t) => t.slotType === 'teaching').length} teaching slots/week\n`);

  const ctx = makeCtx(data);

  const t0 = Date.now();
  const greedyResult = greedyStrategy(ctx);
  const greedyMs = Date.now() - t0;
  const greedyScore = neutralScore(data, greedyResult);

  const variants = [];
  for (const [label, seedWithGreedy] of [['GA seeded with greedy', true], ['GA unseeded (pure)', false]]) {
    const runs = SEEDS.map((randomSeed) => {
      const start = Date.now();
      const r = ga.runGeneticAlgorithm(ctx, { randomSeed, seedWithGreedy });
      return { seed: randomSeed, score: neutralScore(data, r), ms: Date.now() - start, report: r.report };
    });
    variants.push({ label, runs });
  }

  // table: one row per metric
  const header = ['metric', 'greedy'];
  variants.forEach((v) => header.push(`${v.label}  min / mean / max`));
  console.log(header.join(' | '));
  for (const [key, title] of METRICS) {
    const row = [title, fmt(greedyScore[key])];
    for (const v of variants) {
      const s = stats(v.runs.map((r) => r.score[key]));
      row.push(`${fmt(s.min)} / ${fmt(s.mean)} / ${fmt(s.max)}`);
    }
    console.log(row.join(' | '));
  }
  const timeRow = ['run time ms', String(greedyMs)];
  for (const v of variants) {
    const s = stats(v.runs.map((r) => r.ms));
    timeRow.push(`${Math.round(s.min)} / ${Math.round(s.mean)} / ${Math.round(s.max)}`);
  }
  console.log(timeRow.join(' | '));

  console.log('');
  for (const v of variants) {
    const timedOut = v.runs.filter((r) => r.report.timedOut).length;
    console.log(`${v.label}: ${verdict(greedyScore, v.runs)}${timedOut ? `  [${timedOut} run(s) hit the time limit]` : ''}`);
  }
}

console.log(`Comparing greedy vs GA with ${SEED_COUNT} fixed seeds per GA variant (seeds 1..${SEED_COUNT}).`);
console.log('GA settings: ' + JSON.stringify({ ...ga.GA_DEFAULTS, weights: undefined }));
runScenario('sample data (plenty of rooms)', buildDataset());
runScenario('tight data (2 classrooms + 1 lab, Monday-Wednesday only)', buildTightDataset());
console.log('\nOnly call the GA "optimized" if the verdict above is SUPPORTED on data like yours.');
