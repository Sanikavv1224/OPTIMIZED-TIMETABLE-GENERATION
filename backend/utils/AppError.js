// A small custom error class for problems WE expect (bad input, not found, conflicts).
// The central error handler sends these messages to the client safely.
// Anything that is NOT an AppError is treated as an unexpected internal error
// and its details are hidden from the client.
class AppError extends Error {
  constructor(message, statusCode = 500, details = undefined) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.details = details; // optional extra info (e.g. list of violations)
    this.isOperational = true;
  }
}

module.exports = AppError;
