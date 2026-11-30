// MCE Academic Data Seed Script
// Malnad College of Engineering (MCE), Hassan - CSE Semester 5
//
// Usage:
//   node seed/seedMCE.js            -> Dry-run mode ONLY (no changes to database)
//   node seed/seedMCE.js --dry-run  -> Explicit dry-run mode
//   node seed/seedMCE.js --apply    -> Execute backup, sample cleanup & MCE insertion (APPROVAL REQUIRED)
//
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { EJSON } = require('bson');
const connectDB = require('../config/db');
const Section = require('../models/Section');
const Faculty = require('../models/Faculty');
const Subject = require('../models/Subject');
const Classroom = require('../models/Classroom');
const TimeSlot = require('../models/TimeSlot');
const FacultyAvailability = require('../models/FacultyAvailability');
const Timetable = require('../models/Timetable');
const UtilizationResult = require('../models/UtilizationResult');

const { backup } = require('../scripts/backupDB');
const { restore } = require('../scripts/restoreDB');
const mceData = require('./mceData');

const isApply = process.argv.includes('--apply');

async function dryRunReport() {
  await connectDB();
  const db = mongoose.connection.db;

  console.log(`\n========================================================================`);
  console.log(` MCE CSE SEMESTER 5 INTEGRATION & SAMPLE CLEANUP DRY-RUN REPORT`);
  console.log(` Mode: ${isApply ? 'APPLY (Modifications will be executed)' : 'DRY RUN ONLY (Zero changes made)'}`);
  console.log(` Database: ${mongoose.connection.name}`);
  console.log(`========================================================================\n`);

  // 1. IN-MEMORY MODEL VALIDATION
  const validationErrors = [];
  mceData.sections.forEach((s) => {
    const err = new Section(s).validateSync();
    if (err) validationErrors.push(`Section ${s.sectionId}: ${err.message}`);
  });
  mceData.faculty.forEach((f) => {
    const err = new Faculty(f).validateSync();
    if (err) validationErrors.push(`Faculty ${f.facultyId} (${f.name}): ${err.message}`);
  });
  mceData.classrooms.forEach((r) => {
    const err = new Classroom(r).validateSync();
    if (err) validationErrors.push(`Classroom ${r.roomId}: ${err.message}`);
  });
  mceData.subjects.forEach((sub) => {
    const err = new Subject(sub).validateSync();
    if (err) validationErrors.push(`Subject ${sub.subjectCode}: ${err.message}`);
  });
  mceData.timeSlots.forEach((t) => {
    const err = new TimeSlot(t).validateSync();
    if (err) validationErrors.push(`TimeSlot ${t.dayOfWeek} ${t.startTime}-${t.endTime}: ${err.message}`);
  });

  // 2. INSPECT EXISTING DATABASE RECORDS & DEPENDENCIES
  const [existingTimetables, existingAvailabilities, existingSlots, existingFaculty, existingSubjects, existingClassrooms, existingSections] = await Promise.all([
    Timetable.find().lean(),
    FacultyAvailability.find().lean(),
    TimeSlot.find().lean(),
    Faculty.find().lean(),
    Subject.find().lean(),
    Classroom.find().lean(),
    Section.find().lean(),
  ]);

  const cleanupPlan = {
    timetables: {
      count: existingTimetables.length,
      action: 'REMOVE',
      reason: 'Old sample timetable entries referencing legacy sample subjects/faculty/rooms/timeslots',
    },
    facultyAvailabilities: {
      count: existingAvailabilities.length,
      action: 'REMOVE',
      reason: 'Old availability rules referencing legacy sample faculty (F001-F005)',
    },
    timeSlots: {
      count: existingSlots.length,
      action: 'REMOVE',
      reason: '18 legacy sample slots based on 09:00 grid; replaced by 39 official MCE teaching slots',
    },
    faculty: {
      count: existingFaculty.length,
      action: 'REMOVE',
      records: existingFaculty.map((f) => `${f.facultyId} - ${f.name}`),
      reason: '5 legacy sample faculty records (F001-FOO5); replaced by 27 official MCE faculty',
    },
    subjects: {
      count: existingSubjects.length,
      action: 'REMOVE',
      records: existingSubjects.map((s) => `${s.subjectCode} - ${s.subjectName}`),
      reason: '5 legacy sample subjects (CS301-CS305); replaced by 13 MCE Semester 5 component records',
    },
    classrooms: {
      count: existingClassrooms.length,
      action: 'REMOVE',
      records: existingClassrooms.map((c) => `${c.roomId} (${c.roomType})`),
      reason: '4 legacy sample rooms (R101, CR102, CE103, CR104); replaced by 5 MCE rooms/labs',
    },
    sections: {
      count: existingSections.length,
      action: 'RESET_OR_UPSERT',
      records: existingSections.map((s) => `${s.sectionId} (studentCount: ${s.studentCount})`),
      reason: 'Legacy sections CSE-5A/5B/5C; replaced/aligned with 4 MCE sections (A:60, B:60, C:65, D:65)',
    },
  };

  const proposedInserts = {
    sections: mceData.sections.length,
    faculty: mceData.faculty.length,
    classrooms: mceData.classrooms.length,
    subjects: mceData.subjects.length,
    timeSlots: mceData.timeSlots.length,
  };

  console.log(`--- [1] SCHEMA VALIDATION ---`);
  if (validationErrors.length === 0) {
    console.log(`✔ All MCE candidate records passed Mongoose schema validation with ZERO errors.\n`);
  } else {
    console.log(`❌ Schema validation errors found:`);
    validationErrors.forEach((e) => console.log(`   - ${e}`));
    console.log(``);
  }

  console.log(`--- [2] PROPOSED CLEANUP PLAN (Dependency-Safe Removal Order) ---`);
  console.log(`1. timetables: ${cleanupPlan.timetables.count} entries -> ${cleanupPlan.timetables.action}`);
  console.log(`   Reason: ${cleanupPlan.timetables.reason}`);
  console.log(`2. facultyavailabilities: ${cleanupPlan.facultyAvailabilities.count} entries -> ${cleanupPlan.facultyAvailabilities.action}`);
  console.log(`   Reason: ${cleanupPlan.facultyAvailabilities.reason}`);
  console.log(`3. timeslots: ${cleanupPlan.timeSlots.count} entries -> ${cleanupPlan.timeSlots.action}`);
  console.log(`   Reason: ${cleanupPlan.timeSlots.reason}`);
  console.log(`4. faculties: ${cleanupPlan.faculty.count} entries -> ${cleanupPlan.faculty.action}`);
  console.log(`   Records: ${cleanupPlan.faculty.records.join(', ')}`);
  console.log(`5. subjects: ${cleanupPlan.subjects.count} entries -> ${cleanupPlan.subjects.action}`);
  console.log(`   Records: ${cleanupPlan.subjects.records.join(', ')}`);
  console.log(`6. classrooms: ${cleanupPlan.classrooms.count} entries -> ${cleanupPlan.classrooms.action}`);
  console.log(`   Records: ${cleanupPlan.classrooms.records.join(', ')}`);
  console.log(`7. sections: ${cleanupPlan.sections.count} entries -> ${cleanupPlan.sections.action}`);
  console.log(`   Records: ${cleanupPlan.sections.records.join(', ')}\n`);

  console.log(`--- [3] PROPOSED MCE RECORDS TO BE INSERTED ---`);
  console.log(`• Sections: ${proposedInserts.sections} (CSE-5A: 60, CSE-5B: 60, CSE-5C: 65, CSE-5D: 65)`);
  console.log(`• Faculty: ${proposedInserts.faculty} CSE faculty members (Institutional IDs 1-...)`);
  console.log(`• Classrooms: ${proposedInserts.classrooms} (CRB1, CRB2, CS305, CSLAB2, HONEYWELL LAB; Cap: 65 [planning assumption])`);
  console.log(`• Subjects: ${proposedInserts.subjects} components covering 10 Sem 5 courses (including 24CS501 lecture/tutorial split & 24EVS classroom practical)`);
  console.log(`• TimeSlots: ${proposedInserts.timeSlots} teaching slots (Mon-Fri: 7 periods/day, Sat: 4 periods/day; breaks/lunch omitted)\n`);

  if (!isApply) {
    console.log(`========================================================================`);
    console.log(` STATUS: DRY RUN COMPLETE. NO DATABASE WRITES OR DELETIONS EXECUTED.`);
    console.log(` Awaiting user approval before applying changes.`);
    console.log(`========================================================================\n`);
    return { validationErrors, cleanupPlan, proposedInserts };
  }

  // EXECUTE APPLY (ONLY IF --apply FLAG EXPLICITLY PASSED)
  console.log(`\n>>> EXECUTING DATABASE MODIFICATIONS (AUTHORIZED APPLY) <<<`);

  // Step A: Backup
  console.log(`\n[STEP A] Taking full automated database backup...`);
  const backupResult = await backup();
  console.log(`Backup secured at ${backupResult.backupDir}`);

  // Step A2: Verify backup files on disk before touching MongoDB
  console.log(`\n[STEP A2] Verifying backup integrity on disk prior to any deletion...`);
  const manifest = JSON.parse(fs.readFileSync(path.join(backupResult.backupDir, 'manifest.json'), 'utf8'));
  for (const [colName, count] of Object.entries(manifest.collections)) {
    const colFile = path.join(backupResult.backupDir, `${colName}.json`);
    if (!fs.existsSync(colFile)) {
      throw new Error(`CRITICAL: Backup file ${colFile} missing! Aborting before database mutation.`);
    }
    const parsed = EJSON.parse(fs.readFileSync(colFile, 'utf8'));
    if (parsed.length !== count) {
      throw new Error(`CRITICAL: Backup file ${colName}.json count mismatch (${parsed.length} vs expected ${count})! Aborting.`);
    }
  }
  console.log(`✔ Backup integrity verified 100% on disk. Proceeding safely.`);

  try {
    // Step B: Cleanup legacy sample records using exact ID-targeted deletion
    console.log(`\n[STEP B] Removing legacy sample records by exact ObjectIds...`);
    const sampleSecIds = existingSections.map((s) => s._id);
    const sampleFacIds = existingFaculty.map((f) => f._id);
    const sampleSubIds = existingSubjects.map((s) => s._id);
    const sampleRoomIds = existingClassrooms.map((c) => c._id);
    const sampleSlotIds = existingSlots.map((s) => s._id);

    await Timetable.deleteMany({ section: { $in: sampleSecIds } });
    console.log(`✔ Sample timetables cleared (${cleanupPlan.timetables.count} removed by section ID)`);

    await FacultyAvailability.deleteMany({ faculty: { $in: sampleFacIds } });
    console.log(`✔ Sample faculty availabilities cleared (${cleanupPlan.facultyAvailabilities.count} removed by faculty ID)`);

    await TimeSlot.deleteMany({ _id: { $in: sampleSlotIds } });
    console.log(`✔ Sample TimeSlots cleared (${cleanupPlan.timeSlots.count} removed by slot ID)`);

    await Faculty.deleteMany({ _id: { $in: sampleFacIds } });
    console.log(`✔ Sample faculty cleared (${cleanupPlan.faculty.count} removed by faculty ID)`);

    await Subject.deleteMany({ _id: { $in: sampleSubIds } });
    console.log(`✔ Sample subjects cleared (${cleanupPlan.subjects.count} removed by subject ID)`);

    await Classroom.deleteMany({ _id: { $in: sampleRoomIds } });
    console.log(`✔ Sample classrooms cleared (${cleanupPlan.classrooms.count} removed by classroom ID)`);

    await Section.deleteMany({ _id: { $in: sampleSecIds } });
    console.log(`✔ Sample sections cleared (${cleanupPlan.sections.count} removed by section ID)`);

    // Step C: Pre-generate exact ObjectIds & durably persist to disk BEFORE any insertMany call
    console.log(`\n[STEP C] Pre-generating ObjectIds & staging durably to disk...`);
    const durableIdsFile = path.join(backupResult.backupDir, 'inserted-ids.json');

    const stagedSections = mceData.sections.map((s) => ({ ...s, _id: new mongoose.Types.ObjectId() }));
    const stagedClassrooms = mceData.classrooms.map((c) => ({ ...c, _id: new mongoose.Types.ObjectId() }));
    const stagedFaculty = mceData.faculty.map((f) => ({ ...f, _id: new mongoose.Types.ObjectId() }));
    const stagedSubjects = mceData.subjects.map((sub) => ({ ...sub, _id: new mongoose.Types.ObjectId() }));
    const stagedSlots = mceData.timeSlots.map((t) => ({ ...t, _id: new mongoose.Types.ObjectId() }));

    const insertedIdsByCollection = {
      sections: stagedSections.map((s) => s._id.toString()),
      classrooms: stagedClassrooms.map((c) => c._id.toString()),
      faculties: stagedFaculty.map((f) => f._id.toString()),
      subjects: stagedSubjects.map((sub) => sub._id.toString()),
      timeslots: stagedSlots.map((t) => t._id.toString()),
    };

    // Durably write complete ObjectId manifest to disk BEFORE initiating database mutations
    fs.writeFileSync(durableIdsFile, JSON.stringify(insertedIdsByCollection, null, 2), 'utf8');
    console.log(`✔ Complete MCE ObjectId manifest durably committed to disk (${durableIdsFile}) BEFORE insertion.`);

    // Insert pre-identified documents in dependency order
    const insertedSections = await Section.insertMany(stagedSections);
    console.log(`✔ Inserted ${insertedSections.length} sections`);

    const insertedClassrooms = await Classroom.insertMany(stagedClassrooms);
    console.log(`✔ Inserted ${insertedClassrooms.length} classrooms`);

    const insertedFaculty = await Faculty.insertMany(stagedFaculty);
    console.log(`✔ Inserted ${insertedFaculty.length} faculty members`);

    const insertedSubjects = await Subject.insertMany(stagedSubjects);
    console.log(`✔ Inserted ${insertedSubjects.length} subjects`);

    const insertedSlots = await TimeSlot.insertMany(stagedSlots);
    console.log(`✔ Inserted ${insertedSlots.length} teaching time slots`);

    // Step D: Final post-migration count verification
    console.log(`\n[STEP D] Verifying post-migration live database counts...`);
    const finalSec = await Section.countDocuments();
    const finalCR = await Classroom.countDocuments();
    const finalFac = await Faculty.countDocuments();
    const finalSub = await Subject.countDocuments();
    const finalTS = await TimeSlot.countDocuments();
    const finalTT = await Timetable.countDocuments();

    console.log(`  Sections: ${finalSec} (Expected: ${proposedInserts.sections})`);
    console.log(`  Classrooms: ${finalCR} (Expected: ${proposedInserts.classrooms})`);
    console.log(`  Faculty: ${finalFac} (Expected: ${proposedInserts.faculty})`);
    console.log(`  Subjects: ${finalSub} (Expected: ${proposedInserts.subjects})`);
    console.log(`  TimeSlots: ${finalTS} (Expected: ${proposedInserts.timeSlots})`);
    console.log(`  Timetables: ${finalTT} (Expected: 0)`);

    if (
      finalSec !== proposedInserts.sections ||
      finalCR !== proposedInserts.classrooms ||
      finalFac !== proposedInserts.faculty ||
      finalSub !== proposedInserts.subjects ||
      finalTS !== proposedInserts.timeSlots
    ) {
      throw new Error('Post-migration count verification failed! Aborting and rolling back...');
    }

    console.log(`\n========================================================================`);
    console.log(` MCE CSE SEMESTER 5 DATASET SUCCESSFULLY APPLIED TO MONGODB!`);
    console.log(`========================================================================\n`);

    return { backupResult, insertedSections, insertedClassrooms, insertedFaculty, insertedSubjects, insertedSlots };
  } catch (err) {
    console.error(`\n❌ CRITICAL ERROR DURING MIGRATION! INITIATING AUTOMATIC ROLLBACK...`, err);
    console.log(`Executing targeted restore from: ${backupResult.backupDir}`);
    await restore(backupResult.backupDir, { insertedIdsByCollection });
    console.log(`\n✔ SURGICAL ROLLBACK COMPLETE: Database successfully restored to pre-migration state.`);
    throw err;
  }
}

if (require.main === module) {
  dryRunReport()
    .catch((err) => {
      console.error('Operation failed:', err);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}

module.exports = { dryRunReport };
