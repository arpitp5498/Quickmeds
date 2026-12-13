const express = require('express');
const router = express.Router();
const inventoryController = require('../controllers/inventoryController');
const { inventoryItemValidator } = require('../validators/pharmacyValidator');
const validate = require('../middleware/validate');
const { authenticate, authorize } = require('../middleware/auth');
const upload = require('../middleware/upload');
const { transactional } = require('../middleware/transactional');

router.use(authenticate);
router.use(authorize('PHARMACY'));

// Standard Inventory CRUD
router.get('/', inventoryController.getMyInventory);
router.get('/catalog', inventoryController.getCatalogPage);
router.get('/stats', inventoryController.getInventoryStatsEndpoint);
router.get('/activities', inventoryController.getInventoryActivities);
router.post('/', inventoryItemValidator, validate, transactional(inventoryController.addInventoryItem, { retryDuplicate: true }));
router.put('/:id', transactional(inventoryController.updateInventoryItem));
router.delete('/:id', transactional(inventoryController.deleteInventoryItem));

// Bulk CSV/Excel Ingestion
router.post('/upload-csv', upload.single('file'), inventoryController.uploadAndPreviewCSV);
router.post('/confirm-csv-import', transactional(inventoryController.confirmCSVImport, { retryDuplicate: true }));

// Purchase Invoice AI/OCR Extraction
router.post('/ocr-invoice', upload.single('file'), inventoryController.uploadAndPreviewOCR);
router.post('/confirm-ocr-import', (req, res, next) => next(new (require('../utils/ApiError'))(503,
  'Invoice recognition is unavailable. Use a verified CSV import or enter stock manually.')));

module.exports = router;
