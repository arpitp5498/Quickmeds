const { createHash } = require('node:crypto');
const ApiError = require('../utils/ApiError');

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])]));
  return value;
}

// Use the existing unique _id index: no destructive migration or index-build
// race is needed to make a customer's retry identify the same checkout.
function checkoutIdentity(req) {
  const key = req.get('Idempotency-Key');
  if (key === undefined) return null; // Compatibility for existing API clients.
  if (!/^[A-Za-z0-9_-]{16,100}$/.test(key)) throw ApiError.badRequest('Invalid checkout retry key');
  const hash = value => createHash('sha256').update(value).digest('hex');
  return {
    _id: hash(JSON.stringify(['quickmeds-checkout', String(req.user._id), key])).slice(0, 24),
    checkoutRequestHash: hash(JSON.stringify(stable({ deliveryAddress: req.body.deliveryAddress,
      prescriptionId: req.body.prescriptionId || null, confirmedTotal: req.body.confirmedTotal,
      paymentMethod: req.body.paymentMethod || 'COD', customerNotes: req.body.customerNotes || '' })))
  };
}

module.exports = { checkoutIdentity };
