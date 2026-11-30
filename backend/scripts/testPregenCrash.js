// Isolated Verification Test: Pre-generated ObjectIds Crash Recovery
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const path = require('path');
const fs = require('fs');
const { EJSON } = require('bson');
const { restore } = require('./restoreDB');
const mceData = require('../seed/mceData');

async function runTest() {
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
  console.log('Testing pre-generated ObjectId crash recovery on isolated DB: test_pregen_crash_verify');
  const conn = await mongoose.createConnection(uri, { dbName: 'test_pregen_crash_verify' }).asPromise();
  const db = conn.db;

  const backupDir = path.join(__dirname, '..', 'backups', 'backup-2026-10-30T19-35-26-873Z');
  const manifest = JSON.parse(fs.readFileSync(path.join(backupDir, 'manifest.json'), 'utf8'));

  // 1. Seed initial state from backup
  for (const [colName, count] of Object.entries(manifest.collections)) {
    const raw = fs.readFileSync(path.join(backupDir, colName + '.json'), 'utf8');
    const docs = EJSON.parse(raw);
    if (docs.length > 0) await db.collection(colName).insertMany(docs);
  }
  console.log('✔ Initial state seeded from backup.');

  // 2. Unrelated documents added AFTER backup with colliding business keys (CSE-5D and CRB1)
  const unrelatedSectionId = new mongoose.Types.ObjectId();
  const unrelatedRoomId = new mongoose.Types.ObjectId();

  await db.collection('sections').insertOne({
    _id: unrelatedSectionId,
    sectionId: 'CSE-5D',
    department: 'CSE',
    semester: 5,
    studentCount: 75,
    note: 'Unrelated CSE-5D added by admin after backup',
  });

  await db.collection('classrooms').insertOne({
    _id: unrelatedRoomId,
    roomId: 'CRB1',
    capacity: 150,
    roomType: 'classroom',
    department: 'CSE',
    note: 'Unrelated CRB1 added by admin after backup',
  });
  console.log('✔ Unrelated documents with colliding business keys CSE-5D and CRB1 added.');

  // 3. Setup temporary backup directory
  const tempBackupDir = path.join(__dirname, '..', 'backups', 'test-temp-pregen-crash');
  if (!fs.existsSync(tempBackupDir)) fs.mkdirSync(tempBackupDir, { recursive: true });
  fs.copyFileSync(path.join(backupDir, 'manifest.json'), path.join(tempBackupDir, 'manifest.json'));
  for (const col of Object.keys(manifest.collections)) {
    fs.copyFileSync(path.join(backupDir, col + '.json'), path.join(tempBackupDir, col + '.json'));
  }

  // 4. Pre-generate all MCE ObjectIds BEFORE inserting any document
  const stagedSections = mceData.sections.map((s) => ({ ...s, _id: new mongoose.Types.ObjectId() }));
  const stagedClassrooms = mceData.classrooms.map((c) => ({ ...c, _id: new mongoose.Types.ObjectId() }));
  const stagedFaculty = mceData.faculty.map((f) => ({ ...f, _id: new mongoose.Types.ObjectId() }));
  const stagedSubjects = mceData.subjects.map((sub) => ({ ...sub, _id: new mongoose.Types.ObjectId() }));
  const stagedSlots = mceData.timeSlots.map((t) => ({ ...t, _id: new mongoose.Types.ObjectId() }));

  const durableIds = {
    sections: stagedSections.map((s) => s._id.toString()),
    classrooms: stagedClassrooms.map((c) => c._id.toString()),
    faculties: stagedFaculty.map((f) => f._id.toString()),
    subjects: stagedSubjects.map((sub) => sub._id.toString()),
    timeslots: stagedSlots.map((t) => t._id.toString()),
  };

  // Persist to disk BEFORE any insertMany call
  fs.writeFileSync(
    path.join(tempBackupDir, 'inserted-ids.json'),
    JSON.stringify(durableIds, null, 2),
    'utf8'
  );
  console.log('✔ Complete pre-generated ObjectIds durably written to inserted-ids.json BEFORE insertion.');

  // 5. Simulate a partial insertion where only sections are inserted, then process CRASHES
  await db.collection('sections').insertMany(stagedSections);
  console.log('✔ Staged MCE sections inserted. SIMULATING PROCESS CRASH BEFORE CLASSROOMS/FACULTY...');

  // 6. Recovery process runs (reading ONLY from disk)
  await restore(tempBackupDir, { targetDb: db });

  // 7. Verify Results:
  console.log('\n--- VERIFICATION RESULTS ---');

  // A. Were the inserted MCE sections removed by their pre-generated ObjectIds?
  const mceSectionsInDb = await db
    .collection('sections')
    .find({ _id: { $in: stagedSections.map((s) => s._id) } })
    .toArray();
  console.log('All MCE inserted sections removed by pre-generated ObjectId:', mceSectionsInDb.length === 0);

  // B. Did the unrelated document with colliding key CSE-5D survive untouched?
  const unrelatedSec = await db.collection('sections').findOne({ _id: unrelatedSectionId });
  console.log('Unrelated Section CSE-5D survived untouched:', unrelatedSec !== null && unrelatedSec.studentCount === 75);

  // C. Did the unrelated document with colliding key CRB1 survive untouched?
  const unrelatedRoom = await db.collection('classrooms').findOne({ _id: unrelatedRoomId });
  console.log('Unrelated Room CRB1 survived untouched:', unrelatedRoom !== null && unrelatedRoom.capacity === 150);

  // D. Are all original backed-up sections restored?
  const origSecA = await db.collection('sections').findOne({ sectionId: 'CSE-5A' });
  const origSecB = await db.collection('sections').findOne({ sectionId: 'CSE-5B' });
  const origSecC = await db.collection('sections').findOne({ sectionId: 'CSE-5C' });
  console.log('Original Section CSE-5A intact:', origSecA !== null && origSecA.studentCount === 60);
  console.log('Original Section CSE-5B intact:', origSecB !== null && origSecB.studentCount === 55);
  console.log('Original Section CSE-5C intact:', origSecC !== null && origSecC.studentCount === 50);

  // Cleanup
  fs.rmSync(tempBackupDir, { recursive: true, force: true });
  await db.dropDatabase();
  await conn.close();
  console.log('Isolated verification DB dropped cleanly.');
}

runTest()
  .catch((err) => {
    console.error('Test failed:', err);
    process.exitCode = 1;
  });

