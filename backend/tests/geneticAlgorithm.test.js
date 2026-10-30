// Tests for the Genetic Algorithm (no database needed).   Run with:  npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildDataset, buildTightDataset } = require('./helpers');
const { generateTimetable } = require('../services/timetableGenerator');
const { auditTimetable } = require('../services/constraintValidator');
const ga = require('../services/geneticAlgorithm'); // loading it registers the "genetic" strategy

// Small, fast settings so the tests run in a second or two.
const FAST = { populationSize: 12, maxGenerations: 15, stagnationLimit: 8, timeLimitMs: 5000 };

const makeCtx = (data, over = {}) => {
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
    fixedEntries: [],
    ...over,
  };
};

const audit = (data, entries) => auditTimetable({ ...data, entries });

test('"genetic" is registered and works through generateTimetable (same API as greedy)', () => {
  const data = buildDataset();
  const result = generateTimetable({ ...data, allSections: data.sections, fixedEntries: [] }, { strategy: 'genetic' });
  assert.equal(result.strategy, 'genetic');
  assert.equal(result.optimized, false); // never claimed automatically
  assert.equal(result.unscheduled.length, 0);
  assert.equal(result.entries.length, 42);
  assert.equal(result.validation.isValid, true);
  assert.equal(audit(data, result.entries).isComplete, true);
});

test('greedy still behaves exactly as before', () => {
  const data = buildDataset();
  const result = generateTimetable({ ...data, allSections: data.sections, fixedEntries: [] }, { strategy: 'greedy' });
  assert.equal(result.entries.length, 42);
  assert.equal(result.validation.isValid, true);
});

test('same random seed gives the same timetable', () => {
  const data = buildDataset();
  const a = ga.runGeneticAlgorithm(makeCtx(data), { ...FAST, randomSeed: 7 });
  const b = ga.runGeneticAlgorithm(makeCtx(data), { ...FAST, randomSeed: 7 });
  const strip = (r) => r.entries.map(({ _id, ...rest }) => rest);
  assert.deepEqual(strip(a), strip(b));
  assert.equal(a.report.final.fitness, b.report.final.fitness);
});

test('the greedy seed reproduces the greedy timetable exactly', () => {
  const data = buildDataset();
  const { report } = ga.runGeneticAlgorithm(makeCtx(data), FAST);
  assert.equal(report.seedReproducesGreedy, true);
});

test('result is never worse than the greedy baseline under the same fitness', () => {
  for (const [name, data] of [['sample', buildDataset()], ['tight', buildTightDataset()]]) {
    for (const seed of [1, 2, 3]) {
      const { report } = ga.runGeneticAlgorithm(makeCtx(data), { ...FAST, randomSeed: seed });
      assert.ok(
        report.final.fitness >= report.baseline.fitness - 1e-9,
        `${name} seed ${seed}: ${report.final.fitness} < ${report.baseline.fitness}`
      );
    }
  }
});

test('every GA timetable satisfies all hard constraints (sample and tight data, several seeds)', () => {
  for (const data of [buildDataset(), buildTightDataset()]) {
    for (const seed of [11, 22, 33]) {
      const r = ga.runGeneticAlgorithm(makeCtx(data), { ...FAST, randomSeed: seed });
      assert.deepEqual(audit(data, r.entries).violations, []);
    }
  }
});

test('also valid without the greedy seed (pure GA)', () => {
  const data = buildDataset();
  const r = ga.runGeneticAlgorithm(makeCtx(data), { ...FAST, seedWithGreedy: false });
  assert.deepEqual(audit(data, r.entries).violations, []);
  assert.equal(r.report.baseline, null);
});

test('a multi-period lab stays ONE session: back-to-back, one room, one teacher', () => {
  const data = buildDataset();
  const r = ga.runGeneticAlgorithm(makeCtx(data), { ...FAST, seedWithGreedy: false, randomSeed: 5 });
  for (const section of data.sections) {
    const labCode = section._id === 'CSE-5A' ? 'CS551' : 'CS351';
    const lab = r.entries.filter((e) => e.section === section._id && e.subject === labCode);
    assert.equal(lab.length, 2);
    assert.equal(lab[0].dayOfWeek, lab[1].dayOfWeek);
    assert.equal(lab[0].classroom, lab[1].classroom);
    assert.equal(lab[0].faculty, lab[1].faculty);
    assert.equal(lab[0].endTime, lab[1].startTime);
  }
});

