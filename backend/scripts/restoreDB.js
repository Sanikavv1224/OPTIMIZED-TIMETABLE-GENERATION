// Database Restore Script
// Restores MongoDB collections from an Extended JSON backup directory
// Safe Targeted Rollback: Uses durably recorded inserted ObjectIds
// Never uses broad filters, collection-wide wipes, or deleteMany({ _id: { $nin: ... } })
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { EJSON } = require('bson');
const connectDB = require('../config/db');

/**
 * Restores original database state from a backup directory while strictly preserving
 * any unrelated documents added after the backup.
 *
 * @param {string} backupDir - Path to the backup directory
 * @param {object} [options] - Optional settings
 * @param {object} [options.targetDb] - Explicit MongoDB db instance (used for testing)
 * @param {object} [options.insertedIdsByCollection] - In-memory map of inserted ObjectIds (optional)
 */
async function restore(backupDir, options = {}) {
  const { targetDb = null } = options;

  if (!backupDir) {
    throw new Error('Please specify a backup directory path to restore from.');
  }

  const manifestPath = path.join(backupDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Invalid backup directory: manifest.json not found in ${backupDir}`);
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  // Load durably persisted inserted IDs from disk if available, merged with any in-memory options
  const durableIdsFile = path.join(backupDir, 'inserted-ids.json');
  let durableIds = options.insertedIdsByCollection || {};
  if (fs.existsSync(durableIdsFile)) {
    try {
      const fromDisk = JSON.parse(fs.readFileSync(durableIdsFile, 'utf8'));
      durableIds = { ...fromDisk, ...durableIds };
    } catch (e) {
      console.warn(`Could not parse ${durableIdsFile}:`, e.message);
    }
  }

  console.log(`\n======================================================`);
  console.log(` Restoring Database: ${targetDb ? targetDb.databaseName : mongoose.connection.name}`);
  console.log(` Source Backup: ${backupDir}`);
  console.log(` Created at: ${manifest.timestamp}`);
  console.log(` Strategy: Exact ObjectId rollback (Durably tracked migration IDs)`);
  console.log(`======================================================\n`);

  let db = targetDb;
  if (!db) {
    await connectDB();
    db = mongoose.connection.db;
  }

  const restorationReport = {};

  for (const [colName, expectedCount] of Object.entries(manifest.collections)) {
    const colFile = path.join(backupDir, `${colName}.json`);
    if (!fs.existsSync(colFile)) {
      console.warn(`  ⚠️ File ${colFile} not found, skipping collection ${colName}`);
      continue;
    }
    const rawData = fs.readFileSync(colFile, 'utf8');
    const backedUpDocs = EJSON.parse(rawData);

    // 1. Remove ONLY the exact ObjectIds recorded as inserted by this migration
    const insertedIds = durableIds[colName] || [];
    let deletedCount = 0;

    if (Array.isArray(insertedIds) && insertedIds.length > 0) {
      // Map string IDs to ObjectId if needed
      const objectIds = insertedIds.map((id) => (typeof id === 'string' ? new mongoose.Types.ObjectId(id) : id));
      const delResult = await db.collection(colName).deleteMany({ _id: { $in: objectIds } });
      deletedCount = delResult.deletedCount;
    }

    // 2. Restore backed-up original documents using their exact _id (idempotent upsert)
    let restoredCount = 0;
    if (backedUpDocs.length > 0) {
      const ops = backedUpDocs.map((doc) => ({
        replaceOne: {
          filter: { _id: doc._id },
          replacement: doc,
          upsert: true,
        },
      }));
      await db.collection(colName).bulkWrite(ops);
      restoredCount = backedUpDocs.length;
    }

    // 3. Verify original documents are present by exact _id
    const originalIds = backedUpDocs.map((d) => d._id);
    let verifiedCount = 0;
    if (originalIds.length > 0) {
      verifiedCount = await db.collection(colName).countDocuments({ _id: { $in: originalIds } });
      if (verifiedCount !== expectedCount) {
        throw new Error(
          `Rollback verification failed for collection ${colName}: expected ${expectedCount} original documents, found ${verifiedCount}`
        );
      }
    }

    restorationReport[colName] = {
      expectedOriginal: expectedCount,
      verifiedOriginal: verifiedCount,
      mceDeleted: deletedCount,
    };

    console.log(
      `  ✔ ${colName.padEnd(25)}: ${verifiedCount}/${expectedCount} original docs verified (deleted ${deletedCount} MCE migration docs)`
    );
  }

  console.log(`\n======================================================`);
  console.log(` Targeted rollback completed successfully!`);
  console.log(` All original documents verified by exact ObjectId.`);
  console.log(`======================================================\n`);

  return restorationReport;
}

if (require.main === module) {
  const dir = process.argv[2];
  restore(dir)
    .catch((err) => {
      console.error('Restore failed:', err);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}

module.exports = { restore };
