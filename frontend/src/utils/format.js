export const DAY_ORDER = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const dayIndex = (day) => DAY_ORDER.indexOf(day);

export const shortDay = (day) => (day ? day.slice(0, 3) : '');

// 41.666 -> "41.7%"
export const formatPercent = (value, digits = 1) =>
  typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(digits)}%` : '-';

export const formatNumber = (value, digits = 2) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '-';
  return Number.isInteger(value) ? String(value) : value.toFixed(digits);
};

export const formatDateTime = (iso) => {
  if (!iso) return '-';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
};

export const formatMs = (ms) => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);

// Room type -> label shown to users
export const ROOM_TYPE_LABELS = {
  classroom: 'Classroom',
  laboratory: 'Laboratory',
  lecture_hall: 'Lecture hall',
};

// Turns any thrown error into one readable sentence.
export const errorMessage = (err) => (err && err.message ? err.message : 'Something went wrong');

// Sort helper for strings
export const byText = (key) => (a, b) => String(a[key] ?? '').localeCompare(String(b[key] ?? ''));
