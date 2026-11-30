// MongoDB Atlas connection.
//
// If you already have a working db.js that exports a function which connects
// to Atlas, you can keep yours - just make sure server.js calls it.
// This version reads the connection string from your existing .env file.
// It accepts either MONGO_URI or MONGODB_URI as the variable name.
// The connection string is NEVER printed or sent to API clients.
const mongoose = require('mongoose');

let isConnecting = false;
let reconnectTimer = null;

const connectDB = async () => {
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI;

  if (!uri) {
    throw new Error(
      'No MongoDB connection string found. Set MONGO_URI (or MONGODB_URI) in your .env file.'
    );
  }

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 5000,
  });
  console.log(`MongoDB connected (database: ${mongoose.connection.name})`);

  // Ensure database indexes match current schema and automatically drop stale indexes
  const Timetable = require('../models/Timetable');
  await Timetable.syncIndexes().catch((err) => {
    console.warn(`[MongoDB] Timetable index sync warning: ${err.message}`);
  });
};

const scheduleReconnect = () => {
  if (reconnectTimer) return;
  reconnectTimer = setInterval(async () => {
    if (mongoose.connection.readyState === 1) {
      clearInterval(reconnectTimer);
      reconnectTimer = null;
      return;
    }
    if (isConnecting) return;
    isConnecting = true;
    try {
      await connectDB();
      clearInterval(reconnectTimer);
      reconnectTimer = null;
      console.log('MongoDB connection established successfully!');
    } catch {
      // Silent retry every 5s
    } finally {
      isConnecting = false;
    }
  }, 5000);
};

module.exports = { connectDB, scheduleReconnect };
