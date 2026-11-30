const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

async function run() {
  await mongoose.connect(process.env.MONGODB_URI);
  const indexes = await mongoose.connection.db.collection('timetables').indexes();
  console.log('Timetable Indexes:', JSON.stringify(indexes, null, 2));
  await mongoose.disconnect();
}
run().catch(console.error);

