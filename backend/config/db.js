// MongoDB Atlas connection.
//
// If you already have a working db.js that exports a function which connects
// to Atlas, you can keep yours - just make sure server.js calls it.
// This version reads the connection string from your existing .env file.
// It accepts either MONGO_URI or MONGODB_URI as the variable name.
// The connection string is NEVER printed or sent to API clients.
const mongoose = require('mongoose');

const connectDB = async () => {
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI;

  if (!uri) {
    throw new Error(
      'No MongoDB connection string found. Set MONGO_URI (or MONGODB_URI) in your .env file.'
    );
  }

  await mongoose.connect(uri);
  // Only the database name is logged, never the credentials.
  console.log(`MongoDB connected (database: ${mongoose.connection.name})`);
};

module.exports = connectDB;
