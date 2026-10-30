const AppError = require('../utils/AppError');
const { OBJECT_ID_REGEX } = require('../utils/constants');

// Used with router.param('id', validateObjectIdParam).
// Rejects malformed MongoDB ids with 400 BEFORE any database query runs.
const validateObjectIdParam = (req, res, next, value, name) => {
  if (!OBJECT_ID_REGEX.test(value)) {
    return next(new AppError(`Invalid ${name}: "${value}" is not a valid MongoDB ObjectId`, 400));
  }
  next();
};

module.exports = { validateObjectIdParam };
