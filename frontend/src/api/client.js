// The ONLY place that calls fetch(). Every request goes through request() so errors are
// handled the same way everywhere.

// "/api" works through the Vite dev proxy (see vite.config.js). Change it in frontend/.env.
const BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(message, { status = 0, details, network = false } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status; // HTTP status (0 = no response at all)
    this.details = details; // list of validation problems sent by the backend, if any
    this.network = network; // true when the server could not be reached
  }
}

function buildQuery(query) {
  if (!query) return '';
  const params = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') params.append(key, String(value));
  });
  const text = params.toString();
  return text ? `?${text}` : '';
}

export async function request(method, path, { query, body, signal } = {}) {
  let response;
  try {
    response = await fetch(`${BASE_URL}${path}${buildQuery(query)}`, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError(
      'Cannot reach the backend. Check that it is running (npm start in the backend folder, port 5000).',
      { network: true }
    );
  }

  // The backend always answers with JSON, but be careful in case a proxy returns HTML.
  let json = null;
  try {
    json = await response.json();
  } catch (err) {
    json = null;
  }

  if (!response.ok) {
    const fallback =
      response.status === 502 || response.status === 504
        ? 'The backend did not answer. Is it running on port 5000?'
        : `Request failed (HTTP ${response.status})`;
    throw new ApiError((json && json.message) || fallback, {
      status: response.status,
      details: json && json.details,
    });
  }
  return json;
}

export const get = (path, options) => request('GET', path, options);
export const post = (path, body, options) => request('POST', path, { ...options, body });
export const patch = (path, body, options) => request('PATCH', path, { ...options, body });
export const del = (path, options) => request('DELETE', path, options);
