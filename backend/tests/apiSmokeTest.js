// API SMOKE TEST: checks invalid inputs, duplicate handling, invalid ids and conflict detection
// against your RUNNING server and database.
//
//   1. Start the server:         npm start
//   2. Load sample data:         npm run seed
//   3. In a second terminal:     npm run test:api
//
// The test needs an EMPTY timetable (it creates and deletes timetable entries itself).
// If your timetable already has entries it stops and tells you. To let it clear the
// timetable first run:   CLEAR=true npm run test:api     (PowerShell: $env:CLEAR="true"; npm run test:api)
// Requires Node 18+ (built-in fetch).

const BASE = process.env.API_URL || 'http://localhost:5000/api';
let passed = 0;
let failed = 0;

async function call(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  try {
    json = await res.json();
  } catch (e) {
    /* response had no JSON body */
  }
  return { status: res.status, json };
}

function expect(name, condition, extra) {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failed += 1;
    console.log(`  FAIL  ${name}${extra ? '  -> ' + extra : ''}`);
  }
}
const expectStatus = (name, res, status) =>
  expect(`${name} (HTTP ${status})`, res.status === status, `got ${res.status}: ${JSON.stringify(res.json)}`);
const violationTypes = (res) => ((res.json && res.json.details) || []).map((v) => v.type);

