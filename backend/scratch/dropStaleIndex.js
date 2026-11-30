const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

async function fixIndexes() {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log('Connected to MongoDB');

  const coll = mongoose.connection.db.collection('timetables');
  const indexes = await coll.indexes();
  console.log('Current indexes:', indexes.map(i => i.name));

  const stale = indexes.find(i => i.name === 'section_1_dayOfWeek_1_startTime_1');
  if (stale) {
    console.log('Dropping stale index section_1_dayOfWeek_1_startTime_1 ...');
    await coll.dropIndex('section_1_dayOfWeek_1_startTime_1');
    console.log('Successfully dropped stale index!');
  } else {
    console.log('Stale index not found.');
  }

  const newIndexes = await coll.indexes();
  console.log('Updated indexes:', newIndexes.map(i => i.name));

  await mongoose.disconnect();
}

fixIndexes().catch(console.error);

