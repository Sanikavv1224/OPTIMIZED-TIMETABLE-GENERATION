const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const Subject = require('../models/Subject');
const Section = require('../models/Section');
const Faculty = require('../models/Faculty');

async function check() {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log('Connected to MongoDB');

  const sections = await Section.find({ semester: 5 }).lean();
  console.log(`Semester 5 sections (${sections.length}):`, sections.map(s => ({ _id: String(s._id), code: s.sectionId })));

  const subjects = await Subject.find({ semester: 5 }).lean();
  console.log(`Semester 5 subjects (${subjects.length}):`, subjects.map(s => ({
    _id: String(s._id),
    code: s.subjectCode,
    name: s.subjectName,
    type: s.subjectType,
    facultyCount: (s.faculty || []).length
  })));

  await mongoose.disconnect();
}

check().catch(err => {
  console.error(err);
  process.exit(1);
});

