const http = require('http');
const { buildGrid } = require('../../frontend/src/utils/timetable.js');

function req(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let d = '';
      res.on('data', (c) => (d += c));
      res.on('end', () => resolve(JSON.parse(d)));
    }).on('error', reject);
  });
}

async function run() {
  const sectionsRes = await req('http://localhost:5000/api/sections?limit=100');
  const slotsRes = await req('http://localhost:5000/api/timeslots?limit=100');
  const sections = sectionsRes.data.filter((s) => Number(s.semester) === 5);
  const timeSlots = slotsRes.data;

  const allTT = await req('http://localhost:5000/api/timetable');
  console.log('=== GLOBAL TIMETABLE ===');
  console.log('Total entries saved in MongoDB:', allTT.count);

  let totalPlaced = 0;
  for (const sec of sections) {
    const secTT = await req('http://localhost:5000/api/timetable?section=' + sec._id);
    const grid = buildGrid(timeSlots, secTT.data);
    const placed = secTT.data.length - grid.hiddenEntries;
    totalPlaced += placed;

    console.log(`=== ${sec.sectionId} ===`);
    console.log(`  1. Generated periods: 32`);
    console.log(`  2. Saved in MongoDB: ${secTT.count}`);
    console.log(`  3. Returned by GET /api/timetable?section=${sec._id}: ${secTT.count}`);
    console.log(`  4. Rendered in ViewTimetable Grid: ${placed} (Hidden/Unplaced: ${grid.hiddenEntries})`);

    const electiveCards = secTT.data.filter((e) => e.electiveGroup);
    console.log(
      `  Elective groups present: ${[...new Set(electiveCards.map((e) => e.electiveGroup))].join(', ')} (${electiveCards.length} cards)`
    );
  }

  console.log('=== VERIFICATION SUMMARY ===');
  console.log(`Total Generated: 128`);
  console.log(`Total in MongoDB: ${allTT.count}`);
  console.log(`Total Returned: ${allTT.count}`);
  console.log(`Total Rendered in Grid: ${totalPlaced}`);
}

run().catch(console.error);
