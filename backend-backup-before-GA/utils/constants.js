// Shared constants used by models, controllers and services.

// Days of the week. Which of these are actual "working days" is decided by the
// TimeSlot records you create (a day with no teaching slots is simply not used).
const DAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

// Times are stored as zero-padded 24-hour "HH:mm" strings, e.g. "09:00", "14:30".
// Because they are zero-padded, normal string comparison ("09:00" < "10:30") works.
const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

// A MongoDB ObjectId is exactly 24 hexadecimal characters.
const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;

const SUBJECT_TYPES = ['theory', 'practical', 'laboratory'];
const ROOM_TYPES = ['classroom', 'laboratory', 'lecture_hall'];
const SLOT_TYPES = ['teaching', 'break', 'lunch'];
const AVAILABILITY_STATUSES = ['available', 'unavailable'];

// Small helper used by schemas: value must be a whole number.
const isInteger = {
  validator: Number.isInteger,
  message: '{PATH} must be a whole number',
};

module.exports = {
  DAYS,
  TIME_REGEX,
  OBJECT_ID_REGEX,
  SUBJECT_TYPES,
  ROOM_TYPES,
  SLOT_TYPES,
  AVAILABILITY_STATUSES,
  isInteger,
};
