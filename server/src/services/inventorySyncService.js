/**
 * QuickMeds Centralized Inventory Synchronization Service
 * File: server/src/services/inventorySyncService.js
 *
 * Central engine for all inventory-changing operations:
 * - CSV / Excel Import (with column mapping & master catalog matching)
 * - Master Medicine Catalog 1-click stocking
 * - Purchase Invoice OCR extraction, review, and commit
 * - Billing Software Webhooks (with HMAC verification & event idempotency)
 * - POS Billing Sale Simulator
 * - Manual Inventory Adjustments
 * - Expiry management and comprehensive InventoryActivity audit logging
 */

const crypto = require('crypto');
const XLSX = require('xlsx');
const PharmacyInventory = require('../models/PharmacyInventory');
const Pharmacy = require('../models/Pharmacy');
const Medicine = require('../models/Medicine');
const BillingIntegration = require('../models/BillingIntegration');
const WebhookEvent = require('../models/WebhookEvent');
const InventoryActivity = require('../models/InventoryActivity');
const ApiError = require('../utils/ApiError');
const logger = require('../utils/logger');
const { getIO } = require('../config/socket');

// ─── 1. STRING SIMILARITY / FUZZY MATCHING HELPERS ──────────────────────────

function normalizeString(str) {
  if (!str) return '';
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Computes token-based Dice similarity between two strings (0.0 to 1.0)
 */
function calculateSimilarity(str1, str2) {
  const s1 = normalizeString(str1);
  const s2 = normalizeString(str2);

  if (s1 === s2) return 1.0;
  if (!s1 || !s2) return 0.0;
  if (s1.includes(s2) || s2.includes(s1)) return 0.88;

  const words1 = s1.split(' ').filter(Boolean);
  const words2 = s2.split(' ').filter(Boolean);

  let matchCount = 0;
  for (const w1 of words1) {
    if (words2.some(w2 => w2 === w1 || (w1.length >= 3 && w2.includes(w1)) || (w2.length >= 3 && w1.includes(w2)))) {
      matchCount++;
    }
  }

  const score = (2.0 * matchCount) / (words1.length + words2.length);
  return Math.min(1.0, Math.max(0.0, score));
}

/**
 * Matches a query string against the platform Master Medicine Catalog
 */
async function matchWithMasterCatalog(searchName, genericHint = '', allMedicines = null) {
  if (!searchName) return { status: 'UNMATCHED', matchedMedicine: null, confidence: 0 };

  const catalog = allMedicines || (await Medicine.find({ active: true, isMerged: { $ne: true } }));
  const normQuery = normalizeString(searchName);
  const normGeneric = normalizeString(genericHint);

  let bestMatch = null;
  let highestScore = 0;

  for (const med of catalog) {
    const normName = normalizeString(med.name);
    const normGen = normalizeString(med.genericName);
    const normBrand = normalizeString(med.brand);

    // Exact match
    if (normName === normQuery) {
      return { status: 'MATCHED', matchedMedicine: med, confidence: 100 };
    }

    // Name similarity
    const nameScore = calculateSimilarity(normQuery, normName);
    // Generic name similarity
    const genScore = normGeneric ? calculateSimilarity(normGeneric, normGen) : calculateSimilarity(normQuery, normGen);
    // Brand combined score
    const brandScore = calculateSimilarity(normQuery, `${normBrand} ${normGen}`);

    const maxScore = Math.max(nameScore, genScore * 0.95, brandScore * 0.9);

    if (maxScore > highestScore) {
      highestScore = maxScore;
      bestMatch = med;
    }
  }

  const confidencePct = Math.round(highestScore * 100);

  if (confidencePct >= 80) {
    return { status: 'MATCHED', matchedMedicine: bestMatch, confidence: confidencePct };
  } else if (confidencePct >= 48) {
    return { status: 'NEEDS_REVIEW', matchedMedicine: bestMatch, confidence: confidencePct };
  } else {
    return { status: 'UNMATCHED', matchedMedicine: null, confidence: confidencePct };
  }
}

// ─── 2. SINGLE ITEM SYNCHRONIZATION ──────────────────────────────────────────

/**
 * Atomically creates, updates, or adjusts a single pharmacy inventory record
 */
function numericValue(value, label, { integer = false, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (!['number', 'string'].includes(typeof value) || String(value).trim() === '')
    throw ApiError.badRequest(`Invalid ${label}`);
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > max || (integer && !Number.isSafeInteger(number)))
    throw ApiError.badRequest(`Invalid ${label}`);
  return number;
}

async function syncSingleItem({
  pharmacyId, medicineId, quantity = 0, price, discountPercentage, lowStockThreshold,
  batchNumber, expiryDate, isAvailable: requestedAvailable, source = 'MANUAL',
  operationType = 'ADD', sku, manufacturer, mrp, userId = null, referenceId = '', description = ''
}) {
  const medicine = await Medicine.findById(medicineId);
  if (!medicine || !medicine.active || medicine.isMerged) throw ApiError.notFound('Medicine not found in Master Catalog.');
  if (!['ADD', 'SET', 'DEDUCT'].includes(operationType)) throw ApiError.badRequest('Invalid inventory operation');
  if (requestedAvailable !== undefined && typeof requestedAvailable !== 'boolean') throw ApiError.badRequest('Invalid availability');
  const parsedQty = numericValue(quantity, 'stock quantity', { integer: true });
  let existing = await PharmacyInventory.findOne({ pharmacyId, medicineId });
  const previousStock = existing?.stockQuantity ?? 0;
  if (!Number.isSafeInteger(previousStock) || previousStock < 0) throw ApiError.conflict('Inventory quantity needs review before updating');
  const unitPrice = numericValue(price ?? existing?.price ?? medicine.mrp, 'selling price');
  const unitMrp = numericValue(mrp ?? existing?.mrp ?? medicine.mrp, 'MRP');
  const discount = numericValue(discountPercentage ?? existing?.discountPercentage ?? 0, 'discount', { max: 90 });
  const threshold = numericValue(lowStockThreshold ?? existing?.lowStockThreshold ?? 5, 'low stock threshold', { integer: true });
  const expDate = expiryDate === undefined ? existing?.expiryDate ?? null :
    expiryDate === null || expiryDate === '' ? null : new Date(expiryDate);
  if (expDate !== null && !Number.isFinite(expDate.getTime())) throw ApiError.badRequest('Invalid expiry date');
  if (operationType === 'DEDUCT' && parsedQty > previousStock) throw ApiError.conflict('Sale quantity exceeds available stock');
  const newStock = operationType === 'SET' ? parsedQty : previousStock + (operationType === 'DEDUCT' ? -parsedQty : parsedQty);
  if (!Number.isSafeInteger(newStock)) throw ApiError.badRequest('Invalid stock quantity');
  const previouslyUnusable = previousStock === 0 || !existing?.expiryDate || existing.expiryDate <= new Date();
  const enabled = requestedAvailable ?? (!existing || existing.isAvailable || previouslyUnusable);
  const available = Boolean(enabled && newStock > 0 && expDate && expDate > new Date());
  const fields = { stockQuantity: newStock, price: unitPrice, mrp: unitMrp,
    discountPercentage: discount, lowStockThreshold: threshold, expiryDate: expDate,
    isAvailable: available, source, lastSyncedAt: new Date() };
  for (const [key, value] of Object.entries({ batchNumber, sku, manufacturer })) {
    if (value !== undefined) {
      if (typeof value !== 'string' || value.length > 200) throw ApiError.badRequest(`Invalid ${key}`);
      fields[key] = value;
    }
  }
  if (existing) {
    Object.assign(existing, fields);
    await existing.save();
  } else {
    existing = await PharmacyInventory.create({ pharmacyId, medicineId, ...fields,
      manufacturer: manufacturer ?? medicine.manufacturer });
  }
  await InventoryActivity.create({ pharmacyId, medicineId, medicineName: medicine.name,
    changeType: source === 'BILLING_SYNC' ? 'BILLING_SALE' :
      source === 'INVOICE_OCR' ? 'OCR_INGEST' : source === 'CSV_IMPORT' ? 'BULK_IMPORT' :
      { ADD: 'STOCK_ADDED', SET: 'STOCK_SET', DEDUCT: 'STOCK_DEDUCTED' }[operationType],
    previousStock, newStock, quantityDelta: newStock - previousStock, source,
    batchNumber: existing.batchNumber, referenceId, actorId: userId,
    description: description || `Stock updated via ${source}: ${previousStock} to ${newStock} units.` });
  const populated = await PharmacyInventory.findById(existing._id).populate('medicineId');
  getIO().to(`pharmacy:${pharmacyId}`).emit('inventory_item_updated', { item: populated, source, timestamp: new Date() });
  return populated;
}

// ─── 3. BULK INVENTORY SYNCHRONIZATION ──────────────────────────────────────

/**
 * Synchronizes multiple inventory records in high-performance batches
 */
async function bulkSyncInventory({ pharmacyId, items = [], source = 'CSV_IMPORT', userId = null, referenceId = '' }) {
  if (!Array.isArray(items) || items.length > 500) throw ApiError.badRequest('Import must contain at most 500 rows');
  const processedItems = [];
  for (const item of items) {
    if (!item || !item.medicineId) throw ApiError.badRequest('Every import row must match a medicine');
    const saved = await syncSingleItem({ ...item, pharmacyId, source, userId, referenceId });
    processedItems.push({ medicineId: saved.medicineId._id, name: saved.medicineId.name,
      newStock: saved.stockQuantity, price: saved.price });
  }
  return { totalProcessed: items.length, successCount: processedItems.length, items: processedItems };
}

// ─── 4. SPREADSHEET (CSV / EXCEL) PARSER & RECONCILIATION ───────────────────

/**
 * Parses uploaded CSV / XLSX / XLS and reconciles with Master Medicine Catalog
 */
async function parseAndMatchSpreadsheet(fileBuffer, fileName = '') {
  const workbook = XLSX.read(fileBuffer, { type: 'buffer', cellDates: true });
  const firstSheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json(worksheet, { defval: '' });

  if (!rawRows || rawRows.length === 0) {
    throw ApiError.badRequest('Spreadsheet is empty or contains no valid rows.');
  }
  if (rawRows.length > 500) throw ApiError.badRequest('Import must contain at most 500 rows');

  const allMedicines = await Medicine.find({ active: true, isMerged: { $ne: true } });

  // Intelligent column header detection
  const sampleRow = rawRows[0];
  const headerKeys = Object.keys(sampleRow);

  const columnMapping = {
    nameKey: headerKeys.find(k => /product|medicine|item|drug|name|description/i.test(k)) || headerKeys[0],
    genericKey: headerKeys.find(k => /generic|composition|salt|formula/i.test(k)) || '',
    qtyKey: headerKeys.find(k => /qty|quantity|stock|units|count|available/i.test(k)) || '',
    mrpKey: headerKeys.find(k => /^mrp|max.*retail/i.test(k)) || '',
    priceKey: headerKeys.find(k => /selling|sale|price|rate|cost/i.test(k)) || '',
    batchKey: headerKeys.find(k => /batch|lot|batch.*no/i.test(k)) || '',
    expKey: headerKeys.find(k => /exp|expiry|validity/i.test(k)) || '',
    skuKey: headerKeys.find(k => /sku|code|barcode|hsn/i.test(k)) || '',
    mfgKey: headerKeys.find(k => /mfg|manufacturer|company|brand/i.test(k)) || ''
  };

  const processedRows = [];
  let matchedCount = 0;
  let needsReviewCount = 0;
  let unmatchedCount = 0;

  for (let idx = 0; idx < rawRows.length; idx++) {
    const row = rawRows[idx];
    const rawName = String(row[columnMapping.nameKey] || '').trim();
    if (!rawName) continue; // Skip blank line

    const rawGeneric = columnMapping.genericKey ? String(row[columnMapping.genericKey] || '').trim() : '';
    const rawQty = columnMapping.qtyKey ? numericValue(row[columnMapping.qtyKey], `quantity in row ${idx + 2}`, { integer: true }) : null;
    if (rawQty === null) throw ApiError.badRequest('A quantity column is required. No stock quantities have been assumed.');
    const rawMrp = columnMapping.mrpKey ? parseFloat(row[columnMapping.mrpKey]) || 0 : 0;
    const rawPrice = columnMapping.priceKey ? numericValue(row[columnMapping.priceKey], `price in row ${idx + 2}`) : null;
    const rawBatch = columnMapping.batchKey ? String(row[columnMapping.batchKey] || '').trim() : '';
    const rawExpiry = columnMapping.expKey ? row[columnMapping.expKey] : '';
    const rawSku = columnMapping.skuKey ? String(row[columnMapping.skuKey] || '').trim() : '';
    const rawMfg = columnMapping.mfgKey ? String(row[columnMapping.mfgKey] || '').trim() : '';

    let formattedExp = '';
    if (rawExpiry instanceof Date) {
      formattedExp = rawExpiry.toISOString().split('T')[0];
    } else if (typeof rawExpiry === 'string' && rawExpiry.trim()) {
      formattedExp = rawExpiry.trim();
    }

    // Match with catalog
    const matchResult = await matchWithMasterCatalog(rawName, rawGeneric, allMedicines);

    if (matchResult.status === 'MATCHED') matchedCount++;
    else if (matchResult.status === 'NEEDS_REVIEW') needsReviewCount++;
    else unmatchedCount++;

    processedRows.push({
      rowId: idx + 1,
      rawName,
      rawGeneric,
      quantity: rawQty,
      price: rawPrice ?? (rawMrp || matchResult.matchedMedicine?.mrp || null),
      mrp: rawMrp || matchResult.matchedMedicine?.mrp || rawPrice,
      batchNumber: rawBatch,
      expiryDate: formattedExp,
      sku: rawSku,
      manufacturer: rawMfg || (matchResult.matchedMedicine ? matchResult.matchedMedicine.manufacturer : ''),
      matchStatus: matchResult.status,
      confidence: matchResult.confidence,
      matchedMedicineId: matchResult.matchedMedicine ? matchResult.matchedMedicine._id : null,
      matchedMedicineName: matchResult.matchedMedicine ? matchResult.matchedMedicine.name : null,
      matchedMedicineGeneric: matchResult.matchedMedicine ? matchResult.matchedMedicine.genericName : null,
      matchedMedicineImage: matchResult.matchedMedicine ? matchResult.matchedMedicine.image : null
    });
  }

  return {
    fileName,
    totalRows: processedRows.length,
    matchedCount,
    needsReviewCount,
    unmatchedCount,
    columnMapping,
    detectedHeaders: headerKeys,
    rows: processedRows
  };
}

// ─── 5. PURCHASE INVOICE OCR EXTRACTION ─────────────────────────────────────

/**
 * Extracts line items and metadata from a wholesale purchase invoice
 */
async function parseInvoiceOCR() {
  throw new ApiError(503, 'Invoice recognition is unavailable. Use a verified CSV import or enter stock manually.');
}

// ─── 6. BILLING SOFTWARE WEBHOOK PROCESSOR ──────────────────────────────────

/**
 * Handles incoming billing software webhook with HMAC authentication and idempotency
 */
async function processBillingWebhook({ headers, body, rawBody }) {
  const merchantId = body.merchantId || headers['x-merchant-id'];
  const eventId = body.eventId || headers['x-event-id'];
  const signature = headers['x-webhook-signature'] || '';
  const eventType = body.event || body.eventType || 'inventory.updated';
  const items = body.items || [];

  if (typeof eventId !== 'string' || !eventId || eventId.length > 150 || typeof merchantId !== 'string' || !merchantId) {
    throw ApiError.badRequest('Missing merchantId in billing webhook payload.');
  }

  const integration = await BillingIntegration.findOne({ merchantId });
  if (!integration) {
    throw ApiError.unauthorized('Invalid merchantId or billing integration not configured.');
  }

  if (!['CONFIGURED', 'CONNECTED'].includes(integration.status) || !integration.autoSyncEnabled || !integration.webhookSecret || !Buffer.isBuffer(rawBody) ||
      !/^[a-f0-9]{64}$/i.test(signature) || !crypto.timingSafeEqual(Buffer.from(signature, 'hex'),
      crypto.createHmac('sha256', integration.webhookSecret).update(rawBody).digest())) throw ApiError.unauthorized('Invalid webhook authentication');
  // Idempotency check: Have we processed this eventId before?
  const scopedId = JSON.stringify([String(integration._id), eventId]);
  const payloadHash = crypto.createHash('sha256').update(rawBody).digest('hex');
  const existingEvent = await WebhookEvent.findOne({ eventId: { $in: [eventId, scopedId] }, pharmacyId: integration.pharmacyId, status: 'PROCESSED' });
  if (existingEvent && existingEvent.payloadHash !== payloadHash) throw ApiError.conflict('Event identity already used');
  if (existingEvent) {
    return {
      success: true,
      message: `Webhook event '${eventId}' has already been processed (idempotent duplicate).`,
      status: 'DUPLICATE',
      processedAt: existingEvent.processedAt
    };
  }

  // Calculate payload hash
  if (!Array.isArray(items) || items.length > 250) throw ApiError.badRequest('Invalid billing item count');
  if (!['inventory.updated', 'inventory.sold', 'inventory.created', 'inventory.returned'].includes(eventType))
    throw ApiError.badRequest('Unsupported billing event');

  const pharmacyId = integration.pharmacyId;
  const processedItems = [];

  for (const item of items) {
    let medicine = null;
    if (item.medicineId) {
      medicine = await Medicine.findById(item.medicineId);
    } else if (item.medicineName) {
      const match = await matchWithMasterCatalog(item.medicineName);
      if (match.confidence === 100) medicine = match.matchedMedicine;
    }

    if (!medicine) throw ApiError.badRequest('Billing item must match an exact catalog medicine');
    if (item.quantity === undefined) throw ApiError.badRequest('Billing item quantity is required');

    let opType = 'SET';
    if (eventType === 'inventory.sold') opType = 'DEDUCT';
    else if (eventType === 'inventory.created' || eventType === 'inventory.returned') opType = 'ADD';

    const synced = await syncSingleItem({
      pharmacyId,
      medicineId: medicine._id,
      quantity: item.quantity !== undefined ? item.quantity : 1,
      price: item.sellingPrice ?? item.price,
      discountPercentage: item.discountPercentage,
      batchNumber: item.batchNo ?? item.batchNumber,
      expiryDate: item.expiryDate,
      source: 'BILLING_SYNC',
      operationType: opType,
      sku: item.sku || '',
      mrp: item.mrp,
      referenceId: eventId,
      description: `Billing Webhook [${eventType}]: ${item.quantity} units ${opType.toLowerCase()}ed.`
    });

    processedItems.push(synced);
  }

  // Record successful webhook event
  await WebhookEvent.create({
    _id: crypto.createHash('sha256').update(scopedId).digest('hex').slice(0, 24),
    eventId: scopedId,
    pharmacyId,
    eventType,
    payloadHash,
    itemsCount: processedItems.length,
    status: 'PROCESSED',
    responseSummary: `Successfully synced ${processedItems.length} inventory items.`
  });

  // Update integration statistics
  integration.lastSyncAt = new Date();
  integration.productsSyncedCount += processedItems.length;
  integration.status = 'CONNECTED';
  await integration.save();

  return {
    success: true,
    eventId,
    status: 'PROCESSED',
    itemsSynced: processedItems.length,
    pharmacyId
  };
}

// ─── 7. DEMO BILLING SALE SIMULATOR ─────────────────────────────────────────

/**
 * Simulates a real-time point-of-sale cash/counter purchase event
 */
async function simulateBillingSale({ pharmacyId, inventoryId, quantitySold = 1, userId = null }) {
  const inv = await PharmacyInventory.findOne({ _id: inventoryId, pharmacyId }).populate('medicineId');
  if (!inv) {
    throw ApiError.notFound('Inventory item not found.');
  }

  const qty = Number(quantitySold);
  if (!Number.isSafeInteger(qty) || qty <= 0) throw ApiError.badRequest('Invalid sale quantity');
  const previousStock = inv.stockQuantity;
  if (qty > previousStock) throw ApiError.conflict('Sale quantity exceeds available stock');
  const newStock = previousStock - qty;
  const isAvailable = newStock > 0;

  inv.stockQuantity = newStock;
  inv.isAvailable = isAvailable;
  inv.source = 'BILLING_SYNC';
  inv.lastSyncedAt = new Date();
  await inv.save();

  // Audit activity ledger
  await InventoryActivity.create({
    pharmacyId,
    medicineId: inv.medicineId._id,
    medicineName: inv.medicineId.name,
    changeType: 'BILLING_SALE',
    previousStock,
    newStock,
    quantityDelta: -qty,
    source: 'BILLING_SYNC',
    batchNumber: inv.batchNumber,
    referenceId: `POS-SALE-${Date.now().toString().slice(-6)}`,
    actorId: userId,
    description: `Real-time POS sale simulated: ${previousStock} ➔ ${newStock} units (${qty} sold).`
  });

  // Real-time Socket.IO emission
  try {
    const io = getIO();
    if (io) {
      io.to(`pharmacy:${pharmacyId}`).emit('inventory_item_updated', {
        item: inv,
        source: 'BILLING_SYNC',
        timestamp: new Date()
      });
    }
  } catch (err) {}

  return {
    inventoryId: inv._id,
    medicineName: inv.medicineId.name,
    previousStock,
    newStock,
    quantitySold: qty,
    source: 'BILLING_SYNC'
  };
}

// ─── 8. INVENTORY STATS & OVERVIEW ──────────────────────────────────────────

async function getInventoryStats(pharmacyId) {
  const allItems = await PharmacyInventory.find({ pharmacyId }).populate('medicineId');
  const integration = await BillingIntegration.findOne({ pharmacyId });

  const now = new Date();
  const sixtyDaysAhead = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);

  let inStock = 0;
  let lowStock = 0;
  let outOfStock = 0;
  let expiringSoon = 0;
  let expired = 0;

  for (const item of allItems) {
    const qty = item.stockQuantity;
    const threshold = item.lowStockThreshold || 5;
    const exp = item.expiryDate ? new Date(item.expiryDate) : null;

    if (qty === 0) outOfStock++;
    else if (qty <= threshold) lowStock++;
    else inStock++;

    if (exp) {
      if (exp <= now) expired++;
      else if (exp <= sixtyDaysAhead) expiringSoon++;
    }
  }

  return {
    totalMedicines: allItems.length,
    inStock,
    lowStock,
    outOfStock,
    expiringSoon,
    expired,
    syncStatus: integration && integration.status === 'CONNECTED' ? 'LIVE_SYNC' : 'IMPORT_MODE',
    integrationProvider: integration ? integration.provider : null,
    lastSyncAt: integration ? integration.lastSyncAt : null
  };
}

module.exports = {
  calculateSimilarity,
  matchWithMasterCatalog,
  syncSingleItem,
  bulkSyncInventory,
  parseAndMatchSpreadsheet,
  parseInvoiceOCR,
  processBillingWebhook,
  simulateBillingSale,
  getInventoryStats
};
