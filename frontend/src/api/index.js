// One small function per backend endpoint. Each returns the useful part of the response
// (the "data" field) so pages do not need to know the response envelope.
// Endpoint list = backend/server.js + the routes files.
import { get, post, patch, del } from './client.js';

export const checkHealth = () => get('/health');

// ---- Generic CRUD resources: faculty, sections, subjects, classrooms, timeslots ----
// (GET lists return up to 500 records per request.)
export const listResource = async (name, query) => {
  const body = await get(`/${name}`, { query: { limit: 500, ...query } });
  return body.data;
};
export const createResource = async (name, payload) => (await post(`/${name}`, payload)).data;
export const updateResource = async (name, id, payload) => (await patch(`/${name}/${id}`, payload)).data;
export const deleteResource = (name, id) => del(`/${name}/${id}`);

// ---- Timetable ----
export const listTimetable = async (query) => (await get('/timetable', { query })).data;
export const validateTimetable = async () => (await get('/timetable/validate')).data;
// body: { strategy, sectionIds?, replaceExisting?, dryRun? }
export const generateTimetable = async (payload) => (await post('/timetable/generate', payload)).data;
export const saveTimetable = async (entries, replaceExisting = true) =>
  (await post('/timetable', { entries, replaceExisting })).data;

// ---- Utilization ----
export const getUtilization = async () => (await get('/utilization')).data;
export const saveUtilizationSnapshot = async () => (await post('/utilization/evaluate')).data;
export const getUtilizationHistory = async (limit = 50) =>
  (await get('/utilization/history', { query: { limit } })).data;
