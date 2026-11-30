const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateUtilization, percentage } = require('../services/utilizationCalculator');

const slot = (dayOfWeek, startTime, endTime, slotType = 'teaching') => ({ dayOfWeek, startTime, endTime, slotType });
const rooms = [
  { _id: 'r1', roomId: 'R1', roomName: 'Room 1' },
  { _id: 'r2', roomId: 'R2', roomName: 'Room 2' },
];
const entry = (classroom, dayOfWeek, startTime, endTime) => ({ classroom, dayOfWeek, startTime, endTime });

test('percentage() never divides by zero', () => {
  assert.equal(percentage(0, 0), 0);
  assert.equal(percentage(5, 0), 0);
  assert.equal(percentage(1, 3), 33.33);
});

test('utilization = occupied / total teaching periods * 100 (breaks are not counted)', () => {
  const timeSlots = [
    slot('Monday', '09:00', '10:00'),
    slot('Monday', '10:00', '10:15', 'break'), // not a teaching period
    slot('Monday', '10:15', '11:15'),
    slot('Tuesday', '09:00', '10:00'),
    slot('Tuesday', '10:00', '11:00'),
  ];
  const timetableEntries = [
    entry('r1', 'Monday', '09:00', '10:00'),
    entry('r1', 'Tuesday', '09:00', '10:00'),
    entry('r2', 'Monday', '10:15', '11:15'),
    entry('r2', 'Monday', '10:00', '10:15'), // in a break slot -> ignored
  ];
  const { results, overall } = calculateUtilization({ classrooms: rooms, timeSlots, timetableEntries });

  assert.equal(results[0].totalAvailablePeriods, 4);
  assert.equal(results[0].occupiedPeriods, 2);
  assert.equal(results[0].utilizationPercentage, 50);
  assert.equal(results[1].occupiedPeriods, 1);
  assert.equal(results[1].utilizationPercentage, 25);
  assert.equal(overall.utilizationPercentage, 37.5); // 3 of 8
});

test('zero teaching slots gives 0% (no NaN / Infinity)', () => {
  const { results, overall } = calculateUtilization({ classrooms: rooms, timeSlots: [], timetableEntries: [] });
  assert.equal(results[0].utilizationPercentage, 0);
  assert.equal(overall.utilizationPercentage, 0);
  assert.ok(Number.isFinite(results[0].utilizationPercentage));
});

test('an unused room is 0% and a fully used room is 100%', () => {
  const timeSlots = [slot('Monday', '09:00', '10:00')];
  const { results } = calculateUtilization({
    classrooms: rooms,
    timeSlots,
    timetableEntries: [entry('r1', 'Monday', '09:00', '10:00')],
  });
  assert.equal(results[0].utilizationPercentage, 100);
  assert.equal(results[1].utilizationPercentage, 0);
});
