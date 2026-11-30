const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const Timetable = require('../models/Timetable');

async function sync() {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log('Syncing Timetable indexes...');
  const res = await Timetable.syncIndexes();
  console.log('Sync result:', res);
  await mongoose.disconnect();
}
sync().catch(console.error);

