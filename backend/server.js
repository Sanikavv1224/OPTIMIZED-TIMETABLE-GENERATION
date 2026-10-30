// Entry point. Loads .env, connects to MongoDB Atlas, then starts Express on PORT (default 5000).
require('dotenv').config();

const express = require('express');
const connectDB = require('./config/db');
const { errorHandler, notFound } = require('./middleware/errorHandler');

const app = express();

// Parse JSON request bodies (limit protects the server from huge payloads).
app.use(express.json({ limit: '1mb' }));

// Simple health check - handy for confirming the server is up.
app.get('/api/health', (req, res) => {
  res.status(200).json({ success: true, message: 'Timetable API is running' });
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
  try {
    await connectDB();
    app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
  } catch (err) {
    // Only the message is printed - never the connection string.
    console.error('Failed to start server:', err.message);
    process.exit(1);
  }
};

// Start only when run directly (node server.js); lets tests import `app` without connecting.
if (require.main === module) {
  start();
}

module.exports = app;
