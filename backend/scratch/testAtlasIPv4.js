const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

async function test() {
  const uri = process.env.MONGODB_URI;
  console.log('Connecting with family: 4...');
  try {
    await mongoose.connect(uri, { family: 4, serverSelectionTimeoutMS: 5000 });
    console.log('Connected successfully to DB:', mongoose.connection.name);
    const count = await mongoose.connection.db.collection('sections').countDocuments();
    console.log('Sections count in DB:', count);
    const ttCount = await mongoose.connection.db.collection('timetables').countDocuments();
    console.log('Timetables count in DB:', ttCount);
    await mongoose.disconnect();
  } catch (e) {
    console.error('Connection failed:', e.message);
  }
}
test();

