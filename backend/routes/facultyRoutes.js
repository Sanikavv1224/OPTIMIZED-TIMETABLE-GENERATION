const express = require('express');
const controller = require('../controllers/facultyController');
const { validateObjectIdParam } = require('../middleware/validateObjectId');

const router = express.Router();
router.param('id', validateObjectIdParam); // rejects malformed ids with 400

router.route('/').get(controller.getAll).post(controller.create);
router
  .route('/:id')
  .get(controller.getOne)
  .put(controller.update)
  .patch(controller.update)
  .delete(controller.remove);

module.exports = router;
