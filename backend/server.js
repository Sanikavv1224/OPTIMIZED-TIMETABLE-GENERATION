// Entry point. Loads .env, connects to MongoDB Atlas, then starts Express on PORT (default 5000).
require('dotenv').config();

const express = require('express');
const mongoose = require('mongoose');
const { connectDB, scheduleReconnect } = require('./config/db');
const { errorHandler, notFound } = require('./middleware/errorHandler');

const app = express();

// Parse JSON request bodies (limit protects the server from huge payloads).
app.use(express.json({ limit: '1mb' }));

// Simple health check - handy for confirming the server and database status.
app.get('/api/health', (req, res) => {
  const isDbReady = mongoose.connection.readyState === 1;
  res.status(200).json({
    success: true,
    message: isDbReady ? 'Timetable API is running and connected to MongoDB' : 'Timetable API is running (MongoDB connecting...)',
    dbConnected: isDbReady,
  });
});

// Guard: verify database connectivity for API operations
app.use((req, res, next) => {
  if (req.path === '/api/health') return next();
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      success: false,
      message:
        'MongoDB Atlas is currently unreachable. Make sure your current IP address is whitelisted on your Atlas cluster (Network Access -> Add IP Address, or allow 0.0.0.0/0). Reconnecting in background...',
      dbConnected: false,
    });
  }
  next();
});

// Registers the "genetic" timetable strategy.
require('./services/geneticAlgorithm');

// API routes
app.use('/api/faculty', require('./routes/facultyRoutes'));
app.use('/api/sections', require('./routes/sectionRoutes'));
app.use('/api/subjects', require('./routes/subjectRoutes'));
app.use('/api/classrooms', require('./routes/classroomRoutes'));
app.use('/api/timeslots', require('./routes/timeSlotRoutes'));
app.use('/api/availability', require('./routes/availabilityRoutes'));
app.use('/api/timetable', require('./routes/timetableRoutes'));
app.use('/api/utilization', require('./routes/utilizationRoutes'));

// These two MUST come last: unknown URLs -> 404, then the central error handler.
app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

const start = async () => {
  app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
  try {
    await connectDB();
  } catch (err) {
    console.warn(`[MongoDB] Initial connection pending or failed: ${err.message}`);
    console.warn('[MongoDB] Retrying connection in background every 5 seconds...');
    scheduleReconnect();
  }
};

// Start only when run directly (node server.js); lets tests import `app` without connecting.
if (require.main === module) {
  start();
}

module.exports = app;
