const express = require('express');
const controller = require('../controllers/timetableController');
const { validateObjectIdParam } = require('../middleware/validateObjectId');

const router = express.Router();
router.param('id', validateObjectIdParam);

// IMPORTANT: fixed paths ("/generate", "/validate") must be declared BEFORE "/:id",
// otherwise Express would treat the word "generate" as an id.
router.post('/generate', controller.generate);
router.get('/validate', controller.validateAll);

router
  .route('/')
  .get(controller.getAll)
  .post(controller.create)
  .delete(controller.removeMany);

router
  .route('/:id')
  .get(controller.getOne)
  .put(controller.update)
  .patch(controller.update)
  .delete(controller.remove);

module.exports = router;
