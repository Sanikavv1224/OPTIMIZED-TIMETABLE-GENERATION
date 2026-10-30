// A small helper that builds the 5 standard CRUD handlers
// (getAll, getOne, create, update, remove) for a Mongoose model.
//
// Why: Faculty, Section, Subject, Classroom, TimeSlot and Availability all need the same
// safe behaviour (whitelisted fields, immutable fields, 404s, filters...). Writing it once
// avoids copy-paste bugs. Each controller file only describes what is different.
//
// Options:
//   Model, resourceName       - the Mongoose model and a friendly name for messages
//   createFields              - body fields accepted on create (anything else -> 400)
//   immutableFields           - fields that may be set on create but never changed afterwards
//   filterFields              - query-string filters allowed on GET all (e.g. ?department=CSE)
//   objectIdFilterFields      - the subset of filterFields that are ObjectIds (format is checked)
//   populate                  - Mongoose populate() arguments for responses
//   sort                      - default sort
//   beforeSave(data, doc)     - optional async check (e.g. "referenced faculty exists")
//   checkBeforeDelete(doc)    - optional async; return a message string to block deletion (409)
//   afterDelete(doc)          - optional async cleanup after deletion
const AppError = require('./AppError');
const asyncHandler = require('./asyncHandler');
const { OBJECT_ID_REGEX } = require('./constants');

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function createCrudController(options) {
  const {
    Model,
    resourceName,
    createFields,
    immutableFields = [],
    filterFields = [],
    objectIdFilterFields = [], // filter fields that hold ObjectIds (checked for format)
    populate = [],
    sort = { createdAt: 1 },
    beforeSave,
    checkBeforeDelete,
    afterDelete,
  } = options;

  const updateFields = createFields.filter((f) => !immutableFields.includes(f));

  const applyPopulate = (query) => {
    populate.forEach((p) => query.populate(p));
    return query;
  };

  // Body must be a JSON object and contain only fields we know about.
  const checkBody = (body, allowed, mode) => {
    if (!isPlainObject(body)) {
      throw new AppError('Request body must be a JSON object', 400);
    }
    const keys = Object.keys(body);
    if (mode === 'update') {
      const locked = keys.filter((k) => immutableFields.includes(k));
      if (locked.length) {
        throw new AppError(`These fields cannot be changed after creation: ${locked.join(', ')}`, 400);
      }
    }
    const unknown = keys.filter((k) => !allowed.includes(k));
    if (unknown.length) {
      throw new AppError(
        `Unknown or not-allowed field(s): ${unknown.join(', ')}. Allowed: ${allowed.join(', ')}`,
        400
      );
    }
    if (mode === 'update' && keys.length === 0) {
      throw new AppError('Request body is empty - nothing to update', 400);
    }
  };

  // GET /  (optional filters, plus ?page= & ?limit=)
  const getAll = asyncHandler(async (req, res) => {
    const filter = {};
    for (const field of filterFields) {
      const value = req.query[field];
      if (value === undefined) continue;
      // Only plain strings are accepted. This blocks operator injection such as ?name[$ne]=x
      if (typeof value !== 'string') {
        throw new AppError(`Query parameter "${field}" must be a single text value`, 400);
      }
      if (objectIdFilterFields.includes(field) && !OBJECT_ID_REGEX.test(value)) {
        throw new AppError(`Invalid ${field}: not a valid MongoDB ObjectId`, 400);
      }
      filter[field] = value;
    }

    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 500);

    const [items, total] = await Promise.all([
      applyPopulate(Model.find(filter).sort(sort).skip((page - 1) * limit).limit(limit)),
      Model.countDocuments(filter),
    ]);

    res.status(200).json({ success: true, count: items.length, total, page, data: items });
  });

  // GET /:id
  const getOne = asyncHandler(async (req, res) => {
    const doc = await applyPopulate(Model.findById(req.params.id));
    if (!doc) throw new AppError(`${resourceName} not found`, 404);
    res.status(200).json({ success: true, data: doc });
  });

  // POST /
  const create = asyncHandler(async (req, res) => {
    checkBody(req.body, createFields, 'create');
    if (beforeSave) await beforeSave(req.body, null);

    const created = await Model.create(req.body); // schema validation runs here
    const doc = await applyPopulate(Model.findById(created._id));
    res.status(201).json({ success: true, message: `${resourceName} created`, data: doc });
  });

  // PUT or PATCH /:id  (both behave as a partial update)
  const update = asyncHandler(async (req, res) => {
    checkBody(req.body, updateFields, 'update');

    const doc = await Model.findById(req.params.id);
    if (!doc) throw new AppError(`${resourceName} not found`, 404);

    if (beforeSave) await beforeSave(req.body, doc);

    doc.set(req.body);
    await doc.save(); // runs validators and unique indexes

    const fresh = await applyPopulate(Model.findById(doc._id));
    res.status(200).json({ success: true, message: `${resourceName} updated`, data: fresh });
  });

  // DELETE /:id
  const remove = asyncHandler(async (req, res) => {
    const doc = await Model.findById(req.params.id);
    if (!doc) throw new AppError(`${resourceName} not found`, 404);

    if (checkBeforeDelete) {
      const blockReason = await checkBeforeDelete(doc);
      if (blockReason) throw new AppError(blockReason, 409);
    }

    await doc.deleteOne();
    if (afterDelete) await afterDelete(doc);

    res.status(200).json({ success: true, message: `${resourceName} deleted` });
  });

  return { getAll, getOne, create, update, remove };
}

module.exports = createCrudController;
