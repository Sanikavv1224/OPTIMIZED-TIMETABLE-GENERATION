const mongoose = require('mongoose');
const { isInteger } = require('../utils/constants');

// UTILIZATION RESULT - a saved snapshot of how busy one classroom was at a point in time.
// References: Classroom
// Calculation period = one teaching week (see services/utilizationCalculator.js).
const utilizationResultSchema = new mongoose.Schema(
  {
    classroom: { type: mongoose.Schema.Types.ObjectId, ref: 'Classroom', required: true },
    totalAvailablePeriods: {
      type: Number,
      required: true,
      min: [0, 'totalAvailablePeriods cannot be negative'],
      validate: isInteger,
    },
    occupiedPeriods: {
      type: Number,
      required: true,
      min: [0, 'occupiedPeriods cannot be negative'],
      validate: isInteger,
    },
    utilizationPercentage: {
      type: Number,
      required: true,
      min: [0, 'utilizationPercentage cannot be below 0'],
      max: [100, 'utilizationPercentage cannot be above 100'],
    },
    evaluationDate: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

utilizationResultSchema.pre('validate', async function () {
  if (this.occupiedPeriods > this.totalAvailablePeriods) {
    this.invalidate(
      'occupiedPeriods',
      'occupiedPeriods cannot exceed totalAvailablePeriods',
      this.occupiedPeriods
    );
  }
});

utilizationResultSchema.index({ classroom: 1, evaluationDate: -1 });

module.exports = mongoose.model('UtilizationResult', utilizationResultSchema);
