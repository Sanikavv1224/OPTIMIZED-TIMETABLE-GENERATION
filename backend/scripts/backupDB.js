// Database Backup Script
// Exports all MongoDB collections to Extended JSON format in backend/backups/<timestamp>/
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const path = require('path');
const dns = require('dns');
try {
  dns.setServers(['8.8.8.8', '1.1.1.1']);
} catch (e) {}
const mongoose = require('mongoose');
const { EJSON } = require('bson');
const connectDB = require('../config/db');

async function backup() {
  await connectDB();
  const db = mongoose.connection.db;
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.join(__dirname, '..', 'backups', `backup-${timestamp}`);

  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }

  const collections = await db.listCollections().toArray();
  const manifest = {
    timestamp: new Date().toISOString(),
    database: mongoose.connection.name,
    collections: {},
  };

  console.log(`\n======================================================`);
  console.log(` Starting Database Backup: ${mongoose.connection.name}`);
  console.log(` Target Directory: ${backupDir}`);
  console.log(`======================================================\n`);

  for (const c of collections) {
    const colName = c.name;
    const docs = await db.collection(colName).find().toArray();
    const filePath = path.join(backupDir, `${colName}.json`);
    fs.writeFileSync(filePath, EJSON.stringify(docs, null, 2), 'utf8');
    manifest.collections[colName] = docs.length;
    console.log(`  ✔ Exported ${colName.padEnd(25)}: ${docs.length} documents -> ${colName}.json`);
  }

  fs.writeFileSync(
    path.join(backupDir, 'manifest.json'),
    JSON.stringify(manifest, null, 2),
    'utf8'
  );

  console.log(`\n======================================================`);
  console.log(` Backup completed successfully!`);
  console.log(` Manifest saved to ${path.join(backupDir, 'manifest.json')}`);
  console.log(`======================================================\n`);

  return { backupDir, manifest };
}

if (require.main === module) {
  backup()
    .catch((err) => {
      console.error('Backup failed:', err);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}

module.exports = { backup };

