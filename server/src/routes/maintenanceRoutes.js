const router = require('express').Router();
const { timingSafeEqual } = require('node:crypto');
const { processOrderTimeouts } = require('../services/orderTimeoutService');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');

router.post('/order-timeouts', async (req, res, next) => {
  try {
    const secret = process.env.CRON_SECRET;
    const provided = req.get('Authorization') || '';
    const expected = `Bearer ${secret}`;
    if (!secret || secret.length < 32 || Buffer.byteLength(provided) !== Buffer.byteLength(expected) ||
        !timingSafeEqual(Buffer.from(provided), Buffer.from(expected))) throw ApiError.unauthorized();
    const results = await processOrderTimeouts({ timeoutMinutes: Number(process.env.PHARMACY_CONFIRMATION_TIMEOUT_MINUTES || 10) });
    return ApiResponse.success(res, results);
  } catch (error) { next(error); }
});

module.exports = router;
