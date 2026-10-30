// Wraps an async route handler so that any thrown error / rejected promise is
// passed to Express's error middleware. This means controllers do not need
// their own try/catch blocks.
const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

module.exports = asyncHandler;
