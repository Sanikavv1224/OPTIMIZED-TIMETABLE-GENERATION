// Centralized error handling.
// Every error thrown in a controller ends up here, and this file decides
// what the client is allowed to see.
//  - Errors we expect (AppError, validation, duplicates, bad ids) -> clear 4xx message.
//  - Anything else -> generic 500 message. The real error is only logged on the server.
const AppError = require('../utils/AppError');

// 404 for URLs that do not exist.
const notFound = (req, res, next) => {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
};

const errorHandler = (err, req, res, next) => {
  // If headers were already sent we can only delegate to Express's default handler.
  if (res.headersSent) return next(err);

  let status = 500;
  let message = 'Internal server error';
  let details;

  if (err instanceof AppError) {
    status = err.statusCode;
    message = err.message;
    details = err.details;
  } else if (err.name === 'ValidationError') {
    // Mongoose schema validation failed (missing field, wrong enum value, ...)
    status = 400;
    message = 'Validation failed';
    details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
  } else if (err.name === 'CastError') {
    // e.g. a string that cannot be converted to an ObjectId or a number
    status = 400;
    message = `Invalid value for "${err.path}"`;
  } else if (err.code === 11000) {
    // MongoDB duplicate key (unique index violated)
    status = 409;
    const fields = Object.keys(err.keyPattern || err.keyValue || {});
    message = fields.length
      ? `Duplicate record: a document with the same ${fields.join(', ')} already exists`
      : 'Duplicate record';
  } else if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400)) {
    status = 400;
    message = 'Request body is not valid JSON';
  } else if (err.type === 'entity.too.large') {
    status = 413;
    message = 'Request body is too large';
  }

  // Log full details on the SERVER only (never sent to the client).
  if (status >= 500) {
    console.error(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`, err);
  }

  const body = { success: false, message };
  if (details !== undefined) body.details = details;
  res.status(status).json(body);
};

module.exports = { errorHandler, notFound };
