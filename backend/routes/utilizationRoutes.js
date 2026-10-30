const express = require('express');
const controller = require('../controllers/utilizationController');

const router = express.Router();

router.get('/', controller.getReport); // live calculation, nothing saved
router.post('/evaluate', controller.evaluateAndSave); // calculate AND save a snapshot
router.get('/history', controller.getHistory); // saved snapshots

module.exports = router;