async function main() {
  console.log(`Testing ${BASE}\n`);

  const health = await call('GET', '/health');
  expectStatus('server is up', health, 200);

  // Look up the seeded records.
  const [fac, sec, sub, room] = await Promise.all([
    call('GET', '/faculty'),
    call('GET', '/sections'),
    call('GET', '/subjects'),
    call('GET', '/classrooms'),
  ]);
  const idMap = (res, key) => Object.fromEntries((res.json.data || []).map((d) => [d[key], d._id]));
  const F = idMap(fac, 'facultyId');
  const S = idMap(sec, 'sectionId');
  const SUB = idMap(sub, 'subjectCode');
  const R = idMap(room, 'roomId');
  if (!F.F001 || !S['CSE-3A'] || !SUB.CS301 || !R.CR101) {
    console.log('\nSample data not found. Run "npm run seed" first.');
    process.exit(1);
  }

  console.log('\nInvalid ids, missing records');
  expectStatus('malformed id is rejected', await call('GET', '/faculty/123'), 400);
  expectStatus('unknown id returns 404', await call('GET', '/faculty/000000000000000000000000'), 404);
  expectStatus('unknown route returns 404', await call('GET', '/nothing-here'), 404);

  console.log('\nValidation and duplicates');
  expectStatus('missing required fields', await call('POST', '/faculty', { facultyId: 'T1' }), 400);
  expectStatus('unknown field is rejected', await call('POST', '/faculty', { facultyId: 'T1', name: 'x', department: 'CSE', email: 'x@y.com', hack: 1 }), 400);
  expectStatus('bad email is rejected', await call('POST', '/faculty', { facultyId: 'T1', name: 'x', department: 'CSE', email: 'nope' }), 400);
  expectStatus('duplicate facultyId is rejected', await call('POST', '/faculty', { facultyId: 'F001', name: 'Dup', department: 'CSE', email: 'dup@example.edu' }), 409);
  expectStatus('facultyId cannot be changed', await call('PATCH', `/faculty/${F.F001}`, { facultyId: 'NEW' }), 400);
  expectStatus('bad roomType is rejected', await call('POST', '/classrooms', { roomId: 'T2', roomName: 'x', capacity: 10, roomType: 'garage' }), 400);
  expectStatus('negative capacity is rejected', await call('POST', '/classrooms', { roomId: 'T2', roomName: 'x', capacity: -5, roomType: 'classroom' }), 400);
  expectStatus('periodsPerWeek must be a multiple of periodsPerSession', await call('POST', '/subjects', {
    subjectCode: 'T3', subjectName: 'x', department: 'CSE', semester: 3, subjectType: 'theory',
    periodsPerWeek: 3, periodsPerSession: 2, faculty: [F.F001],
  }), 400);
  expectStatus('subject with a non-existent faculty is rejected', await call('POST', '/subjects', {
    subjectCode: 'T3', subjectName: 'x', department: 'CSE', semester: 3, subjectType: 'theory',
    periodsPerWeek: 3, periodsPerSession: 1, faculty: ['000000000000000000000000'],
  }), 400);
  expectStatus('overlapping time slot is rejected', await call('POST', '/timeslots', { dayOfWeek: 'Monday', startTime: '09:30', endTime: '10:00' }), 400);
  expectStatus('endTime before startTime is rejected', await call('POST', '/timeslots', { dayOfWeek: 'Saturday', startTime: '10:00', endTime: '09:00' }), 400);
  expectStatus('faculty used by a subject cannot be deleted', await call('DELETE', `/faculty/${F.F001}`), 409);

  console.log('\nTimetable conflict detection');
  const existing = await call('GET', '/timetable');
  if (existing.json.count > 0) {
    if (process.env.CLEAR === 'true') {
      await call('DELETE', '/timetable?confirm=true');
      console.log('  (existing timetable cleared because CLEAR=true)');
    } else {
      console.log(`  The timetable already has ${existing.json.count} entries. Re-run with CLEAR=true to let this test delete them.`);
      process.exit(1);
    }
  }

  const entry = (over = {}) => ({
    section: S['CSE-3A'], subject: SUB.CS301, faculty: F.F001, classroom: R.CR101,
    dayOfWeek: 'Monday', startTime: '09:00', endTime: '09:50', ...over,
  });

  expectStatus('body without required fields', await call('POST', '/timetable', { section: S['CSE-3A'] }), 400);
  expectStatus('invalid ObjectId in body', await call('POST', '/timetable', entry({ faculty: 'abc' })), 400);
  expectStatus('invalid day', await call('POST', '/timetable', entry({ dayOfWeek: 'Funday' })), 400);
  expectStatus('invalid time format', await call('POST', '/timetable', entry({ startTime: '9am' })), 400);

  const first = await call('POST', '/timetable', entry());
  expectStatus('valid entry is created', first, 201);

  const sameAgain = await call('POST', '/timetable', entry());
  expectStatus('exact duplicate is rejected', sameAgain, 409);
  expect('...reported as section/faculty/classroom clash',
    ['SECTION_CLASH', 'FACULTY_CLASH', 'CLASSROOM_CLASH'].every((t) => violationTypes(sameAgain).includes(t)));

  const facultyClash = await call('POST', '/timetable', entry({ section: S['CSE-3B'], classroom: R.CR102 }));
  expectStatus('same teacher, same time, other section', facultyClash, 409);
  expect('...reported as FACULTY_CLASH', violationTypes(facultyClash).includes('FACULTY_CLASH'));

  const roomClash = await call('POST', '/timetable', entry({ section: S['CSE-3B'], subject: SUB.CS304, faculty: F.F004 }));
  expectStatus('same room, same time, other section', roomClash, 409);
  expect('...reported as CLASSROOM_CLASH', violationTypes(roomClash).includes('CLASSROOM_CLASH'));

  const labInClassroom = await call('POST', '/timetable', entry({ subject: SUB.CS351, dayOfWeek: 'Tuesday' }));
  expectStatus('lab subject in a normal classroom', labInClassroom, 422);
  expect('...reported as ROOM_TYPE', violationTypes(labInClassroom).includes('ROOM_TYPE'));

  const smallRoom = await call('POST', '/classrooms', { roomId: 'TEST-SMALL', roomName: 'Tiny test room', capacity: 10, roomType: 'classroom' });
  expectStatus('test room created', smallRoom, 201);
  if (smallRoom.status === 201) {
    const tooSmall = await call('POST', '/timetable', entry({ classroom: smallRoom.json.data._id, dayOfWeek: 'Tuesday' }));
    expectStatus('room too small for the section', tooSmall, 422);
    expect('...reported as CAPACITY', violationTypes(tooSmall).includes('CAPACITY'));
    await call('DELETE', `/classrooms/${smallRoom.json.data._id}`);
  }

  // F002 is unavailable Monday 09:00-10:40; use the 09:50 period so the section itself is free.
  const unavailable = await call('POST', '/timetable', entry({
    subject: SUB.CS302, faculty: F.F002, classroom: R.CR102, startTime: '09:50', endTime: '10:40',
  }));
  expectStatus('faculty unavailable at that time', unavailable, 422);
  expect('...reported as FACULTY_AVAILABILITY', violationTypes(unavailable).includes('FACULTY_AVAILABILITY'));

  const breakSlot = await call('POST', '/timetable', entry({ dayOfWeek: 'Tuesday', startTime: '10:40', endTime: '10:55' }));
  expectStatus('break time is not a teaching slot', breakSlot, 422);
  expect('...reported as NOT_WORKING_SLOT', violationTypes(breakSlot).includes('NOT_WORKING_SLOT'));

  const wrongTeacher = await call('POST', '/timetable', entry({ faculty: F.F004, dayOfWeek: 'Tuesday' }));
  expectStatus('faculty not assigned to the subject', wrongTeacher, 422);

  expectStatus('section with timetable entries cannot be deleted', await call('DELETE', `/sections/${S['CSE-3A']}`), 409);

  if (first.status === 201) {
    expectStatus('entry can be deleted', await call('DELETE', `/timetable/${first.json.data._id}`), 200);
  }

  console.log('\nGeneration, validation and utilization');
  const dry = await call('POST', '/timetable/generate', { dryRun: true });
  expectStatus('dry run (greedy) succeeds', dry, 200);
  expect('dry run schedules every session', dry.json.data && dry.json.data.unscheduled.length === 0, JSON.stringify(dry.json.data && dry.json.data.unscheduled));
  expect('result is NOT claimed to be optimized', dry.json.data && dry.json.data.optimized === false);
  // The genetic strategy IS now registered; test a truly unknown strategy name.
  expectStatus('unknown strategy is rejected', await call('POST', '/timetable/generate', { strategy: 'no-such-strategy', dryRun: true }), 400);
  // GA dry run should also succeed.
  const dryGA = await call('POST', '/timetable/generate', { strategy: 'genetic', dryRun: true });
  expectStatus('genetic algorithm dry run succeeds', dryGA, 200);
  expect('genetic dry run schedules every session', dryGA.json.data && dryGA.json.data.unscheduled.length === 0, JSON.stringify(dryGA.json.data && dryGA.json.data.unscheduled));
  expect('genetic result is NOT claimed to be optimized', dryGA.json.data && dryGA.json.data.optimized === false);
  expectStatus('bad option type is rejected', await call('POST', '/timetable/generate', { dryRun: 'yes' }), 400);

  const gen = await call('POST', '/timetable/generate', {});
  expectStatus('timetable is generated and saved', gen, 201);
  expectStatus('generating again without replaceExisting is blocked', await call('POST', '/timetable/generate', {}), 409);

  const check = await call('GET', '/timetable/validate');
  expectStatus('saved timetable can be validated', check, 200);
  expect('saved timetable has no hard-constraint violations', check.json.data.isValid === true);
  expect('saved timetable meets all weekly periods', check.json.data.isComplete === true);

  const util = await call('GET', '/utilization');
  expectStatus('utilization report', util, 200);
  expect('utilization percentages are between 0 and 100',
    util.json.data.results.every((r) => r.utilizationPercentage >= 0 && r.utilizationPercentage <= 100));
  expectStatus('utilization snapshot is saved', await call('POST', '/utilization/evaluate'), 201);
  const history = await call('GET', '/utilization/history');
  expect('utilization history has saved results', history.json.count > 0);
  expectStatus('invalid classroom filter is rejected', await call('GET', '/utilization?classroom=xyz'), 400);

  // Clean up the timetable this test generated (it was empty when we started).
  await call('DELETE', '/timetable?confirm=true');

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('\nCould not run the test - is the server running?', err.message);
  process.exit(1);
});
