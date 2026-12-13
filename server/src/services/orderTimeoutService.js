const Order = require('../models/Order');
const DeliveryPartner = require('../models/DeliveryPartner');
const { runTransaction } = require('../middleware/transactional');
const { executeFallbackReassignment, restoreInventory } = require('./orderService');
const { sendNotification } = require('./notificationService');
const { logAction } = require('./auditService');
const { getIO } = require('../config/socket');

// Invoke from a scheduler. All timing comes from persisted backend events, and
// each order is rechecked inside its transaction before any stock is moved.
async function processOrderTimeouts({ now = new Date(), timeoutMinutes = 10, limit = 25 } = {}) {
  if (!Number.isFinite(timeoutMinutes) || timeoutMinutes < 1 || timeoutMinutes > 1440 ||
      !Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('Invalid timeout worker configuration');
  const cutoff = new Date(now.getTime() - timeoutMinutes * 60000);
  const pending = { orderStatus: { $in: ['PLACED', 'PHARMACY_REVIEW'] },
    paymentMethod: 'COD', paymentStatus: 'PENDING',
    fallbackLock: { $ne: true }, updatedAt: { $lte: cutoff } };
  const candidates = await Order.find(pending).sort({ updatedAt: 1, _id: 1 }).limit(limit).select('_id').lean();
  const result = { checked: candidates.length, reassigned: 0, unavailable: 0, skipped: 0, failed: 0 };
  for (const candidate of candidates) {
    try {
      const outcome = await runTransaction(async () => {
        const order = await Order.findOne({ _id: candidate._id, ...pending });
        if (!order) return 'skipped';
        try {
          await executeFallbackReassignment(order._id, 'PHARMACY_CONFIRMATION_TIMEOUT');
          return 'reassigned';
        } catch (error) {
          if (error.code !== 'NO_FALLBACK') throw error;
        }
        await restoreInventory(order.pharmacyId, order.items);
        order.orderStatus = 'FULFILMENT_UNAVAILABLE';
        order.fallbackLock = false;
        order.statusHistory.push({ status: order.orderStatus, timestamp: now,
          note: 'Pharmacy confirmation timed out and no eligible replacement could fulfil the order.' });
        await order.save();
        await DeliveryPartner.updateMany({ activeOrderId: order._id }, { $set: { status: 'AVAILABLE', activeOrderId: null } });
        await sendNotification({ userId: order.customerId, type: 'ORDER_FULFILMENT_UNAVAILABLE',
          title: 'Unable to confirm your order', message: 'No eligible pharmacy confirmed your order. You have not been charged.',
          link: `/orders/${order._id}` });
        await logAction({ actorId: order.customerId, actorRole: 'SYSTEM', action: 'ORDER_CONFIRMATION_TIMEOUT',
          entity: 'ORDER', entityId: String(order._id), description: 'Confirmation timeout exhausted eligible pharmacies.' });
        getIO().to(`order:${order._id}`).emit('order_status_changed', { orderId: order._id, status: order.orderStatus });
        return 'unavailable';
      });
      result[outcome]++;
    } catch { result.failed++; }
  }
  return result;
}

module.exports = { processOrderTimeouts };
