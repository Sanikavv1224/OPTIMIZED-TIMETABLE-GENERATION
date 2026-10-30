const mongoose = require('mongoose');
const { DAYS, TIME_REGEX, SLOT_TYPES } = require('../utils/constants');

// TIME SLOT - one period of the weekly grid, e.g. Monday 09:00-09:50.
// The set of TimeSlots (slotType "teaching") defines the valid working days and periods.
// Breaks and lunch can be stored too (slotType "break"/"lunch"); they are never used for classes.
const timeSlotSchema = new mongoose.Schema(
  {
    dayOfWeek: {
      type: String,
      required: [true, 'dayOfWeek is required'],
      enum: { values: DAYS, message: 'dayOfWeek must be one of: ' + DAYS.join(', ') },
    },
    startTime: {
      type: String,
      required: [true, 'startTime is required'],
      match: [TIME_REGEX, 'startTime must be in 24-hour HH:mm format, e.g. 09:00'],
    },
    endTime: {
      type: String,
      required: [true, 'endTime is required'],
      match: [TIME_REGEX, 'endTime must be in 24-hour HH:mm format, e.g. 09:50'],
    },
    slotType: {
      type: String,
      enum: { values: SLOT_TYPES, message: 'slotType must be one of: ' + SLOT_TYPES.join(', ') },
      default: 'teaching',
    },
  },
  { timestamps: true }
);

timeSlotSchema.index({ dayOfWeek: 1, startTime: 1, endTime: 1 }, { unique: true });

// endTime must be after startTime, and slots on the same day must not overlap.
timeSlotSchema.pre('validate', async function () {
  if (!this.startTime || !this.endTime || !this.dayOfWeek) return;

  if (this.endTime <= this.startTime) {
    this.invalidate('endTime', 'endTime must be later than startTime', this.endTime);
    return;
  }

  const timesChanged =
    this.isNew ||
    this.isModified('dayOfWeek') ||
    this.isModified('startTime') ||
    this.isModified('endTime');
  if (!timesChanged) return;

  // Two ranges overlap when each one starts before the other ends.
  const clash = await this.constructor.findOne({
    _id: { $ne: this._id },
    dayOfWeek: this.dayOfWeek,
    startTime: { $lt: this.endTime },
    endTime: { $gt: this.startTime },
  });
  if (clash) {
    this.invalidate(
      'startTime',
      `This slot overlaps an existing slot (${clash.startTime}-${clash.endTime}) on ${clash.dayOfWeek}`,
      this.startTime
    );
  }
});

module.exports = mongoose.model('TimeSlot', timeSlotSchema);
