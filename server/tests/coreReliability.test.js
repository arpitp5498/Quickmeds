const request = require('supertest');
const mongoose = require('mongoose');
const { app } = require('../src/index');
const User = require('../src/models/User');
const Medicine = require('../src/models/Medicine');
const Pharmacy = require('../src/models/Pharmacy');
const Inventory = require('../src/models/PharmacyInventory');
const Activity = require('../src/models/InventoryActivity');
const Order = require('../src/models/Order');
const { generateToken } = require('../src/services/authService');

describe('Core e-pharmacy reliability regressions', () => {
  let customer, owner, pharmacy, medicine, inventory, auth, pharmacyAuth;
  const coordinates = [77.2, 28.6];
  const future = () => new Date(Date.now() + 90 * 86400000);
  const address = { street: 'Test street', city: 'Delhi', state: 'Delhi', pincode: '110001',
    fullAddress: 'Test street, Delhi', coordinates };
  beforeEach(async () => {
    const id = new mongoose.Types.ObjectId().toString();
    customer = await User.create({ name: 'Customer fixture', email: `customer-${id}@example.invalid`,
      phone: '9800000000', password: 'Password@123', role: 'CUSTOMER' });
    owner = await User.create({ name: 'Pharmacy fixture', email: `owner-${id}@example.invalid`,
      phone: '9800000001', password: 'Password@123', role: 'PHARMACY' });
    pharmacy = await Pharmacy.create({ userId: owner._id, name: 'Core fixture ' + id, phone: owner.phone,
      email: owner.email, licenseNumber: id, verificationStatus: 'VERIFIED', address,
      location: { type: 'Point', coordinates }, serviceRadiusKm: 10 });
    owner.pharmacyId = pharmacy._id;
    await owner.save();
    medicine = await Medicine.create({ name: 'Core fixture ' + id, genericName: 'Fixture', brand: 'Fixture',
      manufacturer: 'Fixture', strength: '10mg', dosageForm: 'Tablet', category: 'Pain & Fever',
      description: 'Test fixture', mrp: 100, sosEligible: true, requiresPrescription: false });
    inventory = await Inventory.create({ pharmacyId: pharmacy._id, medicineId: medicine._id,
      price: 70, stockQuantity: 10, expiryDate: future(), batchNumber: 'TEST-BATCH' });
    auth = 'Bearer ' + generateToken(customer);
    pharmacyAuth = 'Bearer ' + generateToken(owner);
  });
  const edit = payload => request(app).put('/api/inventory/' + inventory._id).set('Authorization', pharmacyAuth).send(payload);
  const add = (quantity = 1) => request(app).post('/api/cart/items').set('Authorization', auth)
    .send({ medicineId: medicine._id, quantity, coordinates });
  const place = (payload = {}, key) => {
    const req = request(app).post('/api/orders').set('Authorization', auth);
    if (key) req.set('Idempotency-Key', key);
    return req.send({ deliveryAddress: address, paymentMethod: 'COD', ...payload });
  };

  it('changes price without increasing stock and records a zero quantity delta', async () => {
    await edit({ price: 65 }).expect(200);
    expect(await Inventory.findById(inventory._id).lean()).toMatchObject({ stockQuantity: 10, price: 65 });
    expect(await Activity.findOne({ pharmacyId: pharmacy._id }).lean()).toMatchObject({ quantityDelta: 0 });
  });

  it('keeps expired inventory unavailable when only its price changes', async () => {
    await Inventory.updateOne({ _id: inventory._id }, { expiryDate: new Date(0), isAvailable: false });
    await edit({ price: 65 }).expect(200);
    expect(await Inventory.findById(inventory._id).lean()).toMatchObject({ stockQuantity: 10, isAvailable: false });
    await add().expect(409);
  });

  it('honours a pharmacy disabling an inventory item', async () => {
    await edit({ isAvailable: false }).expect(200);
    await add().expect(409);
    expect((await Inventory.findById(inventory._id)).stockQuantity).toBe(10);
  });

  it.each([1.5, -1, true, [], ''])('rejects malformed stock quantity %j without changing inventory', async stockQuantity => {
    await edit({ stockQuantity }).expect(400);
    expect((await Inventory.findById(inventory._id)).stockQuantity).toBe(10);
  });

  it('rolls back the entire import when a row has an invalid quantity', async () => {
    await request(app).post('/api/inventory/confirm-csv-import').set('Authorization', pharmacyAuth)
      .send({ items: [{ medicineId: medicine._id, quantity: 3 }, { medicineId: medicine._id, quantity: 1.5 }] }).expect(400);
    expect((await Inventory.findById(inventory._id)).stockQuantity).toBe(10);
    expect(await Activity.countDocuments({ pharmacyId: pharmacy._id })).toBe(0);
  });

  it('preserves concurrent inventory additions', async () => {
    const replies = await Promise.all(Array.from({ length: 4 }, () => request(app).post('/api/inventory')
      .set('Authorization', pharmacyAuth).send({ medicineId: medicine._id, stockQuantity: 2, price: 70 })));
    expect(replies.map(r => r.status)).toEqual([201, 201, 201, 201]);
    expect((await Inventory.findById(inventory._id)).stockQuantity).toBe(18);
  });

  it('does not invent an expiry date for newly imported stock', async () => {
    await Inventory.deleteOne({ _id: inventory._id });
    await request(app).post('/api/inventory').set('Authorization', pharmacyAuth)
      .send({ medicineId: medicine._id, stockQuantity: 4, price: 70 }).expect(201);
    const saved = await Inventory.findOne({ medicineId: medicine._id }).lean();
    expect(saved.expiryDate).toBeNull();
    expect(saved.isAvailable).toBe(false);
    await add().expect(409);
  });

  it.each([{ deliveryAvailable: false }, { 'operatingHours.isOpenToday': false },
    { serviceRadiusKm: 0.1, 'location.coordinates': [77.21, 28.6] }])('excludes an ineligible pharmacy from catalog, SOS and cart: %j', async changes => {
    await Pharmacy.updateOne({ _id: pharmacy._id }, changes);
    for (const path of ['/api/medicines', '/api/medicines/sos']) {
      const res = await request(app).get(path).query({ q: medicine.name, lng: coordinates[0], lat: coordinates[1] }).expect(200);
      const med = res.body.data.medicines.find(m => m._id === String(medicine._id));
      expect(med.deliveryOptions).toEqual([]);
    }
    await add().expect(409);
  });

  it('rejects a medicine withdrawn after it was added to the cart', async () => {
    await add().expect(200);
    await Medicine.updateOne({ _id: medicine._id }, { active: false });
    await place().expect(409);
    expect((await Inventory.findById(inventory._id)).stockQuantity).toBe(10);
  });

  it('returns the original order for repeated and concurrent checkout requests', async () => {
    await add(2).expect(200);
    const key = 'checkout-' + new mongoose.Types.ObjectId();
    const responses = await Promise.all([place({}, key), place({}, key)]);
    expect(responses.map(r => r.status)).toEqual([201, 201]);
    expect(responses[0].body.data.order._id).toBe(responses[1].body.data.order._id);
    await place({}, key).expect(201);
    await place({ customerNotes: 'Different request' }, key).expect(409);
    expect(await Order.countDocuments({ customerId: customer._id })).toBe(1);
    expect((await Inventory.findById(inventory._id)).stockQuantity).toBe(8);
  });

  it('never oversells the last unit across two customers', async () => {
    await Inventory.updateOne({ _id: inventory._id }, { stockQuantity: 1 });
    await add().expect(200);
    const firstAuth = auth;
    auth = 'Bearer ' + generateToken(await User.create({ name: 'Second customer',
      email: `second-${customer._id}@example.invalid`, phone: '9800000002', password: 'Password@123', role: 'CUSTOMER' }));
    await add().expect(200);
    const second = place({}, 'checkout-second-' + customer._id);
    auth = firstAuth;
    const responses = await Promise.all([place({}, 'checkout-first-' + customer._id), second]);
    expect(responses.map(r => r.status).sort()).toEqual([201, 409]);
    expect((await Inventory.findById(inventory._id)).stockQuantity).toBe(0);
  });

  it('does not claim an ambulance was dispatched without an integration', async () => {
    const res = await request(app).post('/api/ambulance/request').set('Authorization', auth)
      .send({ location: 'Delhi' }).expect(503);
    expect(res.body.message).toMatch(/112/);
    expect(res.body.data?.requestId).toBeUndefined();
  });

  it('does not generate inventory from an unrelated invoice image', async () => {
    const { parseInvoiceOCR } = require('../src/services/inventorySyncService');
    await expect(parseInvoiceOCR(Buffer.from('unrelated upload'))).rejects.toMatchObject({ statusCode: 503 });
  });

  it('denies customer and unauthenticated inventory writes', async () => {
    await request(app).put('/api/inventory/' + inventory._id).send({ stockQuantity: 999 }).expect(401);
    await request(app).put('/api/inventory/' + inventory._id).set('Authorization', auth).send({ stockQuantity: 999 }).expect(403);
  });

  it('preserves zero quantities and leaves missing expiry unconfirmed in CSV previews', async () => {
    const { parseAndMatchSpreadsheet } = require('../src/services/inventorySyncService');
    const preview = await parseAndMatchSpreadsheet(Buffer.from(`Medicine,Qty,Price\n${medicine.name},0,0`), 'stock.csv');
    expect(preview.rows[0]).toMatchObject({ quantity: 0, price: 0, expiryDate: '' });
    await expect(parseAndMatchSpreadsheet(Buffer.from(`Medicine,Price\n${medicine.name},70`), 'stock.csv'))
      .rejects.toMatchObject({ statusCode: 400 });
  });

  it('releases a timed-out order exactly once when no replacement exists', async () => {
    const { processOrderTimeouts } = require('../src/services/orderTimeoutService');
    await add(2).expect(200);
    const placed = await place().expect(201);
    const orderId = new mongoose.Types.ObjectId(placed.body.data.order._id);
    expect((await processOrderTimeouts()).checked).toBe(0);
    await Order.collection.updateOne({ _id: orderId }, { $set: { updatedAt: new Date(Date.now() - 11 * 60000) } });
    const replies = await Promise.all([processOrderTimeouts(), processOrderTimeouts()]);
    expect(replies.reduce((sum, r) => sum + r.unavailable, 0)).toBe(1);
    expect((await Order.findById(orderId)).orderStatus).toBe('FULFILMENT_UNAVAILABLE');
    expect((await Inventory.findById(inventory._id)).stockQuantity).toBe(10);
    await request(app).post('/api/maintenance/order-timeouts').set('Authorization', auth).expect(401);
  });

  it('automatically reassigns a timed-out order with the new batch snapshot', async () => {
    const { processOrderTimeouts } = require('../src/services/orderTimeoutService');
    await add(2).expect(200);
    const placed = await place().expect(201);
    const orderId = new mongoose.Types.ObjectId(placed.body.data.order._id);
    const alternate = await Pharmacy.create({ ...pharmacy.toObject(), _id: new mongoose.Types.ObjectId(),
      licenseNumber: 'alt-' + pharmacy._id, name: 'Alternate fixture' });
    const altStock = await Inventory.create({ pharmacyId: alternate._id, medicineId: medicine._id,
      price: 70, stockQuantity: 5, expiryDate: future(), batchNumber: 'ALTERNATE-BATCH' });
    await Order.collection.updateOne({ _id: orderId }, { $set: { updatedAt: new Date(Date.now() - 11 * 60000) } });
    expect((await processOrderTimeouts()).reassigned).toBe(1);
    const order = await Order.findById(orderId);
    expect(String(order.pharmacyId)).toBe(String(alternate._id));
    expect(order.items[0].batchNumber).toBe('ALTERNATE-BATCH');
    expect((await Inventory.findById(inventory._id)).stockQuantity).toBe(10);
    expect((await Inventory.findById(altStock._id)).stockQuantity).toBe(3);
  });
});
