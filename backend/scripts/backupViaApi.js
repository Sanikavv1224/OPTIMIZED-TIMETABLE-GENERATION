const http = require('http');
const fs = require('fs');
const path = require('path');

function get(pathName) {
  return new Promise((resolve, reject) => {
    http.get(`http://localhost:5000/api/${pathName}`, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(new Error(`Failed to parse response from ${pathName}: ${data.slice(0, 100)}`));
        }
      });
    }).on('error', reject);
  });
}

async function run() {
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.join(__dirname, `../backups/backup-live-${ts}`);
  fs.mkdirSync(backupDir, { recursive: true });

  const endpoints = ['sections', 'subjects', 'faculty', 'classrooms', 'timeslots', 'timetable'];
  for (const ep of endpoints) {
    const res = await get(ep);
    const data = ep === 'timetable' ? res.data : (Array.isArray(res) ? res : res.data || []);
    fs.writeFileSync(path.join(backupDir, `${ep}.json`), JSON.stringify(data, null, 2));
    console.log(`Backed up ${ep}: ${Array.isArray(data) ? data.length : 'object'} items`);
  }

  console.log(`Live backup saved to ${backupDir}`);
}

run().catch((err) => {
  console.error('Backup error:', err);
  process.exit(1);
});

