// Isolated browser integration check. Never connects to the configured database.
// Requires a built client, Chromium and PLAYWRIGHT_MODULE pointing to playwright-core.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const output = fs.mkdtempSync(path.join(os.tmpdir(), 'quickmeds-browser-'));
let replica, browser, server;
async function main() {
  replica = await MongoMemoryReplSet.create({ binary: { systemBinary: process.env.MONGOD_BINARY ||
    path.resolve(__dirname, '../node_modules/.cache/mongodb-memory-server/mongod-x64-win32-8.2.6.exe') },
    replSet: { count: 1 }, instanceOpts: [{ ip: '127.0.0.1' }] });
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = replica.getUri('browser_verification');
  process.env.JWT_SECRET = 'isolated-browser-fixture-secret';
  const { app } = require('../src/index');
  await require('../src/config/db')();
  const User = require('../src/models/User');
  const Pharmacy = require('../src/models/Pharmacy');
  const Medicine = require('../src/models/Medicine');
  const Inventory = require('../src/models/PharmacyInventory');
  const Address = require('../src/models/Address');
  const Order = require('../src/models/Order');
  const owner = await User.create({ name: 'UI Pharmacy', email: 'ui-owner@example.invalid', phone: '9800000001', password: 'Password@123', role: 'PHARMACY' });
  const customer = await User.create({ name: 'UI Customer', email: 'ui-customer@example.invalid', phone: '9800000002', password: 'Password@123', role: 'CUSTOMER' });
  const address = { street: 'Fixture street', city: 'Delhi', state: 'Delhi', pincode: '110001', fullAddress: 'Fixture street Delhi', coordinates: [77.214, 28.629] };
  const pharmacy = await Pharmacy.create({ userId: owner._id, name: 'UI Pharmacy', phone: owner.phone, email: owner.email,
    licenseNumber: 'UI-FIXTURE', verificationStatus: 'VERIFIED', address, location: { type: 'Point', coordinates: address.coordinates } });
  owner.pharmacyId = pharmacy._id; await owner.save();
  await Address.create({ ...address, userId: customer._id, recipientName: customer.name, phone: customer.phone, coordinatesConfirmed: true, isDefault: true });
  const meds = [];
  for (const [name, stock] of [['Available fixture', 4], ['Zero fixture', 0], ['Unknown fixture', null]]) {
    const med = await Medicine.create({ name, genericName: 'Fixture generic', brand: 'Fixture', manufacturer: 'Fixture', strength: '10mg',
      dosageForm: 'Tablet', category: 'Pain & Fever', description: 'Isolated test product', mrp: 100, sosEligible: true });
    meds.push(med);
    if (stock !== null) await Inventory.create({ pharmacyId: pharmacy._id, medicineId: med._id, price: 70, stockQuantity: stock,
      expiryDate: new Date(Date.now() + 90 * 86400000), batchNumber: 'BROWSER-FIXTURE' });
  }
  const express = require('express');
  const site = express();
  site.use((req, res, next) => req.path.startsWith('/api/') ? app(req, res, next) : next());
  site.use(express.static(path.resolve(__dirname, '../../client/dist')));
  site.get('*', (req, res) => res.sendFile(path.resolve(__dirname, '../../client/dist/index.html')));
  server = await new Promise(resolve => { const s = site.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  const errors = [];
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.route('**/*', route => route.request().url().startsWith(base) ? route.continue() : route.abort());
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => { if (response.url().startsWith(base + '/api/') && response.status() >= 500) errors.push(`${response.status()} ${response.url()}`); });
  const goto = async route => { await page.goto(base + route); await page.waitForLoadState('networkidle'); };
  const fit = async () => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Horizontal overflow at ' + page.url());
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await goto('/');
    const sos = page.getByRole('link', { name: 'SOS emergency essentials', exact: true });
    assert(await sos.isVisible());
    assert((await sos.boundingBox()).y < 100);
    await fit();
    await sos.click();
    await page.getByRole('button', { name: 'Select Available fixture', exact: true }).waitFor();
    await fit();
    await page.screenshot({ path: path.join(output, `sos-${width}.png`), fullPage: true });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  assert(await page.getByRole('button', { name: 'Select Zero fixture', exact: true }).isDisabled());
  assert(await page.getByRole('button', { name: 'Select Unknown fixture', exact: true }).isDisabled());
  await page.getByRole('button', { name: 'Select Available fixture', exact: true }).focus();
  await page.keyboard.press('Space');
  await page.getByRole('spinbutton', { name: 'Quantity for Available fixture' }).fill('2');
  await page.getByRole('button', { name: /Build.*Order|Add.*Cart|Continue.*Cart/i }).click();
  await page.waitForURL('**/cart');
  await page.getByRole('button', { name: 'Continue to checkout' }).click();
  await page.getByLabel('Email Address').fill(customer.email);
  await page.getByLabel('Password', { exact: true }).fill('Password@123');
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await page.waitForURL('**/checkout');
  const place = page.getByRole('button', { name: 'Place order', exact: true });
  await place.waitFor();
  await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some(b => b.textContent === 'Place order' && !b.disabled));
  await fit();
  await page.screenshot({ path: path.join(output, 'checkout-390.png'), fullPage: true });
  const retryKeys = [];
  await context.route(base + '/api/orders', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    retryKeys.push(route.request().headers()['idempotency-key']);
    const response = await route.fetch();
    if (retryKeys.length === 1) return route.abort('failed'); // Commit succeeded, response was lost.
    return route.fulfill({ response });
  });
  await place.click();
  await page.getByText('Network error or server unreachable.', { exact: true }).waitFor();
  await place.click();
  await page.waitForURL(/\/orders\/[a-f0-9]+$/);
  assert.equal(retryKeys.length, 2);
  assert.equal(retryKeys[0], retryKeys[1]);
  assert.equal(await Order.countDocuments({ customerId: customer._id }), 1);
  const order = await Order.findOne({ customerId: customer._id });
  assert.equal(order.items[0].quantity, 2);
  assert.equal(String(order.pharmacyId), String(pharmacy._id));
  assert.equal((await Inventory.findOne({ medicineId: meds[0]._id })).stockQuantity, 2);
  for (const route of ['/medicines', `/medicines/${meds[0]._id}`, '/dashboard', '/orders', '/profile', '/addresses',
    '/prescriptions', '/reminders', '/doctors', '/lab-tests', '/health-records', '/ambulance']) {
    await goto(route); await fit();
  }
  assert.equal(await page.getByRole('link', { name: 'Call 112', exact: true }).getAttribute('href'), 'tel:112');
  assert(await page.getByText('Ambulance booking through QuickMeds is currently unavailable.', { exact: false }).isVisible());
  const { generateToken } = require('../src/services/authService');
  await page.evaluate(({ token, user }) => {
    localStorage.setItem('quickmeds_token', token); localStorage.setItem('quickmeds_user', JSON.stringify(user));
  }, { token: generateToken(owner), user: owner.toObject() });
  await page.setViewportSize({ width: 1440, height: 1000 });
  for (const route of ['/pharmacy', '/pharmacy/orders', `/pharmacy/orders/${order._id}`, '/pharmacy/inventory', '/pharmacy/profile']) await goto(route);
  await goto('/pharmacy/inventory');
  await page.getByRole('button', { name: /Invoice OCR/ }).first().click();
  await page.getByText('Invoice recognition unavailable', { exact: true }).waitFor();
  await page.screenshot({ path: path.join(output, 'pharmacy-invoice-1440.png'), fullPage: true });
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ passed: true, checks: ['SOS top placement at 320/390/1440', 'keyboard product selection',
    'SOS quantity and guest cart', 'zero and unknown stock disabled', 'login and guest merge', 'checkout and backend pharmacy assignment',
    'lost checkout response recovered with one order and one deduction', 'customer and pharmacy routes',
    'honest ambulance and OCR states', 'no browser exceptions'], screenshots: output }, null, 2));
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  if (browser) await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
  await mongoose.disconnect();
  if (replica) await replica.stop();
});