test('entries of other sections are preserved and respected', () => {
  const data = buildDataset();
  const first = generateTimetable(
    { ...data, sections: data.sections.filter((s) => s._id === 'CSE-3A'), allSections: data.sections, fixedEntries: [] },
    { strategy: 'greedy' }
  );
  const fixed = first.entries;
  const second = generateTimetable(
    { ...data, sections: data.sections.filter((s) => s._id === 'CSE-3B'), allSections: data.sections, fixedEntries: fixed },
    { strategy: 'genetic' }
  );
  assert.equal(second.unscheduled.length, 0);
  assert.ok(second.entries.every((e) => e.section === 'CSE-3B')); // nothing created for 3A
  assert.deepEqual(audit(data, [...fixed, ...second.entries]).violations, []); // no clashes with 3A
});

test('unscheduled sessions are reported accurately', () => {
  const data = buildDataset();
  data.sections = data.sections.map((s) => (s._id === 'CSE-3A' ? { ...s, studentCount: 500 } : s));
  const r = ga.runGeneticAlgorithm(makeCtx(data), FAST);
  const failed = r.unscheduled.filter((u) => u.sectionId === 'CSE-3A');
  assert.equal(failed.length, 14); // all 14 weekly sessions of CSE-3A
  assert.ok(failed.every((u) => u.reason.includes('No classroom is suitable')));
  assert.equal(r.entries.filter((e) => e.section === 'CSE-3A').length, 0);
  // Counting check: scheduled periods + unscheduled periods = required periods
  const unschedPeriods = r.unscheduled.reduce((s, u) => s + u.periodsInSession, 0);
  assert.equal(r.entries.length + unschedPeriods, r.report.periodsRequired);
  assert.ok(r.report.warnings.some((w) => w.includes('could not be scheduled')));
});

test('impossible demand (one teaching slot) is reported, and what was placed is valid', () => {
  const data = buildDataset();
  data.timeSlots = data.timeSlots.filter(
    (t) => t.slotType !== 'teaching' || (t.dayOfWeek === 'Monday' && t.startTime === '13:25')
  );
  const r = ga.runGeneticAlgorithm(makeCtx(data), FAST);
  assert.ok(r.unscheduled.length > 0);
  assert.ok(r.unscheduled.every((u) => u.reason.length > 0));
  assert.deepEqual(audit(data, r.entries).violations, []);
});

test('time limit: stops safely, keeps a valid best-so-far, and says so', () => {
  const data = buildDataset();
  const r = ga.runGeneticAlgorithm(makeCtx(data), { ...FAST, timeLimitMs: 1, maxGenerations: 1000, stagnationLimit: 1000 });
  assert.equal(r.report.stopReason, 'time_limit');
  assert.equal(r.report.timedOut, true);
  assert.ok(r.report.warnings.some((w) => w.includes('Time limit')));
  assert.deepEqual(audit(data, r.entries).violations, []);
  assert.ok(r.report.final.fitness >= r.report.baseline.fitness - 1e-9);
});

test('no sessions to schedule gives an empty result', () => {
  const data = buildDataset();
  const r = ga.runGeneticAlgorithm(makeCtx({ ...data, subjects: [] }), FAST);
  assert.deepEqual(r.entries, []);
  assert.deepEqual(r.unscheduled, []);
});

test('invalid settings are rejected', () => {
  const ctx = makeCtx(buildDataset());
  assert.throws(() => ga.runGeneticAlgorithm(ctx, { populationSize: 1 }), /populationSize/);
  assert.throws(() => ga.runGeneticAlgorithm(ctx, { crossoverRate: 2 }), /crossoverRate/);
  assert.throws(() => ga.runGeneticAlgorithm(ctx, { weights: { consolidation: 0.9 } }), /weights/);
});
