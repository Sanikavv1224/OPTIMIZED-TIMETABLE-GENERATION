// Loads the sample data into MongoDB.
//
//   npm run seed          -> ADDS the sample records. Records that already exist are skipped,
//                            nothing is overwritten or deleted.
//   npm run seed:reset    -> first DELETES everything in the 8 timetable collections
//                            (faculties, sections, ... timetables), then adds the sample data.
//                            Only these 8 collections are touched.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Faculty = require('../models/Faculty');
const Section = require('../models/Section');
const Subject = require('../models/Subject');
const Classroom = require('../models/Classroom');
const TimeSlot = require('../models/TimeSlot');
const FacultyAvailability = require('../models/FacultyAvailability');
const Timetable = require('../models/Timetable');
const UtilizationResult = require('../models/UtilizationResult');
const data = require('./sampleData');

const reset = process.argv.includes('--reset');

// Creates `doc` unless a document matching `query` already exists. Returns the document.
async function createIfMissing(Model, query, doc, counters) {
  const existing = await Model.findOne(query);
  if (existing) {
    counters.skipped += 1;
    return existing;
  }
  counters.created += 1;
  return Model.create(doc); // runs all validation
}

async function run() {
  await connectDB();

  if (reset) {
    console.log('--reset given: deleting all timetable-project data...');
    for (const Model of [UtilizationResult, Timetable, FacultyAvailability, Subject, Section, Classroom, TimeSlot, Faculty]) {
      await Model.deleteMany({});
    }
  }

  const c = { created: 0, skipped: 0 };

  // Faculty (kept in a map so subjects/availability can point to the real _id)
  const facultyByBusinessId = new Map();
  for (const f of data.faculty) {
    const doc = await createIfMissing(Faculty, { facultyId: f.facultyId }, f, c);
    facultyByBusinessId.set(f.facultyId, doc._id);
  }

  for (const s of data.sections) {
    await createIfMissing(Section, { sectionId: s.sectionId }, s, c);
  }

  for (const r of data.classrooms) {
    await createIfMissing(Classroom, { roomId: r.roomId }, r, c);
  }

  for (const t of data.timeSlots) {
    await createIfMissing(
      TimeSlot,
      { dayOfWeek: t.dayOfWeek, startTime: t.startTime, endTime: t.endTime },
      t,
      c
    );
  }

  for (const s of data.subjects) {
    const { facultyIds, ...rest } = s;
    await createIfMissing(
      Subject,
      { subjectCode: s.subjectCode },
      { ...rest, faculty: facultyIds.map((id) => facultyByBusinessId.get(id)) },
      c
    );
  }

  for (const a of data.availability) {
    const { facultyId, ...rest } = a;
    const facultyObjectId = facultyByBusinessId.get(facultyId);
    await createIfMissing(
      FacultyAvailability,
      { faculty: facultyObjectId, dayOfWeek: a.dayOfWeek, startTime: a.startTime, endTime: a.endTime },
      { ...rest, faculty: facultyObjectId },
      c
    );
  }

  console.log(`Seed finished: ${c.created} records created, ${c.skipped} already existed.`);
}

run()
  .catch((err) => {
    console.error('Seeding failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
